import { randomBytes } from "node:crypto";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { HttpsError, onCall } from "firebase-functions/v2/https";
import { lineChannelAccessToken, openUrl } from "./config";
import { getLineDisplayName, pushLineMessage, type LineMessage } from "./lineClient";

// One-time codes that tie a LINE User ID to an app account:
// LINE chat → lineLinkCodes/{code} → user opens /link?code= in a real
// browser, signs in with Google, confirms → users/{uid}.lineUserId.

const CODE_TTL_MS = 10 * 60 * 1000;

interface LinkCodeDoc {
  lineUserId: string;
  displayName: string | null;
  expiresAt: string;
  createdAt: string;
}

/** Issues a fresh code for this LINE user (invalidating older ones) and returns the card to reply with. */
export async function buildLinkCard(lineUserId: string, intro?: string): Promise<LineMessage> {
  const db = getFirestore();

  const [oldCodes, linkedUsers, displayName] = await Promise.all([
    db.collection("lineLinkCodes").where("lineUserId", "==", lineUserId).get(),
    db.collection("users").where("lineUserId", "==", lineUserId).get(),
    getLineDisplayName(lineUserId),
  ]);

  const code = randomBytes(12).toString("base64url");
  const batch = db.batch();
  oldCodes.docs.forEach((d) => batch.delete(d.ref));
  const now = Date.now();
  const doc: LinkCodeDoc = {
    lineUserId,
    displayName,
    expiresAt: new Date(now + CODE_TTL_MS).toISOString(),
    createdAt: new Date(now).toISOString(),
  };
  batch.set(db.collection("lineLinkCodes").doc(code), doc);
  await batch.commit();

  const linkedEmail = linkedUsers.docs[0]?.data().email as string | undefined;
  const statusText = linkedEmail
    ? `ตอนนี้ LINE นี้เชื่อมกับ ${linkedEmail} อยู่ ถ้าต้องการเปลี่ยนบัญชี แตะปุ่มด้านล่าง`
    : "แตะปุ่มด้านล่าง แล้วเข้าสู่ระบบด้วยบัญชี Google ของคุณ ทำครั้งเดียวก็ใช้งานผ่าน LINE ได้เลย";

  const bodyContents: LineMessage[] = [];
  if (intro) bodyContents.push({ type: "text", text: intro, wrap: true, size: "sm" });
  bodyContents.push(
    { type: "text", text: "เชื่อมบัญชี AIR Lab", weight: "bold", size: "lg" },
    { type: "text", text: statusText, wrap: true, size: "sm", color: "#555555" },
    { type: "text", text: "ลิงก์ใช้ได้ 10 นาที และใช้ได้ครั้งเดียว", wrap: true, size: "xs", color: "#999999" },
  );

  return {
    type: "flex",
    altText: "เชื่อมบัญชี AIR Lab กับ LINE",
    contents: {
      type: "bubble",
      body: { type: "box", layout: "vertical", spacing: "sm", contents: bodyContents },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "button",
            style: "primary",
            color: "#1C7ED6",
            action: { type: "uri", label: "เชื่อมบัญชี", uri: openUrl(`/link?code=${code}`) },
          },
        ],
      },
    },
  };
}

/**
 * Called from /link. With `confirm: false` it only validates the code and
 * returns the LINE display name, so the page can ask "link LINE account X to
 * your account?" — that confirmation is what stops someone from tricking a
 * signed-in user into linking the attacker's LINE to the victim's account.
 */
export const linkLineAccount = onCall({ secrets: [lineChannelAccessToken] }, async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "กรุณาเข้าสู่ระบบก่อน");

  const code = (request.data as { code?: unknown })?.code;
  const confirm = (request.data as { confirm?: unknown })?.confirm === true;
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(code)) {
    throw new HttpsError("invalid-argument", "ลิงก์ไม่ถูกต้อง");
  }

  const db = getFirestore();
  const codeRef = db.collection("lineLinkCodes").doc(code);
  const userRef = db.collection("users").doc(uid);

  const result = await db.runTransaction(async (tx) => {
    const codeSnap = await tx.get(codeRef);
    const codeDoc = codeSnap.data() as LinkCodeDoc | undefined;
    if (!codeDoc || Date.parse(codeDoc.expiresAt) < Date.now()) {
      throw new HttpsError("not-found", "ลิงก์หมดอายุหรือถูกใช้ไปแล้ว กรุณากด \"เชื่อมบัญชี\" ใน LINE ใหม่");
    }
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) throw new HttpsError("failed-precondition", "ไม่พบข้อมูลผู้ใช้ กรุณาออกจากระบบแล้วเข้าใหม่");

    if (!confirm) {
      return { displayName: codeDoc.displayName, email: userSnap.data()?.email ?? "", linked: false };
    }

    // One LINE account ↔ one app account, so "who tapped this button" is never ambiguous.
    const others = await tx.get(db.collection("users").where("lineUserId", "==", codeDoc.lineUserId));
    others.docs
      .filter((d) => d.id !== uid)
      .forEach((d) => tx.update(d.ref, { lineUserId: FieldValue.delete() }));
    tx.update(userRef, { lineUserId: codeDoc.lineUserId });
    tx.delete(codeRef);
    return {
      displayName: codeDoc.displayName,
      email: userSnap.data()?.email ?? "",
      linked: true,
      lineUserId: codeDoc.lineUserId,
    };
  });

  if (result.linked && result.lineUserId) {
    await pushLineMessage(
      result.lineUserId,
      `เชื่อมบัญชีกับ ${result.email} สำเร็จ ✅\nต่อจากนี้ใช้งานและรับแจ้งเตือนผ่าน LINE ได้เลย`,
    );
  }

  return { displayName: result.displayName, email: result.email, linked: result.linked };
});
