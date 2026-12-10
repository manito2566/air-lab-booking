import { getFirestore } from "firebase-admin/firestore";
import * as logger from "firebase-functions/logger";
import { onDocumentCreated } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import {
  bangkokTime,
  getApproverLineUserIds,
  isApproverLineUser,
  isApproverRole,
  lineChannelAccessToken,
  NOT_APPROVER_TEXT,
  openUrl,
  startOfBangkokDayIso,
} from "./config";
import { pushLineMessage, pushLineMessageToMany, replyLineMessage, type LineMessage } from "./lineClient";

// Room entry/exit (accessLogs) on the LINE side:
//  - onAccessLogCreated: re-checks the booking match server-side and alerts
//    staff on LINE when someone enters a room with no booking.
//  - remindCheckout: tells users who are still checked in after their
//    booking ended to scan out.
//  - replyWhoIsIn: the staff menu's "ใครอยู่ในห้อง" answer, in chat.

/** Keep in sync with ACCESS_GRACE_MINUTES in src/lib/access-log/api.ts. */
const ACCESS_GRACE_MINUTES = 15;
const GRACE_MS = ACCESS_GRACE_MINUTES * 60 * 1000;

interface AccessLogDoc {
  userId: string;
  roomId: string;
  bookingId?: string | null;
  action: "in" | "out";
  timestamp: string;
  matchedBooking: boolean;
}

interface BookingDoc {
  roomId: string;
  userId: string;
  start: string;
  end: string;
  status: string;
  checkoutReminderSentAt?: string;
}

const ROOM_FALLBACK = "ห้องปฏิบัติการ";

async function getRoomNames(roomIds: string[]): Promise<Map<string, string>> {
  const db = getFirestore();
  const unique = Array.from(new Set(roomIds));
  const snaps = await Promise.all(unique.map((id) => db.collection("rooms").doc(id).get()));
  return new Map(snaps.map((s) => [s.id, (s.data()?.name as string) || ROOM_FALLBACK]));
}

async function getUsers(userIds: string[]) {
  const db = getFirestore();
  const unique = Array.from(new Set(userIds));
  const snaps = await Promise.all(unique.map((id) => db.collection("users").doc(id).get()));
  return new Map(
    snaps.map((s) => {
      const d = s.data();
      return [
        s.id,
        {
          name: (d?.name as string) || (d?.email as string) || "ไม่ทราบชื่อ",
          role: d?.role as unknown,
          lineUserId: (d?.lineUserId as string | undefined) || null,
        },
      ];
    }),
  );
}

/** ID of an approved booking of this user/room covering `atMs` (± grace), or null. */
async function findMatchingBookingId(userId: string, roomId: string, atMs: number): Promise<string | null> {
  const snap = await getFirestore()
    .collection("bookings")
    .where("userId", "==", userId)
    .where("roomId", "==", roomId)
    .where("status", "==", "approved")
    .get();
  for (const d of snap.docs) {
    const b = d.data() as BookingDoc;
    if (Date.parse(b.start) - GRACE_MS <= atMs && atMs < Date.parse(b.end) + GRACE_MS) return d.id;
  }
  return null;
}

// ---------------------------------------------------------------------------
// New entry/exit log → verify booking match; alert staff on unbooked entry.
// The client computes matchedBooking itself, but that's only a hint: this
// re-checks against the server's clock and corrects the log if needed, so
// reports and the "who's in" view can trust it.
// ---------------------------------------------------------------------------

