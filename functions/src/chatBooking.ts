import { getFirestore } from "firebase-admin/firestore";
import {
  ACTIVE_STATUSES,
  BOOKING_TYPE_TH,
  initialStatusFor,
  rangesOverlap,
  type BookingStatus,
  type BookingType,
} from "./bookingRules";
import { bangkokTime, isApproverRole, linkedAppUser, openUrl, type LinkedAppUser } from "./config";
import { buildLinkCard } from "./lineLink";
import { replyLineMessage, type LineMessage } from "./lineClient";
import { getRoomNames, ROOM_FALLBACK } from "./lookup";

// Phase E: book a room inside LINE chat, then view / cancel "my bookings".
//
// The flow is stateless: every step's postback carries the choices so far,
//   a=book → a=bk.r&r=ROOM → a=bk.d&r&d=YYYY-MM-DD → a=bk.t&r&d&t=HH:MM
//   → a=bk.m&r&d&t&m=MINUTES → (confirm card) a=bk.ok&r&d&t&m&y=TYPE
// and the server re-validates everything on bk.ok inside a transaction, so a
// stale card or a double tap can never double-book. Only the optional note
// (free text, too long for postback data) is kept in lineBookingDrafts.
// Every reply uses the free reply API.

type Row = Record<string, unknown>;

interface RoomDoc {
  name?: string;
  openHours?: Record<string, { open: string; close: string } | null>;
}

interface BookingDoc {
  roomId: string;
  userId: string;
  type: BookingType;
  start: string;
  end: string;
  status: BookingStatus;
  note?: string;
  rejectReason?: string;
}

const DAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const FALLBACK_HOURS = { open: "08:00", close: "18:00" };
const DURATIONS = [30, 60, 90, 120, 180, 240];
const DATE_CHOICES = 7;
const MAX_ADVANCE_DAYS = 60;
const MAX_TIME_CHOICES = 12;
const NOTE_MINUTES = 15;
const MAX_NOTE_LENGTH = 300;
const DRAFTS = "lineBookingDrafts";
const MAX_MY_BOOKINGS = 9;

// ---------------------------------------------------------------------------
// Small helpers (all times are Bangkok)
// ---------------------------------------------------------------------------

function todayBangkok(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T12:00:00+07:00`) + n * 86_400_000).toLocaleDateString("en-CA", {
    timeZone: "Asia/Bangkok",
  });
}

function isDay(v: string | null | undefined): v is string {
  return Boolean(v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00+07:00`)));
}

function isTime(v: string | null | undefined): v is string {
  return Boolean(v && /^([01]\d|2[0-3]):[0-5]\d$/.test(v));
}

function toMin(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

function fromMin(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
}

function iso(day: string, min: number): string {
  // min may be 1440 (midnight at the end of the day).
  return new Date(Date.parse(`${day}T00:00:00+07:00`) + min * 60_000).toISOString();
}

function nowMinBangkok(): number {
  return toMin(new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Bangkok" }));
}

function thaiDay(day: string, opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short" }): string {
  return new Date(`${day}T12:00:00+07:00`).toLocaleDateString("th-TH", { ...opts, timeZone: "Asia/Bangkok" });
}

function dayLabel(day: string): string {
  const today = todayBangkok();
  if (day === today) return `วันนี้ (${thaiDay(day, { day: "numeric", month: "short" })})`;
  if (day === addDays(today, 1)) return `พรุ่งนี้ (${thaiDay(day, { day: "numeric", month: "short" })})`;
  return thaiDay(day);
}

function durationLabel(m: number): string {
  if (m < 60) return `${m} นาที`;
  return m % 60 ? `${Math.floor(m / 60)}.5 ชม.` : `${m / 60} ชม.`;
}

function qr(label: string, data: string, displayText: string): Row {
  return { type: "action", action: { type: "postback", label: label.slice(0, 20), data, displayText } };
}

function q(params: Record<string, string | number>): string {
  return Object.entries(params)
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join("&");
}

/** Opening hours that apply to this user on this day, or null when closed. Staff/instructors may book outside opening hours. */
function hoursFor(room: RoomDoc, day: string, approver: boolean): { open: number; close: number } | null {
  const key = DAY_KEYS[new Date(`${day}T12:00:00+07:00`).getUTCDay()];
  const set = room.openHours?.[key];
  if (set === null) return approver ? { open: toMin(FALLBACK_HOURS.open), close: 24 * 60 } : null;
  const h = set ?? FALLBACK_HOURS;
  return { open: toMin(h.open), close: approver ? 24 * 60 : toMin(h.close) };
}

async function getRoom(roomId: string): Promise<RoomDoc | null> {
  const snap = await getFirestore().collection("rooms").doc(roomId).get();
  return snap.exists ? (snap.data() as RoomDoc) : null;
}

async function activeBookingsOnDay(roomId: string, day: string): Promise<Array<BookingDoc & { id: string }>> {
  const snap = await getFirestore().collection("bookings").where("roomId", "==", roomId).get();
  const dayStart = iso(day, 0);
  const dayEnd = iso(day, 24 * 60);
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as BookingDoc) }))
    .filter((b) => ACTIVE_STATUSES.includes(b.status) && rangesOverlap(b.start, b.end, dayStart, dayEnd))
    .sort((a, b) => a.start.localeCompare(b.start));
}

