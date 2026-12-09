import { createHmac, timingSafeEqual } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { defineSecret } from "firebase-functions/params";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onRequest } from "firebase-functions/v2/https";
import {
  onDocumentCreated,
  onDocumentUpdated,
} from "firebase-functions/v2/firestore";
import {
  pushLineMessage,
  pushLineMessageToMany,
  replyLineMessage,
  type LineMessage,
} from "./lineClient";

initializeApp();
const db = getFirestore();

/** Declared once and attached to every trigger that needs to push LINE messages. */
const lineChannelAccessToken = defineSecret("LINE_CHANNEL_ACCESS_TOKEN");
/** Used to verify that webhook requests really come from LINE (X-Line-Signature). */
const lineChannelSecret = defineSecret("LINE_CHANNEL_SECRET");

const APP_URL = "https://air-lab-booking--air-lab-booking.asia-southeast1.hosted.app";

// ---------------------------------------------------------------------------
// Shared, minimal mirrors of src/lib/types.ts. Kept local (not imported from
// the Next.js app) because this is a separate npm/TypeScript project with its
// own build — only the fields these functions actually touch are declared.
// ---------------------------------------------------------------------------

type BookingType = "class" | "training" | "open_lab";
type BookingStatus =
  | "pending_approval"
  | "approved"
  | "rejected"
  | "cancelled"
  | "completed"
  | "no_show";

interface BookingDoc {
  roomId: string;
  userId: string;
  type: BookingType;
  start: string;
  end: string;
  status: BookingStatus;
  note?: string;
  createdAt: string;
}

type UserRole = "student" | "instructor" | "staff";

interface AppUserDoc {
  name: string;
  email: string;
  role: UserRole;
  lineUserId?: string;
}

type AssetStatus = "available" | "in_use" | "under_repair" | "lost";

interface AssetDoc {
  qrCode: string;
  name: string;
  category: string;
  status: AssetStatus;
  currentHolderId?: string | null;
  currentBookingId?: string | null;
  lastOverdueNotifiedAt?: string | null;
}

const ROOM_LABEL_FALLBACK = "ห้องปฏิบัติการ";

async function getRoomName(roomId: string): Promise<string> {
  try {
    const snap = await db.collection("rooms").doc(roomId).get();
    const name = snap.data()?.name;
    return typeof name === "string" && name ? name : ROOM_LABEL_FALLBACK;
  } catch {
    return ROOM_LABEL_FALLBACK;
  }
}

async function getLineUserId(userId: string): Promise<string | null> {
  const snap = await db.collection("users").doc(userId).get();
  const data = snap.data() as AppUserDoc | undefined;
  return data?.lineUserId || null;
}

function formatThaiDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString("th-TH", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Bangkok",
    });
  } catch {
    return iso;
  }
}

const STATUS_TEXT_TH: Record<string, string> = {
  pending_approval: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ถูกปฏิเสธ",
  cancelled: "ยกเลิกแล้ว",
  completed: "เสร็จสิ้นแล้ว",
  no_show: "ไม่มาใช้ห้อง",
};

/** YYYY-MM-DD of an ISO timestamp in Bangkok time, matching the /bookings page's ?date= param. */
function bangkokDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

/** Links through /open so LINE's in-app browser (where Google Sign-In is blocked) is escaped first. */
function bookingDayUrl(booking: BookingDoc): string {
  const path = `/bookings?roomId=${encodeURIComponent(booking.roomId)}&date=${bangkokDate(booking.start)}`;
  return `${APP_URL}/open?to=${encodeURIComponent(path)}`;
}

async function getUserName(userId: string): Promise<string> {
  const snap = await db.collection("users").doc(userId).get();
  const data = snap.data() as AppUserDoc | undefined;
  return data?.name || data?.email || "ไม่ทราบชื่อ";
}