export const onAccessLogCreated = onDocumentCreated(
  { document: "accessLogs/{logId}", secrets: [lineChannelAccessToken] },
  async (event) => {
    const snap = event.data;
    const log = snap?.data() as AccessLogDoc | undefined;
    if (!snap || !log) return;

    const atMs = Date.parse(event.time);
    const bookingId = await findMatchingBookingId(log.userId, log.roomId, atMs);
    const matched = bookingId !== null;
    if (matched !== log.matchedBooking || bookingId !== (log.bookingId ?? null)) {
      await snap.ref.update({ matchedBooking: matched, bookingId });
    }

    if (log.action !== "in" || matched) return;

    const users = await getUsers([log.userId]);
    const user = users.get(log.userId);
    // Staff/instructors may use rooms without booking; don't alert on them.
    if (isApproverRole(user?.role)) return;

    const approverIds = await getApproverLineUserIds();
    if (approverIds.length === 0) return;

    const roomName = (await getRoomNames([log.roomId])).get(log.roomId) ?? ROOM_FALLBACK;
    const userName = user?.name ?? "ไม่ทราบชื่อ";
    const time = bangkokTime(event.time);

    const message: LineMessage = {
      type: "flex",
      altText: `⚠️ ${userName} เข้า${roomName} โดยไม่มีการจอง (${time})`,
      contents: {
        type: "bubble",
        body: {
          type: "box",
          layout: "vertical",
          spacing: "sm",
          contents: [
            { type: "text", text: "⚠️ เข้าห้องโดยไม่มีการจอง", weight: "bold", color: "#B45309" },
            { type: "text", text: userName, size: "lg", weight: "bold", wrap: true },
            { type: "text", text: `${roomName} · ${time} น.`, size: "sm", color: "#555555", wrap: true },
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
                label: "ดูใครอยู่ในห้อง",
                uri: openUrl(`/access-log/room/${encodeURIComponent(log.roomId)}`),
              },
            },
          ],
        },
      },
    };
    await pushLineMessageToMany(approverIds, message);
  },
);

// ---------------------------------------------------------------------------
// Scheduled: remind users still checked in after their booking ended.
// Looks at bookings that ended between 2 hours and ACCESS_GRACE_MINUTES ago
// (a range on `end` alone, served by the automatic single-field index); a
// booking gets at most one reminder (checkoutReminderSentAt).
// ---------------------------------------------------------------------------

const REMINDER_LOOKBACK_MS = 2 * 60 * 60 * 1000;

export const remindCheckout = onSchedule(
  { schedule: "every 15 minutes", timeZone: "Asia/Bangkok", secrets: [lineChannelAccessToken] },
  async () => {
    const db = getFirestore();
    const now = Date.now();
    const snap = await db
      .collection("bookings")
      .where("end", ">=", new Date(now - REMINDER_LOOKBACK_MS).toISOString())
      .where("end", "<=", new Date(now - GRACE_MS).toISOString())
      .get();

    for (const bookingDoc of snap.docs) {
      const booking = bookingDoc.data() as BookingDoc;
      if (booking.status !== "approved" || booking.checkoutReminderSentAt) continue;

      // Needs the composite index (userId, timestamp) from firestore.indexes.json.
      const logsSnap = await db
        .collection("accessLogs")
        .where("userId", "==", booking.userId)
        .where("timestamp", ">=", new Date(Date.parse(booking.start) - GRACE_MS).toISOString())
        .get();
      const latest = logsSnap.docs
        .map((d) => d.data() as AccessLogDoc)
        .filter((l) => l.roomId === booking.roomId)
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp))[0];
      if (latest?.action !== "in") continue;

      const user = (await getUsers([booking.userId])).get(booking.userId);
      if (user?.lineUserId) {
        const roomName = (await getRoomNames([booking.roomId])).get(booking.roomId) ?? ROOM_FALLBACK;
        await pushLineMessage(user.lineUserId, {
          type: "flex",
          altText: `หมดเวลาจอง${roomName}แล้ว อย่าลืมสแกนออก`,
          contents: {
            type: "bubble",
            body: {
              type: "box",
              layout: "vertical",
              spacing: "sm",
              contents: [
                { type: "text", text: "⏰ หมดเวลาจองแล้ว", weight: "bold" },
                {
                  type: "text",
                  text: `${roomName} (ถึง ${bangkokTime(booking.end)} น.)\nถ้าออกจากห้องแล้ว กรุณาสแกนออก และกด \"ใช้งานเสร็จแล้ว\" ที่อุปกรณ์ที่ใช้อยู่`,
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
                    label: "สแกนออก",
                    uri: openUrl(`/access-log?room=${encodeURIComponent(booking.roomId)}`),
                  },
                },
              ],
            },
          },
        });
      } else {
        logger.info("remindCheckout: user has no lineUserId", { bookingId: bookingDoc.id });
      }
      await bookingDoc.ref.update({ checkoutReminderSentAt: new Date().toISOString() });
    }
  },
);