function isFree(bookings: BookingDoc[], startIso: string, endIso: string): boolean {
  return !bookings.some((b) => rangesOverlap(b.start, b.end, startIso, endIso));
}

async function requireLinked(lineUserId: string, replyToken: string): Promise<LinkedAppUser | null> {
  const user = await linkedAppUser(lineUserId);
  if (!user) {
    await replyLineMessage(replyToken, await buildLinkCard(lineUserId, "ต้องเชื่อมบัญชีก่อน จึงจะจองห้องในแชทได้"));
    return null;
  }
  return user;
}

// ---------------------------------------------------------------------------
// Step 1: room
// ---------------------------------------------------------------------------

export async function startBooking(lineUserId: string, replyToken: string) {
  if (!(await requireLinked(lineUserId, replyToken))) return;
  const snap = await getFirestore().collection("rooms").get();
  const rooms = snap.docs
    .map((d) => ({ id: d.id, name: ((d.data() as RoomDoc).name as string) || ROOM_FALLBACK }))
    .sort((a, b) => a.name.localeCompare(b.name, "th"));
  if (rooms.length === 0) {
    await replyLineMessage(replyToken, "ยังไม่มีห้องในระบบ ติดต่อเจ้าหน้าที่");
    return;
  }
  if (rooms.length === 1) {
    await askDate(lineUserId, replyToken, rooms[0].id);
    return;
  }
  await replyLineMessage(replyToken, {
    type: "text",
    text: "จองห้องไหน?",
    quickReply: { items: rooms.slice(0, 13).map((r) => qr(r.name, q({ a: "bk.r", r: r.id }), r.name)) },
  });
}

// ---------------------------------------------------------------------------
// Step 2: date
// ---------------------------------------------------------------------------

export async function askDate(lineUserId: string, replyToken: string, roomId: string | null, note?: string) {
  const user = await requireLinked(lineUserId, replyToken);
  if (!user || !roomId) return;
  const room = await getRoom(roomId);
  if (!room) {
    await replyLineMessage(replyToken, "ไม่พบห้องนี้แล้ว กด \"จองห้อง\" ใหม่อีกครั้ง");
    return;
  }
  const approver = isApproverRole(user.role);
  const today = todayBangkok();
  const nowMin = nowMinBangkok();
  const days: string[] = [];
  for (let i = 0; i < 14 && days.length < DATE_CHOICES; i++) {
    const day = addDays(today, i);
    const hours = hoursFor(room, day, approver);
    if (!hours) continue;
    if (i === 0 && nowMin > hours.close - 30) continue;
    days.push(day);
  }
  const roomName = room.name || ROOM_FALLBACK;
  await replyLineMessage(replyToken, {
    type: "text",
    text: `${note ? `${note}\n\n` : ""}${roomName}: จองวันไหน?`,
    quickReply: {
      items: [
        ...days.map((d) => qr(dayLabel(d), q({ a: "bk.d", r: roomId, d }), dayLabel(d))),
        {
          type: "action",
          action: {
            type: "datetimepicker",
            label: "เลือกวันอื่น",
            data: q({ a: "bk.d", r: roomId }),
            mode: "date",
            initial: days[0] ?? today,
            min: today,
            max: addDays(today, MAX_ADVANCE_DAYS),
          },
        },
      ],
    },
  });
}

