import { createHmac, timingSafeEqual } from "node:crypto";
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onRequest } from "firebase-functions/v2/https";
import {
  onDocumentCreated,
  onDocumentUpdated,
} from "firebase-functions/v2/firestore";
import {
  isApproverLineUser,
  lineChannelAccessToken,
  getApproverLineUserIds,
  lineChannelSecret,
  NOT_APPROVER_TEXT,
  openUrl,
} from "./config";
import { replyWhoIsIn } from "./accessLog";
import {
  askRejectReason,
  confirmFinishAsset,
  consumePendingChatInput,
  finishAssetForUser,
  handleRejectReasonPick,
  replyDaySchedule,
  replyInUseAssets,
} from "./staffChat";
import {
  askDate,
  askDuration,
  askNote,
  askTime,
  cancelBookingFlow,
  cancelBookingFromChat,
  confirmCancelBooking,
  consumeBookingNote,
  createBookingFromChat,
  replyMyBookings,
  showConfirm,
  startBooking,
} from "./chatBooking";
import { buildLinkCard } from "./lineLink";
import {
  pushLineMessage,
  pushLineMessageToMany,
  replyLineMessage,
  type LineMessage,
} from "./lineClient";

initializeApp();
const db = getFirestore();

export { linkLineAccount } from "./lineLink";
export { setupLineRichMenus, syncLineRichMenu } from "./richMenu";
export { onAccessLogCreated, remindCheckout } from "./accessLog";
export { onAssetTransactionCreated } from "./assetNotify";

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
  rejectReason?: string;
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
  /** Loan (holder|booking) staff were last alerted about, so they hear once per loan. */
  staffOverdueNotifiedFor?: string | null;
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

function bookingDayUrl(booking: BookingDoc): string {
  return openUrl(`/bookings?roomId=${encodeURIComponent(booking.roomId)}&date=${bangkokDate(booking.start)}`);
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
  return {
    type: "flex",
    altText: `มีคำขอใช้${roomName}ใหม่ (รออนุมัติ) จาก ${requesterName}`,
    contents: buildApprovalBubble(bookingId, booking, roomName, requesterName),
  };
}

function buildApprovalBubble(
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
      `สถานะ: ${statusText}` +
      (after.status === "rejected" && after.rejectReason ? `\nเหตุผล: ${after.rejectReason}` : "");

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
// 3. Scheduled: remind users still marked as using equipment past the
//    booking's end time by more than OVERDUE_GRACE_MINUTES (equipment stays
//    in the lab; "checkout/checkin" = start/finish using it).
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
    const newlyOverdue: { assetId: string; name: string; holderId: string; end: string; loanKey: string }[] = [];

    for (const assetDoc of assetsSnap.docs) {
      const asset = assetDoc.data() as AssetDoc;
      if (!asset.currentBookingId || !asset.currentHolderId) continue;

      const bookingSnap = await db.collection("bookings").doc(asset.currentBookingId).get();
      const booking = bookingSnap.data() as BookingDoc | undefined;
      if (!booking?.end) continue;

      const overdueMs = now - new Date(booking.end).getTime();
      if (overdueMs <= OVERDUE_GRACE_MINUTES * 60 * 1000) continue;

      const loanKey = `${asset.currentHolderId}|${asset.currentBookingId}`;
      if (asset.staffOverdueNotifiedFor !== loanKey) {
        newlyOverdue.push({
          assetId: assetDoc.id,
          name: asset.name,
          holderId: asset.currentHolderId,
          end: booking.end,
          loanKey,
        });
      }

      if (asset.lastOverdueNotifiedAt) {
        const sinceLastMs = now - new Date(asset.lastOverdueNotifiedAt).getTime();
        if (sinceLastMs < NOTIFY_COOLDOWN_MINUTES * 60 * 1000) continue;
      }

      const lineUserId = await getLineUserId(asset.currentHolderId);
      if (lineUserId) {
        // Equipment never leaves the lab: "overdue" means the user's time is
        // up but they haven't marked the equipment as finished.
        await pushLineMessage(lineUserId, {
          type: "flex",
          altText: `อุปกรณ์ "${asset.name}" ใช้งานเกินเวลาแล้ว กรุณากด "ใช้งานเสร็จแล้ว"`,
          contents: {
            type: "bubble",
            body: {
              type: "box",
              layout: "vertical",
              spacing: "sm",
              contents: [
                { type: "text", text: "⏰ ใช้งานอุปกรณ์เกินเวลา", weight: "bold" },
                { type: "text", text: asset.name, size: "lg", weight: "bold", wrap: true },
                {
                  type: "text",
                  text: `ใช้ได้ถึง ${formatThaiDateTime(booking.end)}\nถ้าใช้เสร็จแล้ว กดปุ่มด้านล่าง แล้วกด "ใช้งานเสร็จแล้ว"`,
                  size: "sm",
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
                  style: "primary",
                  height: "sm",
                  action: {
                    type: "uri",
                    label: "ใช้งานเสร็จแล้ว",
                    uri: openUrl(`/assets/scan?code=${encodeURIComponent(assetDoc.id)}`),
                  },
                },
              ],
            },
          },
        });
      } else {
        logger.warn("checkOverdueAssets: holder has no lineUserId, skipping push", {
          assetId: assetDoc.id,
          holderId: asset.currentHolderId,
        });
      }

      await assetDoc.ref.update({ lastOverdueNotifiedAt: new Date().toISOString() });
    }

    if (newlyOverdue.length > 0) {
      await notifyStaffOverdue(newlyOverdue);
      await Promise.all(
        newlyOverdue.map((o) =>
          db.collection("assets").doc(o.assetId).update({ staffOverdueNotifiedFor: o.loanKey }),
        ),
      );
    }
  },
);

