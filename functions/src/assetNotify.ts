import { getFirestore } from "firebase-admin/firestore";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { bangkokTime, lineChannelAccessToken, openUrl } from "./config";
import { pushLineMessage } from "./lineClient";

// LINE confirmation for every equipment start/finish (assetTransactions).
// Equipment stays in the lab: "checkout" = started using, "checkin" =
// finished. Each confirmation is a push message, so it counts toward the
// OA's monthly message quota.

interface AssetTransactionDoc {
  assetId: string;
  userId: string;
  bookingId?: string | null;
  action: "checkout" | "checkin";
  holderId?: string | null;
  isDamaged?: boolean;
  conditionNote?: string;
}

async function lineUserIdOf(uid: string): Promise<string | null> {
  const snap = await getFirestore().collection("users").doc(uid).get();
  return (snap.data()?.lineUserId as string | undefined) || null;
}

export const onAssetTransactionCreated = onDocumentCreated(
  { document: "assetTransactions/{txId}", secrets: [lineChannelAccessToken] },
  async (event) => {
    const tx = event.data?.data() as AssetTransactionDoc | undefined;
    if (!tx) return;
    const db = getFirestore();

    const assetSnap = await db.collection("assets").doc(tx.assetId).get();
    const asset = assetSnap.data();
    if (!asset) return;
    const assetName = (asset.name as string) || "อุปกรณ์";

    if (tx.action === "checkout") {
      // Transactions are client-written: only confirm one that matches the
      // asset's real state, so a forged record can't message anyone.
      if (asset.status !== "in_use" || asset.currentHolderId !== tx.userId) return;
      const lineUserId = await lineUserIdOf(tx.userId);
      if (!lineUserId) return;

      let until = "ไม่จำกัดเวลา (เจ้าหน้าที่/อาจารย์)";
      if (tx.bookingId) {
        const end = (await db.collection("bookings").doc(tx.bookingId).get()).data()?.end;
        if (typeof end === "string") until = `ใช้ได้ถึง ${bangkokTime(end)} น.`;
      }

      await pushLineMessage(lineUserId, {
        type: "flex",
        altText: `เริ่มใช้งาน ${assetName} แล้ว · ${until}`,
        contents: {
          type: "bubble",
          body: {
            type: "box",
            layout: "vertical",
            spacing: "sm",
            contents: [
              { type: "text", text: "▶️ เริ่มใช้งานอุปกรณ์", weight: "bold", color: "#1D4ED8" },
              { type: "text", text: assetName, size: "lg", weight: "bold", wrap: true },
              { type: "text", text: until, size: "sm", wrap: true },
              {
                type: "text",
                text: "ใช้ภายในห้องปฏิบัติการเท่านั้น ใช้เสร็จแล้วกดปุ่มด้านล่าง",
                size: "xs",
                color: "#777777",
                wrap: true,
              },
            ],
          },
          footer: {
            type: "box",
            layout: "vertical",
            contents: [
              {
                type: "button",
                style: "secondary",
                height: "sm",
                action: {
                  type: "uri",
                  label: "ใช้งานเสร็จแล้ว",
                  uri: openUrl(`/assets/scan?code=${encodeURIComponent(tx.assetId)}`),
                },
              },
            ],
          },
        },
      });
      return;
    }

    // checkin: tell the person who was using it (staff may have done it for them).
    const holderId = tx.holderId || tx.userId;
    if (asset.status === "in_use" && asset.currentHolderId === holderId) return; // forged / stale
    const lineUserId = await lineUserIdOf(holderId);
    if (!lineUserId) return;

    const lines = [`✅ ใช้งานเสร็จ: ${assetName}`];
    if (holderId !== tx.userId) lines.push("(เจ้าหน้าที่/อาจารย์บันทึกให้)");
    if (tx.isDamaged) lines.push("แจ้งเสียหาย: ส่งซ่อมบำรุงแล้ว");
    if (tx.conditionNote && holderId === tx.userId) lines.push(`หมายเหตุ: ${tx.conditionNote}`);
    await pushLineMessage(lineUserId, lines.join("\n"));
  },
);