// ---------------------------------------------------------------------------
// Step 3: start time
// ---------------------------------------------------------------------------

export async function askTime(
  lineUserId: string,
  replyToken: string,
  roomId: string | null,
  day: string | null | undefined,
  note?: string,
) {
  const user = await requireLinked(lineUserId, replyToken);
  if (!user || !roomId) return;
  if (!isDay(day)) {
    await askDate(lineUserId, replyToken, roomId);
    return;
  }
  const room = await getRoom(roomId);
  if (!room) return;
  const approver = isApproverRole(user.role);
  const today = todayBangkok();
  if (day < today || day > addDays(today, MAX_ADVANCE_DAYS)) {
    await askDate(lineUserId, replyToken, roomId, `จองได้ตั้งแต่วันนี้ถึงอีก ${MAX_ADVANCE_DAYS} วันข้างหน้า`);
    return;
  }
  const hours = hoursFor(room, day, approver);
  if (!hours) {
    await askDate(lineUserId, replyToken, roomId, `${thaiDay(day)} ห้องปิด เลือกวันอื่น`);
    return;
  }

  const bookings = await activeBookingsOnDay(roomId, day);
  const nowMin = day === today ? nowMinBangkok() : -1;
  const latestStart = Math.min(hours.close, 24 * 60) - 30;
  const candidates: number[] = [];
  if (nowMin >= hours.open && nowMin < latestStart) candidates.push(Math.ceil(nowMin / 30) * 30);
  for (let m = hours.open; m <= latestStart; m += 60) if (m > nowMin) candidates.push(m);
  const slots = Array.from(new Set(candidates))
    .filter((m) => m <= latestStart)
    .sort((a, b) => a - b)
    .filter((m) => isFree(bookings, iso(day, m), iso(day, m + 30)))
    .slice(0, MAX_TIME_CHOICES);

  const busy = bookings.length
    ? `\nจองแล้ว: ${bookings.map((b) => `${bangkokTime(b.start)}–${bangkokTime(b.end)}`).join(", ")}`
    : "\nยังไม่มีใครจอง";
  const openText = approver ? "" : `\nเวลาเปิด ${fromMin(hours.open)}–${fromMin(hours.close)} น.`;
  const timePicker: Row = {
    type: "action",
    action: {
      type: "datetimepicker",
      label: "เลือกเวลาอื่น",
      data: q({ a: "bk.t", r: roomId, d: day }),
      mode: "time",
      initial: fromMin(slots[0] ?? hours.open),
      ...(approver ? {} : { min: fromMin(hours.open), max: fromMin(latestStart) }),
    },
  };
  const otherDay = qr("เปลี่ยนวัน", q({ a: "bk.r", r: roomId }), "เปลี่ยนวัน");

  if (slots.length === 0) {
    await replyLineMessage(replyToken, {
      type: "text",
      text: `${note ? `${note}\n\n` : ""}${room.name || ROOM_FALLBACK} ${thaiDay(day)} ไม่มีช่วงว่างแล้ว${busy}`,
      quickReply: { items: [otherDay] },
    });
    return;
  }
  await replyLineMessage(replyToken, {
    type: "text",
    text: `${note ? `${note}\n\n` : ""}${room.name || ROOM_FALLBACK} ${thaiDay(day)}\nเริ่มกี่โมง?${openText}${busy}`,
    quickReply: {
      items: [
        ...slots.map((m) => qr(fromMin(m), q({ a: "bk.t", r: roomId, d: day, t: fromMin(m) }), `เริ่ม ${fromMin(m)} น.`)),
        timePicker,
      ].slice(0, 13),
    },
  });
}