function buildApprovalRequestMessage(
  bookingId: string,
  booking: BookingDoc,
  roomName: string,
  requesterName: string,
): LineMessage {
  const timeText = `${formatThaiDateTime(booking.start)} - ${formatThaiDateTime(booking.end)}`;
  const bodyContents: LineMessage[] = [
    { type: "text", text: "คำขอใช้ห้อง (รออนุมัติ)", weight: "bold", size: "sm", color: "#E8590C" },
    { type: "text", text: roomName, weight: "bold", size: "lg", wrap: true },
    { type: "text", text: `ผู้ขอ: ${requesterName}`, size: "sm", wrap: true },
    { type: "text", text: timeText, size: "sm", wrap: true, color: "#555555" },
  ];
  if (booking.note) {
    bodyContents.push({ type: "text", text: `หมายเหตุ: ${booking.note}`, size: "sm", wrap: true, color: "#555555" });
  }

  return {
    type: "flex",
    altText: `มีคำขอใช้${roomName}ใหม่ (รออนุมัติ) จาก ${requesterName}`,
    contents: {
      type: "bubble",
      body: { type: "box", layout: "vertical", spacing: "sm", contents: bodyContents },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "box",
            layout: "horizontal",
            spacing: "sm",
            contents: [
              {
                type: "button",
                style: "primary",
                color: "#2F9E44",
                height: "sm",
                action: {
                  type: "postback",
                  label: "อนุมัติ",
                  data: `action=approve&bookingId=${bookingId}`,
                  displayText: "อนุมัติ",
                },
              },
              {
                type: "button",
                style: "primary",
                color: "#E03131",
                height: "sm",
                action: {
                  type: "postback",
                  label: "ปฏิเสธ",
                  data: `action=reject&bookingId=${bookingId}`,
                  displayText: "ปฏิเสธ",
                },
              },
            ],
          },
          {
            type: "button",
            style: "secondary",
            height: "sm",
            action: { type: "uri", label: "ดูตารางในเว็บ", uri: bookingDayUrl(booking) },
          },
        ],
      },
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Notify the booking's owner when staff/instructor approves or rejects it.
// ---------------------------------------------------------------------------

export const onBookingStatusChange = onDocumentUpdated(
  { document: "bookings/{bookingId}", secrets: [lineChannelAccessToken] },
  async (event) => {
    const before = event.data?.before.data() as BookingDoc | undefined;
    const after = event.data?.after.data() as BookingDoc | undefined;
    if (!before || !after) return;

    if (before.status === after.status) return;
    if (after.status !== "approved" && after.status !== "rejected") return;

    const lineUserId = await getLineUserId(after.userId);
    if (!lineUserId) return;

    const roomName = await getRoomName(after.roomId);
    const statusText = STATUS_TEXT_TH[after.status] ?? after.status;
    const text =
      `การจอง${roomName}\n` +
      `${formatThaiDateTime(after.start)} - ${formatThaiDateTime(after.end)}\n` +
      `สถานะ: ${statusText}`;

    await pushLineMessage(lineUserId, text);
  },
);

// ---------------------------------------------------------------------------
// 2. Notify every staff/instructor with a lineUserId when a new open_lab
//    (pending approval) booking request comes in.
// ---------------------------------------------------------------------------

export const onOpenLabRequest = onDocumentCreated(
  { document: "bookings/{bookingId}", secrets: [lineChannelAccessToken] },
  async (event) => {
    const booking = event.data?.data() as BookingDoc | undefined;
    if (!booking) return;
    if (booking.type !== "open_lab" || booking.status !== "pending_approval") return;

    const [roomName, requesterName, approversSnap] = await Promise.all([
      getRoomName(booking.roomId),
      getUserName(booking.userId),
      db.collection("users").where("role", "in", ["staff", "instructor"]).get(),
    ]);

    const lineUserIds = approversSnap.docs
      .map((d) => (d.data() as AppUserDoc).lineUserId)
      .filter((id): id is string => Boolean(id));

    if (lineUserIds.length === 0) return;

    await pushLineMessageToMany(
      lineUserIds,
      buildApprovalRequestMessage(event.params.bookingId, booking, roomName, requesterName),
    );
  },
);

