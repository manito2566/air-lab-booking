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
import { pushLineMessage, pushLineMessageToMany, replyLineMessage } from "./lineClient";

initializeApp();
const db = getFirestore();

/** Declared once and attached to every trigger that needs to push LINE messages. */
const lineChannelAccessToken = defineSecret("LINE_CHANNEL_ACCESS_TOKEN");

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
  approved: "อนุมัติแล้ว",
  rejected: "ถูกปฏิเสธ",
};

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

    const [roomName, approversSnap] = await Promise.all([
      getRoomName(booking.roomId),
      db.collection("users").where("role", "in", ["staff", "instructor"]).get(),
    ]);

    const lineUserIds = approversSnap.docs
      .map((d) => (d.data() as AppUserDoc).lineUserId)
      .filter((id): id is string => Boolean(id));

    if (lineUserIds.length === 0) return;

    const text =
      `มีคำขอใช้${roomName}ใหม่ (รออนุมัติ)\n` +
      `${formatThaiDateTime(booking.start)} - ${formatThaiDateTime(booking.end)}\n` +
      `กรุณาเข้าระบบเพื่อพิจารณาอนุมัติ`;

    await pushLineMessageToMany(lineUserIds, text);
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
// 4. LINE webhook: logs the sender's LINE User ID for any message/follow
// event, so staff can read it from Cloud Functions logs and relay it to the
// user to paste into /settings/line (no LINE Login flow implemented — see
// functions/README.md). Does not verify the LINE signature and takes no
// action beyond logging, so a forged request can only add log noise, not
// read or change any data.
// ---------------------------------------------------------------------------

interface LineWebhookEvent {
  type: string;
  replyToken?: string;
  source?: { userId?: string };
  message?: { type: string; text?: string };
}

export const lineWebhook = onRequest(
  { secrets: [lineChannelAccessToken] },
  async (req, res) => {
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
    }
    res.status(200).send("OK");
  },
);