// ---------------------------------------------------------------------------
// Step 4: duration
// ---------------------------------------------------------------------------

interface Slot {
  user: LinkedAppUser;
  room: RoomDoc;
  roomId: string;
  day: string;
  start: number;
}

/** Validates room/day/start for this user; replies (re-asking) and returns null when invalid. */
async function checkSlot(
  lineUserId: string,
  replyToken: string,
  roomId: string | null,
  day: string | null,
  time: string | null | undefined,
): Promise<Slot | null> {
  const user = await requireLinked(lineUserId, replyToken);
  if (!user || !roomId) return null;
  if (!isDay(day)) {
    await askDate(lineUserId, replyToken, roomId);
    return null;
  }
  if (!isTime(time)) {
    await askTime(lineUserId, replyToken, roomId, day);
    return null;
  }
  const room = await getRoom(roomId);
  if (!room) {
    await replyLineMessage(replyToken, "ไม่พบห้องนี้แล้ว กด \"จองห้อง\" ใหม่อีกครั้ง");
    return null;
  }
  const approver = isApproverRole(user.role);
  const hours = hoursFor(room, day, approver);
  const start = toMin(time);
  if (!hours) {
    await askDate(lineUserId, replyToken, roomId, `${thaiDay(day)} ห้องปิด เลือกวันอื่น`);
    return null;
  }
  if (Date.parse(iso(day, start)) < Date.now() - 5 * 60_000) {
    await askTime(lineUserId, replyToken, roomId, day, `${time} น. ผ่านไปแล้ว เลือกเวลาใหม่`);
    return null;
  }
  // Staff/instructors may book outside opening hours (the time picker has no limits for them).
  if (approver ? start > 24 * 60 - 30 : start < hours.open || start > hours.close - 30) {
    await askTime(lineUserId, replyToken, roomId, day, `${time} น. อยู่นอกเวลาเปิดห้อง`);
    return null;
  }
  return { user, room, roomId, day, start };
}

export async function askDuration(
  lineUserId: string,
  replyToken: string,
  roomId: string | null,
  day: string | null,
  time: string | null | undefined,
) {
  const slot = await checkSlot(lineUserId, replyToken, roomId, day, time);
  if (!slot) return;
  const approver = isApproverRole(slot.user.role);
  const hours = hoursFor(slot.room, slot.day, approver)!;
  const bookings = await activeBookingsOnDay(slot.roomId, slot.day);
  const options = DURATIONS.filter(
    (m) => slot.start + m <= hours.close && isFree(bookings, iso(slot.day, slot.start), iso(slot.day, slot.start + m)),
  );
  const t = fromMin(slot.start);
  if (options.length === 0) {
    await askTime(lineUserId, replyToken, slot.roomId, slot.day, `⛔ ${t} น. มีคนจองแล้ว เลือกเวลาใหม่`);
    return;
  }
  const limitNote =
    options.length < DURATIONS.length ? `\n(ใช้ได้ถึง ${fromMin(slot.start + options[options.length - 1])} น. เพราะมีการจองต่อ หรือใกล้เวลาปิด)` : "";
  await replyLineMessage(replyToken, {
    type: "text",
    text: `เริ่ม ${t} น. ใช้นานเท่าไร?${limitNote}`,
    quickReply: {
      items: [
        ...options.map((m) =>
          qr(
            `${durationLabel(m)} (ถึง ${fromMin(slot.start + m)})`,
            q({ a: "bk.m", r: slot.roomId, d: slot.day, t, m }),
            `${durationLabel(m)} (${t}–${fromMin(slot.start + m)} น.)`,
          ),
        ),
        qr("เปลี่ยนเวลา", q({ a: "bk.d", r: slot.roomId, d: slot.day }), "เปลี่ยนเวลา"),
      ],
    },
  });
}

// ---------------------------------------------------------------------------
// Step 5: confirm card (+ optional note)
// ---------------------------------------------------------------------------

interface Choice extends Slot {
  minutes: number;
}