// ---------------------------------------------------------------------------
// 3. Scheduled: remind holders of overdue assets (checked out past the
//    booking's end time by more than OVERDUE_GRACE_MINUTES).
//
// Anti-spam limitation (documented, intentional): this function tracks
// `lastOverdueNotifiedAt` on the asset doc and only re-notifies once at
// least NOTIFY_COOLDOWN_MINUTES have passed since the last notification for
// that asset. Because the schedule itself runs every 15 minutes, the
// effective minimum gap between notifications for a given asset is whichever
// is larger of the schedule interval and the cooldown — with the defaults
// below (15 min schedule, 60 min cooldown) that's about once per hour.
// ---------------------------------------------------------------------------

const OVERDUE_GRACE_MINUTES = 15;
const NOTIFY_COOLDOWN_MINUTES = 60;

export const checkOverdueAssets = onSchedule(
  {
    schedule: "every 15 minutes",
    timeZone: "Asia/Bangkok",
    secrets: [lineChannelAccessToken],
  },
  async () => {
    const now = Date.now();
    const assetsSnap = await db.collection("assets").where("status", "==", "in_use").get();

    for (const assetDoc of assetsSnap.docs) {
      const asset = assetDoc.data() as AssetDoc;
      if (!asset.currentBookingId || !asset.currentHolderId) continue;

      const bookingSnap = await db.collection("bookings").doc(asset.currentBookingId).get();
      const booking = bookingSnap.data() as BookingDoc | undefined;
      if (!booking?.end) continue;

      const overdueMs = now - new Date(booking.end).getTime();
      if (overdueMs <= OVERDUE_GRACE_MINUTES * 60 * 1000) continue;

      if (asset.lastOverdueNotifiedAt) {
        const sinceLastMs = now - new Date(asset.lastOverdueNotifiedAt).getTime();
        if (sinceLastMs < NOTIFY_COOLDOWN_MINUTES * 60 * 1000) continue;
      }

      const lineUserId = await getLineUserId(asset.currentHolderId);
      if (lineUserId) {
        const text =
          `แจ้งเตือน: กรุณาคืนอุปกรณ์ "${asset.name}"\n` +
          `เลยกำหนดเวลาคืนแล้ว (ครบกำหนดเมื่อ ${formatThaiDateTime(booking.end)})`;
        await pushLineMessage(lineUserId, text);
      } else {
        logger.warn("checkOverdueAssets: holder has no lineUserId, skipping push", {
          assetId: assetDoc.id,
          holderId: asset.currentHolderId,
        });
      }

      await assetDoc.ref.update({ lastOverdueNotifiedAt: new Date().toISOString() });
    }
  },
);

// ---------------------------------------------------------------------------
// 4. LINE webhook:
//    - "รับ User ID" text (Rich Menu button) → replies with the sender's
//      LINE User ID, to paste into /settings/line.
//    - Postback from the อนุมัติ/ปฏิเสธ buttons on a new-request message →
//      approves/rejects the booking, if the sender's LINE User ID belongs to
//      a staff/instructor account. onBookingStatusChange then notifies the
//      requester as usual.
//    Because postbacks change data, every request must carry a valid
//    X-Line-Signature (HMAC of the raw body with the channel secret);
//    anything else is rejected before any event is processed.
// ---------------------------------------------------------------------------

interface LineWebhookEvent {
  type: string;
  replyToken?: string;
  source?: { userId?: string };
  message?: { type: string; text?: string };
  postback?: { data?: string };
}