/**
 * One summary push to every staff/instructor with LINE, listing equipment
 * that just went over time (each loan is reported once; the user keeps
 * getting their own hourly reminder).
 */
async function notifyStaffOverdue(items: { name: string; holderId: string; end: string }[]): Promise<void> {
  const approverIds = await getApproverLineUserIds();
  if (approverIds.length === 0) return;

  const names = await Promise.all(items.map((i) => getUserName(i.holderId)));
  const shown = items.slice(0, 15);
  const rows: Record<string, unknown>[] = shown.map((item, idx) => ({
    type: "box",
    layout: "vertical",
    margin: idx ? "md" : "none",
    contents: [
      { type: "text", text: item.name, weight: "bold", size: "sm", wrap: true },
      {
        type: "text",
        text: `${names[idx]} · ใช้ได้ถึง ${formatThaiDateTime(item.end)}`,
        size: "xs",
        color: "#B91C1C",
        wrap: true,
      },
    ],
  }));
  if (items.length > shown.length) {
    rows.push({
      type: "box",
      layout: "vertical",
      margin: "md",
      contents: [{ type: "text", text: `และอีก ${items.length - shown.length} ชิ้น`, size: "xs", color: "#777777", wrap: true }],
    });
  }

  await pushLineMessageToMany(approverIds, {
    type: "flex",
    altText: `⏰ อุปกรณ์ใช้งานเกินเวลา ${items.length} ชิ้น`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        contents: [{ type: "text", text: `⏰ อุปกรณ์ใช้งานเกินเวลา · ${items.length} ชิ้น`, weight: "bold" }],
      },
      body: { type: "box", layout: "vertical", contents: rows },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "button",
            style: "secondary",
            height: "sm",
            action: { type: "uri", label: "ดูอุปกรณ์ที่ใช้อยู่", uri: openUrl("/admin/assets") },
          },
        ],
      },
    },
  });
}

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
  postback?: { data?: string; params?: { date?: string; time?: string } };
}

function isValidLineSignature(rawBody: Buffer, signature: string | undefined, secret: string): boolean {
  if (!signature || !secret) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const given = Buffer.from(signature, "base64");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

const MAX_CAROUSEL = 12;

async function replyPendingList(lineUserId: string, replyToken: string): Promise<void> {
  if (!(await isApproverLineUser(lineUserId))) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }

  const snap = await db.collection("bookings").where("status", "==", "pending_approval").get();
  const pending = snap.docs
    .map((d) => ({ id: d.id, booking: d.data() as BookingDoc }))
    .sort((a, b) => a.booking.start.localeCompare(b.booking.start));

  if (pending.length === 0) {
    await replyLineMessage(replyToken, "ไม่มีคำขอที่รออนุมัติ 🎉");
    return;
  }

  const shown = pending.slice(0, MAX_CAROUSEL);
  const bubbles = await Promise.all(
    shown.map(async ({ id, booking }) => {
      const [roomName, requesterName] = await Promise.all([
        getRoomName(booking.roomId),
        getUserName(booking.userId),
      ]);
      return buildApprovalBubble(id, booking, roomName, requesterName);
    }),
  );

  const more = pending.length - shown.length;
  await replyLineMessage(replyToken, {
    type: "flex",
    altText: `คำขอรออนุมัติ ${pending.length} รายการ${more > 0 ? ` (แสดง ${shown.length} รายการแรก)` : ""}`,
    contents: { type: "carousel", contents: bubbles },
  });
}

const CONTACT_CARD: LineMessage = {
  type: "flex",
  altText: "ติดต่อเจ้าหน้าที่ AIR Lab: พิมพ์ข้อความในแชทนี้ได้เลย",
  contents: {
    type: "bubble",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        { type: "text", text: "ติดต่อเจ้าหน้าที่ AIR Lab", weight: "bold", size: "lg" },
        {
          type: "text",
          text: "พิมพ์คำถามหรือเรื่องที่ต้องการติดต่อในแชทนี้ได้เลย เจ้าหน้าที่จะตอบกลับทาง LINE",
          size: "sm",
          wrap: true,
        },
        {
          type: "text",
          text: "แจ้งชื่อ และห้อง/อุปกรณ์ที่เกี่ยวข้องมาด้วย จะช่วยให้ตอบได้เร็วขึ้น",
          size: "xs",
          wrap: true,
          color: "#777777",
        },
      ],
    },
  },
};