async function checkChoice(
  lineUserId: string,
  replyToken: string,
  params: URLSearchParams,
): Promise<Choice | null> {
  const slot = await checkSlot(lineUserId, replyToken, params.get("r"), params.get("d"), params.get("t"));
  if (!slot) return null;
  const minutes = Number(params.get("m"));
  if (!DURATIONS.includes(minutes)) {
    await askDuration(lineUserId, replyToken, slot.roomId, slot.day, fromMin(slot.start));
    return null;
  }
  const hours = hoursFor(slot.room, slot.day, isApproverRole(slot.user.role))!;
  if (slot.start + minutes > hours.close) {
    await askDuration(lineUserId, replyToken, slot.roomId, slot.day, fromMin(slot.start));
    return null;
  }
  return { ...slot, minutes };
}

function choiceParams(c: Choice): Record<string, string | number> {
  return { r: c.roomId, d: c.day, t: fromMin(c.start), m: c.minutes };
}

/** The note typed in the last NOTE_MINUTES; it follows the user if they change the time, and is shown on the card before sending. */
async function draftNote(lineUserId: string): Promise<string | undefined> {
  const draft = (await getFirestore().collection(DRAFTS).doc(lineUserId).get()).data();
  if (!draft || Date.now() > Date.parse(draft.expiresAt as string)) return undefined;
  return (draft.note as string | undefined) || undefined;
}

function confirmCard(c: Choice, note: string | undefined): LineMessage {
  const approver = isApproverRole(c.user.role);
  const params = choiceParams(c);
  const roomName = c.room.name || ROOM_FALLBACK;
  const time = `${fromMin(c.start)}–${fromMin(c.start + c.minutes)} น.`;
  const button = (label: string, data: string, style: "primary" | "secondary" | "link" = "secondary"): Row => ({
    type: "button",
    style,
    height: "sm",
    action: { type: "postback", label, data, displayText: label },
  });
  const confirmButtons: Row[] = approver
    ? [
        button("ยืนยัน: คาบเรียน", q({ a: "bk.ok", ...params, y: "class" }), "primary"),
        button("ยืนยัน: อบรม/ใช้งาน", q({ a: "bk.ok", ...params, y: "training" }), "primary"),
      ]
    : [button("ส่งคำขอ", q({ a: "bk.ok", ...params, y: "open_lab" }), "primary")];

  const row = (label: string, value: string, color?: string): Row => ({
    type: "box",
    layout: "baseline",
    spacing: "sm",
    contents: [
      { type: "text", text: label, size: "sm", color: "#777777", flex: 2 },
      { type: "text", text: value, size: "sm", wrap: true, flex: 5, ...(color ? { color } : {}) },
    ],
  });

  return {
    type: "flex",
    altText: `ยืนยันการจอง ${roomName} ${thaiDay(c.day)} ${time}`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        contents: [{ type: "text", text: "ยืนยันการจอง", weight: "bold", size: "lg" }],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          row("ห้อง", roomName),
          row("วัน", thaiDay(c.day, { weekday: "short", day: "numeric", month: "short", year: "numeric" })),
          row("เวลา", `${time} (${durationLabel(c.minutes)})`),
          approver
            ? row("ประเภท", "เลือกจากปุ่มด้านล่าง (อนุมัติทันที)")
            : row("ประเภท", "ขอใช้ห้อง · ต้องรอเจ้าหน้าที่อนุมัติ", "#B45309"),
          row("หมายเหตุ", note ?? (approver ? "–" : "ยังไม่ระบุ (แนะนำให้บอกวัตถุประสงค์)"), note ? undefined : "#999999"),
        ],
      },
      footer: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          ...confirmButtons,
          button(note ? "แก้หมายเหตุ" : "เพิ่มหมายเหตุ / วัตถุประสงค์", q({ a: "bk.note", ...params })),
          button("ยกเลิก", "a=bk.x", "link"),
        ],
      },
    },
  };
}