function isValidLineSignature(rawBody: Buffer, signature: string | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function handleApprovalPostback(lineUserId: string, data: string, replyToken: string): Promise<void> {
  const params = new URLSearchParams(data);
  const action = params.get("action");
  const bookingId = params.get("bookingId");
  if ((action !== "approve" && action !== "reject") || !bookingId) return;

  // A person may have more than one app account linked to the same LINE
  // User ID (e.g. personal + university Google account); any approver
  // account among them is enough.
  const linkedUsers = await db.collection("users").where("lineUserId", "==", lineUserId).get();
  const isApprover = linkedUsers.docs.some((d) => {
    const role = (d.data() as AppUserDoc).role;
    return role === "staff" || role === "instructor";
  });
  if (!isApprover) {
    await replyLineMessage(
      replyToken,
      "คุณไม่มีสิทธิ์อนุมัติคำขอนี้\n(ต้องเป็นบัญชีเจ้าหน้าที่/อาจารย์ที่ตั้งค่า LINE User ID ไว้ในเว็บแล้ว)",
    );
    return;
  }

  const newStatus: BookingStatus = action === "approve" ? "approved" : "rejected";
  const bookingRef = db.collection("bookings").doc(bookingId);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(bookingRef);
    if (!snap.exists) return { kind: "missing" as const };
    const booking = snap.data() as BookingDoc;
    if (booking.status !== "pending_approval") return { kind: "already_handled" as const, booking };
    tx.update(bookingRef, { status: newStatus });
    return { kind: "updated" as const, booking };
  });

  if (result.kind === "missing") {
    await replyLineMessage(replyToken, "ไม่พบคำขอนี้แล้ว (ผู้ขออาจยกเลิกไปแล้ว)");
    return;
  }

  const roomName = await getRoomName(result.booking.roomId);
  const timeText = `${formatThaiDateTime(result.booking.start)} - ${formatThaiDateTime(result.booking.end)}`;

  if (result.kind === "already_handled") {
    const current = STATUS_TEXT_TH[result.booking.status] ?? result.booking.status;
    await replyLineMessage(
      replyToken,
      `คำขอใช้${roomName}\n${timeText}\nถูกจัดการไปแล้ว (สถานะปัจจุบัน: ${current})`,
    );
    return;
  }

  await replyLineMessage(
    replyToken,
    `${newStatus === "approved" ? "✅ อนุมัติ" : "❌ ปฏิเสธ"}คำขอใช้${roomName}เรียบร้อย\n${timeText}\nระบบจะแจ้งผลให้ผู้ขอทราบอัตโนมัติ`,
  );
}

export const lineWebhook = onRequest(
  { secrets: [lineChannelAccessToken, lineChannelSecret] },
  async (req, res) => {
    if (!isValidLineSignature(req.rawBody, req.get("x-line-signature"), lineChannelSecret.value())) {
      logger.warn("lineWebhook: rejected request with missing/invalid X-Line-Signature");
      res.status(401).send("Invalid signature");
      return;
    }

    const events = (req.body?.events ?? []) as LineWebhookEvent[];
    for (const event of events) {
      const userId = event.source?.userId;
      logger.info("lineWebhook: received event", {
        type: event.type,
        userId,
        messageText: event.message?.text,
      });

      // Only the Rich Menu's "รับ User ID" button (which sends this exact
      // text) gets the User ID reply. Other buttons (e.g. "ติดต่อเจ้าหน้าที่",
      // which sends a phone number as its own message) must not trigger it.
      const text = event.message?.text?.trim();
      if (event.type === "message" && event.message?.type === "text" && event.replyToken && userId && text === "รับ User ID") {
        await replyLineMessage(
          event.replyToken,
          `LINE User ID ของคุณคือ:\n${userId}\n\nคัดลอกไปวางที่หน้า "ตั้งค่าการแจ้งเตือนทาง LINE" ในเว็บ AIR Lab Booking เพื่อรับการแจ้งเตือน`,
        );
      }

      if (event.type === "postback" && event.postback?.data && event.replyToken && userId) {
        await handleApprovalPostback(userId, event.postback.data, event.replyToken);
      }
    }
    res.status(200).send("OK");
  },
);