async function handleApprovalPostback(lineUserId: string, data: string, replyToken: string): Promise<void> {
  const params = new URLSearchParams(data);
  const action = params.get("action");
  const bookingId = params.get("bookingId");
  if ((action !== "approve" && action !== "reject") || !bookingId) return;

  // Reject first asks for a reason (staffChat.ts); nothing changes yet.
  if (action === "reject") {
    await askRejectReason(lineUserId, replyToken, bookingId);
    return;
  }

  if (!(await isApproverLineUser(lineUserId))) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }

  const newStatus: BookingStatus = "approved";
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
      logger.info("lineWebhook: received event", {
        type: event.type,
        userId: event.source?.userId,
        messageText: event.message?.text,
        postbackData: event.postback?.data,
      });
      try {
        await handleLineEvent(event);
      } catch (err) {
        logger.error("lineWebhook: event handler failed", {
          type: event.type,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    res.status(200).send("OK");
  },
);

async function handleLineEvent(event: LineWebhookEvent): Promise<void> {
  const userId = event.source?.userId;
  const replyToken = event.replyToken;
  if (!userId || !replyToken) return;

  if (event.type === "follow") {
    await replyLineMessage(
      replyToken,
      await buildLinkCard(userId, "ยินดีต้อนรับสู่ AIR Lab Booking 🤖\nเริ่มต้นด้วยการเชื่อมบัญชีของคุณก่อนนะครับ"),
    );
    return;
  }

  if (event.type === "message" && event.message?.type === "text") {
    // Only these exact texts get an automatic answer; anything else is a
    // normal chat message for staff to read in OA Manager.
    const text = event.message.text?.trim();
    if (!text) return;
    // A staff member typing a custom reject reason (staffChat.ts).
    if (await consumePendingChatInput(userId, replyToken, text)) return;
    // A user typing a note for a room booking (chatBooking.ts).
    if (await consumeBookingNote(userId, replyToken, text)) return;
    if (text === "รับ User ID") {
      await replyLineMessage(
        replyToken,
        `LINE User ID ของคุณคือ:\n${userId}\n\nแนะนำให้กด "เชื่อมบัญชี" แทน ไม่ต้องคัดลอกเอง`,
      );
    } else if (text === "เชื่อมบัญชี") {
      await replyLineMessage(replyToken, await buildLinkCard(userId));
    }
    return;
  }

  if (event.type === "postback" && event.postback?.data) {
    const params = new URLSearchParams(event.postback.data);
    switch (params.get("a")) {
      case "link":
        await replyLineMessage(replyToken, await buildLinkCard(userId));
        return;
      case "contact":
        await replyLineMessage(replyToken, CONTACT_CARD);
        return;
      case "pending":
        await replyPendingList(userId, replyToken);
        return;
      case "whoin":
        await replyWhoIsIn(userId, replyToken);
        return;
      case "today":
        await replyDaySchedule(userId, replyToken, event.postback.params?.date ?? params.get("d"));
        return;
      case "inuse":
        await replyInUseAssets(userId, replyToken);
        return;
      case "fin":
        await confirmFinishAsset(userId, replyToken, params.get("asset"));
        return;
      case "finok":
        await finishAssetForUser(userId, replyToken, params.get("asset"));
        return;
      case "rj":
        await handleRejectReasonPick(userId, replyToken, params.get("b"), params.get("r"));
        return;
      case "rjcancel":
        await replyLineMessage(replyToken, "ยกเลิกแล้ว คำขอยังรออนุมัติอยู่");
        return;
      // Phase E: booking in chat (chatBooking.ts)
      case "book":
        await startBooking(userId, replyToken);
        return;
      case "bk.r":
        await askDate(userId, replyToken, params.get("r"));
        return;
      case "bk.d":
        await askTime(userId, replyToken, params.get("r"), event.postback.params?.date ?? params.get("d"));
        return;
      case "bk.t":
        await askDuration(userId, replyToken, params.get("r"), params.get("d"), event.postback.params?.time ?? params.get("t"));
        return;
      case "bk.m":
        await showConfirm(userId, replyToken, params);
        return;
      case "bk.note":
        await askNote(userId, replyToken, params);
        return;
      case "bk.ok":
        await createBookingFromChat(userId, replyToken, params);
        return;
      case "bk.x":
        await cancelBookingFlow(replyToken);
        return;
      case "mybk":
        await replyMyBookings(userId, replyToken);
        return;
      case "bkc":
        await confirmCancelBooking(userId, replyToken, params.get("b"));
        return;
      case "bkcok":
        await cancelBookingFromChat(userId, replyToken, params.get("b"));
        return;
      case "noop":
        return;
    }
    // Approve/reject cards use the original `action=` format.
    await handleApprovalPostback(userId, event.postback.data, replyToken);
  }
}