export async function showConfirm(lineUserId: string, replyToken: string, params: URLSearchParams) {
  const c = await checkChoice(lineUserId, replyToken, params);
  if (!c) return;
  const bookings = await activeBookingsOnDay(c.roomId, c.day);
  if (!isFree(bookings, iso(c.day, c.start), iso(c.day, c.start + c.minutes))) {
    await askTime(lineUserId, replyToken, c.roomId, c.day, "⛔ ช่วงนี้มีคนจองแล้ว เลือกเวลาใหม่");
    return;
  }
  await replyLineMessage(replyToken, confirmCard(c, await draftNote(lineUserId)));
}

export async function askNote(lineUserId: string, replyToken: string, params: URLSearchParams) {
  const c = await checkChoice(lineUserId, replyToken, params);
  if (!c) return;
  const ref = getFirestore().collection(DRAFTS).doc(lineUserId);
  const previous = await draftNote(lineUserId);
  await ref.set({
    params: q(choiceParams(c)),
    awaitingNote: true,
    ...(previous ? { note: previous } : {}),
    expiresAt: new Date(Date.now() + NOTE_MINUTES * 60_000).toISOString(),
  });
  await replyLineMessage(
    replyToken,
    `พิมพ์หมายเหตุหรือวัตถุประสงค์ แล้วส่งในแชทนี้ได้เลย เช่น "ทำโปรเจกต์หุ่นยนต์ 3 คน"\n(พิมพ์ "ยกเลิก" ถ้าไม่ต้องการเพิ่ม)`,
  );
}

/** If this LINE user was asked for a booking note, use this text for it and return true. */
export async function consumeBookingNote(lineUserId: string, replyToken: string, text: string): Promise<boolean> {
  const ref = getFirestore().collection(DRAFTS).doc(lineUserId);
  const draft = (await ref.get()).data();
  if (!draft?.awaitingNote) return false;
  if (Date.now() > Date.parse(draft.expiresAt as string)) {
    await ref.delete();
    return false;
  }
  const cancelled = text === "ยกเลิก";
  await ref.update(cancelled ? { awaitingNote: false } : { awaitingNote: false, note: text.slice(0, MAX_NOTE_LENGTH) });
  // Show the confirm card again (re-validated), now with the note.
  await showConfirm(lineUserId, replyToken, new URLSearchParams(draft.params as string));
  return true;
}

// ---------------------------------------------------------------------------
// Step 6: create the booking (server-side, transactional overlap check)
// ---------------------------------------------------------------------------

export async function createBookingFromChat(lineUserId: string, replyToken: string, params: URLSearchParams) {
  const c = await checkChoice(lineUserId, replyToken, params);
  if (!c) return;
  const approver = isApproverRole(c.user.role);
  const requested = params.get("y") as BookingType | null;
  const type: BookingType = approver && (requested === "class" || requested === "training") ? requested : "open_lab";
  const status = initialStatusFor(type);
  const start = iso(c.day, c.start);
  const end = iso(c.day, c.start + c.minutes);
  const note = await draftNote(lineUserId);

  const db = getFirestore();
  const newRef = db.collection("bookings").doc();
  const result = await db.runTransaction(async (tx) => {
    // Admin SDK transactions can read a query, so this check and the write are atomic.
    const snap = await tx.get(db.collection("bookings").where("roomId", "==", c.roomId));
    const clash = snap.docs
      .map((d) => d.data() as BookingDoc)
      .find((b) => ACTIVE_STATUSES.includes(b.status) && rangesOverlap(b.start, b.end, start, end));
    if (clash) {
      const same = clash.userId === c.user.id && clash.start === start && clash.end === end;
      return { kind: same ? ("duplicate" as const) : ("clash" as const) };
    }
    tx.set(newRef, {
      roomId: c.roomId,
      userId: c.user.id,
      type,
      start,
      end,
      status,
      createdAt: new Date().toISOString(),
      ...(note ? { note } : {}),
    });
    return { kind: "created" as const };
  });

  if (result.kind === "duplicate") {
    await replyLineMessage(replyToken, {
      type: "text",
      text: "คุณส่งการจองช่วงนี้ไปแล้ว",
      quickReply: { items: [qr("การจองของฉัน", "a=mybk", "การจองของฉัน")] },
    });
    return;
  }
  if (result.kind === "clash") {
    await askTime(lineUserId, replyToken, c.roomId, c.day, "⛔ ช่วงนี้เพิ่งมีคนจองไป เลือกเวลาใหม่");
    return;
  }
  await db.collection(DRAFTS).doc(lineUserId).delete();

  const roomName = c.room.name || ROOM_FALLBACK;
  const when = `${thaiDay(c.day)} ${fromMin(c.start)}–${fromMin(c.start + c.minutes)} น.`;
  const text =
    status === "pending_approval"
      ? `📨 ส่งคำขอใช้ ${roomName} แล้ว\n${when}\n⏳ รอเจ้าหน้าที่อนุมัติ ระบบจะแจ้งผลทาง LINE`
      : `✅ จอง ${roomName} แล้ว (${BOOKING_TYPE_TH[type]})\n${when}`;
  await replyLineMessage(replyToken, {
    type: "text",
    text,
    quickReply: {
      items: [qr("การจองของฉัน", "a=mybk", "การจองของฉัน"), qr("จองเพิ่ม", "a=book", "จองห้อง")],
    },
  });
}