// ---------------------------------------------------------------------------
// Staff menu "ใครอยู่ในห้อง": who is in each room right now, from today's
// scans (each person's latest action per room). Uses the free reply API.
// ---------------------------------------------------------------------------

const MAX_WHOIN_ROWS = 40;

export async function replyWhoIsIn(lineUserId: string, replyToken: string): Promise<void> {
  if (!(await isApproverLineUser(lineUserId))) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }

  const snap = await getFirestore()
    .collection("accessLogs")
    .where("timestamp", ">=", startOfBangkokDayIso())
    .get();
  const latest = new Map<string, AccessLogDoc>();
  for (const log of snap.docs.map((d) => d.data() as AccessLogDoc)) {
    const key = `${log.roomId}|${log.userId}`;
    const prev = latest.get(key);
    if (!prev || log.timestamp > prev.timestamp) latest.set(key, log);
  }
  const inside = Array.from(latest.values())
    .filter((l) => l.action === "in")
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  if (inside.length === 0) {
    await replyLineMessage(replyToken, "ตอนนี้ไม่มีใครอยู่ในห้อง (ตามการสแกนวันนี้)");
    return;
  }

  const [roomNames, users] = await Promise.all([
    getRoomNames(inside.map((l) => l.roomId)),
    getUsers(inside.map((l) => l.userId)),
  ]);

  const byRoom = new Map<string, AccessLogDoc[]>();
  for (const log of inside) byRoom.set(log.roomId, [...(byRoom.get(log.roomId) ?? []), log]);

  const rows: Record<string, unknown>[] = [];
  let shown = 0;
  for (const [roomId, logs] of byRoom) {
    rows.push({
      type: "text",
      text: `${roomNames.get(roomId) ?? ROOM_FALLBACK} (${logs.length} คน)`,
      weight: "bold",
      margin: rows.length ? "lg" : "none",
      wrap: true,
    });
    for (const log of logs) {
      if (shown >= MAX_WHOIN_ROWS) break;
      shown++;
      rows.push({
        type: "box",
        layout: "horizontal",
        contents: [
          {
            type: "text",
            text: `${log.matchedBooking ? "" : "⚠️ "}${users.get(log.userId)?.name ?? "ไม่ทราบชื่อ"}`,
            size: "sm",
            flex: 4,
            wrap: true,
          },
          { type: "text", text: bangkokTime(log.timestamp), size: "sm", color: "#777777", align: "end", flex: 1 },
        ],
      });
    }
  }
  if (shown < inside.length) {
    rows.push({ type: "text", text: `และอีก ${inside.length - shown} คน`, size: "xs", color: "#777777", margin: "md" });
  }
  rows.push({ type: "text", text: "⚠️ = ไม่มีการจอง", size: "xxs", color: "#999999", margin: "lg" });

  await replyLineMessage(replyToken, {
    type: "flex",
    altText: `ตอนนี้มีคนอยู่ในห้อง ${inside.length} คน`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        contents: [{ type: "text", text: `ใครอยู่ในห้องตอนนี้ · ${inside.length} คน`, weight: "bold", size: "lg" }],
      },
      body: { type: "box", layout: "vertical", spacing: "sm", contents: rows },
      footer: {
        type: "box",
        layout: "vertical",
        contents: [
          {
            type: "button",
            style: "secondary",
            height: "sm",
            action: { type: "uri", label: "ดูในเว็บ", uri: openUrl("/access-log") },
          },
        ],
      },
    },
  });
}