export async function cancelBookingFlow(replyToken: string) {
  await replyLineMessage(replyToken, "ยกเลิกแล้ว ยังไม่ได้จอง");
}

// ---------------------------------------------------------------------------
// การจองของฉัน + ยกเลิก
// ---------------------------------------------------------------------------

const STATUS_STYLE: Record<string, { text: string; color: string }> = {
  pending_approval: { text: "⏳ รออนุมัติ", color: "#B45309" },
  approved: { text: "✅ อนุมัติแล้ว", color: "#15803D" },
  rejected: { text: "❌ ไม่อนุมัติ", color: "#B91C1C" },
};

export async function replyMyBookings(lineUserId: string, replyToken: string) {
  const user = await requireLinked(lineUserId, replyToken);
  if (!user) return;
  const snap = await getFirestore().collection("bookings").where("userId", "==", user.id).get();
  const now = Date.now();
  const mine = snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as BookingDoc) }))
    .filter((b) => b.status in STATUS_STYLE && Date.parse(b.end) > now)
    .sort((a, b) => a.start.localeCompare(b.start));

  if (mine.length === 0) {
    await replyLineMessage(replyToken, {
      type: "text",
      text: "ยังไม่มีการจองที่กำลังจะถึง",
      quickReply: { items: [qr("จองห้อง", "a=book", "จองห้อง")] },
    });
    return;
  }

  const rooms = await getRoomNames(mine.map((b) => b.roomId));
  const shown = mine.slice(0, MAX_MY_BOOKINGS);
  const bubbles: Row[] = shown.map((b) => {
    const style = STATUS_STYLE[b.status];
    const day = new Date(b.start).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
    const canCancel = b.status === "pending_approval" || b.status === "approved";
    return {
      type: "bubble",
      size: "kilo",
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          { type: "text", text: style.text, size: "sm", weight: "bold", color: style.color },
          { type: "text", text: rooms.get(b.roomId) ?? ROOM_FALLBACK, weight: "bold", wrap: true },
          { type: "text", text: thaiDay(day), size: "sm" },
          { type: "text", text: `${bangkokTime(b.start)}–${bangkokTime(b.end)} น.`, size: "sm" },
          ...(b.note ? [{ type: "text", text: `หมายเหตุ: ${b.note}`, size: "xs", color: "#777777", wrap: true, maxLines: 3 }] : []),
          ...(b.status === "rejected" && b.rejectReason
            ? [{ type: "text", text: `เหตุผล: ${b.rejectReason}`, size: "xs", color: "#B91C1C", wrap: true }]
            : []),
        ],
      },
      ...(canCancel
        ? {
            footer: {
              type: "box",
              layout: "vertical",
              contents: [
                {
                  type: "button",
                  style: "secondary",
                  height: "sm",
                  action: { type: "postback", label: "ยกเลิกการจอง", data: `a=bkc&b=${b.id}`, displayText: "ยกเลิกการจอง" },
                },
              ],
            },
          }
        : {}),
    };
  });

  bubbles.push({
    type: "bubble",
    size: "kilo",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      justifyContent: "center",
      contents: [
        {
          type: "text",
          text: mine.length > shown.length ? `และอีก ${mine.length - shown.length} รายการ` : "ต้องการจองเพิ่ม?",
          size: "sm",
          wrap: true,
          align: "center",
        },
      ],
    },
    footer: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        { type: "button", style: "primary", height: "sm", action: { type: "postback", label: "จองห้อง", data: "a=book", displayText: "จองห้อง" } },
        { type: "button", style: "link", height: "sm", action: { type: "uri", label: "ดูตารางในเว็บ", uri: openUrl("/bookings") } },
      ],
    },
  });

  await replyLineMessage(replyToken, {
    type: "flex",
    altText: `การจองของฉัน ${mine.length} รายการ`,
    contents: { type: "carousel", contents: bubbles },
  });
}

async function ownBooking(lineUserId: string, bookingId: string | null) {
  const user = await linkedAppUser(lineUserId);
  if (!user || !bookingId) return null;
  const ref = getFirestore().collection("bookings").doc(bookingId);
  const booking = (await ref.get()).data() as BookingDoc | undefined;
  if (!booking || booking.userId !== user.id) return null;
  return { user, ref, booking };
}

export async function confirmCancelBooking(lineUserId: string, replyToken: string, bookingId: string | null) {
  const own = await ownBooking(lineUserId, bookingId);
  if (!own) {
    await replyLineMessage(replyToken, "ไม่พบการจองนี้แล้ว");
    return;
  }
  const roomName = (await getRoomNames([own.booking.roomId])).get(own.booking.roomId) ?? ROOM_FALLBACK;
  const day = new Date(own.booking.start).toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  await replyLineMessage(replyToken, {
    type: "template",
    altText: "ยืนยันยกเลิกการจอง",
    template: {
      type: "confirm",
      text: `ยกเลิกการจอง ${roomName.slice(0, 40)}\n${thaiDay(day)} ${bangkokTime(own.booking.start)}–${bangkokTime(own.booking.end)} น.?`,
      actions: [
        { type: "postback", label: "ยกเลิกการจอง", data: `a=bkcok&b=${bookingId}`, displayText: "ยืนยันยกเลิกการจอง" },
        { type: "postback", label: "ไม่ยกเลิก", data: "a=noop", displayText: "ไม่ยกเลิก" },
      ],
    },
  });
}

export async function cancelBookingFromChat(lineUserId: string, replyToken: string, bookingId: string | null) {
  const own = await ownBooking(lineUserId, bookingId);
  if (!own) {
    await replyLineMessage(replyToken, "ไม่พบการจองนี้แล้ว (อาจยกเลิกไปแล้ว)");
    return;
  }
  // Same as the web app: cancelling deletes the booking.
  const result = await getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(own.ref);
    const b = snap.data() as BookingDoc | undefined;
    if (!b || b.userId !== own.user.id) return "missing" as const;
    if (b.status !== "pending_approval" && b.status !== "approved") return "locked" as const;
    if (Date.parse(b.end) <= Date.now()) return "past" as const;
    tx.delete(own.ref);
    return "deleted" as const;
  });
  const messages: Record<typeof result, string> = {
    missing: "ไม่พบการจองนี้แล้ว (อาจยกเลิกไปแล้ว)",
    locked: "การจองนี้ยกเลิกไม่ได้แล้ว (สถานะเปลี่ยนไปแล้ว)",
    past: "การจองนี้จบไปแล้ว ยกเลิกไม่ได้",
    deleted: "🗑️ ยกเลิกการจองแล้ว",
  };
  await replyLineMessage(replyToken, {
    type: "text",
    text: messages[result],
    quickReply: { items: [qr("การจองของฉัน", "a=mybk", "การจองของฉัน"), qr("จองห้อง", "a=book", "จองห้อง")] },
  });
}
