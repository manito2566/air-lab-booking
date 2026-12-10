import { FieldValue, getFirestore } from "firebase-admin/firestore";
import {
  approverAppUserId,
  bangkokTime,
  isApproverLineUser,
  NOT_APPROVER_TEXT,
  openUrl,
} from "./config";
import { replyLineMessage, type LineMessage } from "./lineClient";
import { getRoomNames, getUsers, ROOM_FALLBACK } from "./lookup";

// Phase D: staff daily work inside LINE chat (all replies are free).
//  - a=today[&d=YYYY-MM-DD]  : the day's bookings, with day navigation
//  - a=inuse                 : equipment in use; finish on the user's behalf
//  - reject reasons          : pick a reason (or type one) before rejecting

type Row = Record<string, unknown>;

interface BookingDoc {
  roomId: string;
  userId: string;
  type: "class" | "training" | "open_lab";
  start: string;
  end: string;
  status: string;
  note?: string;
}

const TYPE_TH: Record<string, string> = { class: "คาบเรียน", training: "อบรม", open_lab: "Open Lab" };
const STATUS_ICON: Record<string, string> = { pending_approval: "⏳ รออนุมัติ", approved: "✅", completed: "✔️ เสร็จ" };

// ---------------------------------------------------------------------------
// Dates (Bangkok)
// ---------------------------------------------------------------------------

function todayBangkok(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

function addDays(day: string, n: number): string {
  const d = new Date(Date.parse(`${day}T12:00:00+07:00`) + n * 86_400_000);
  return d.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

function thaiDay(day: string): string {
  return new Date(`${day}T12:00:00+07:00`).toLocaleDateString("th-TH", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "2-digit",
    timeZone: "Asia/Bangkok",
  });
}

function isDay(value: string | null | undefined): value is string {
  return Boolean(value && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00+07:00`)));
}

// ---------------------------------------------------------------------------
// ตารางวันนี้
// ---------------------------------------------------------------------------

const MAX_SCHEDULE_ROWS = 25;

export async function replyDaySchedule(lineUserId: string, replyToken: string, dayParam?: string | null) {
  if (!(await isApproverLineUser(lineUserId))) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }
  const day = isDay(dayParam) ? dayParam : todayBangkok();
  const dayStart = new Date(`${day}T00:00:00+07:00`).toISOString();
  const dayEnd = new Date(`${addDays(day, 1)}T00:00:00+07:00`).toISOString();

  const snap = await getFirestore()
    .collection("bookings")
    .where("start", ">=", dayStart)
    .where("start", "<", dayEnd)
    .get();
  const bookings = snap.docs
    .map((d) => d.data() as BookingDoc)
    .filter((b) => b.status in STATUS_ICON)
    .sort((a, b) => a.start.localeCompare(b.start));

  const [rooms, users] = await Promise.all([
    getRoomNames(bookings.map((b) => b.roomId)),
    getUsers(bookings.map((b) => b.userId)),
  ]);
  const multiRoom = rooms.size > 1;
  const pendingCount = bookings.filter((b) => b.status === "pending_approval").length;

  const rows: Row[] = bookings.slice(0, MAX_SCHEDULE_ROWS).map((b, idx) => ({
    type: "box",
    layout: "vertical",
    margin: idx ? "md" : "none",
    contents: [
      {
        type: "text",
        text: `${bangkokTime(b.start)}–${bangkokTime(b.end)}${multiRoom ? ` · ${rooms.get(b.roomId) ?? ROOM_FALLBACK}` : ""}`,
        weight: "bold",
        size: "sm",
      },
      {
        type: "text",
        text: `${users.get(b.userId)?.name ?? "ไม่ทราบชื่อ"} · ${TYPE_TH[b.type] ?? b.type} ${STATUS_ICON[b.status]}`,
        size: "xs",
        color: b.status === "pending_approval" ? "#B45309" : "#555555",
        wrap: true,
      },
    ],
  }));
  if (bookings.length === 0) rows.push({ type: "text", text: "ไม่มีการจองในวันนี้", size: "sm", color: "#777777" });
  if (bookings.length > MAX_SCHEDULE_ROWS) {
    rows.push({ type: "text", text: `และอีก ${bookings.length - MAX_SCHEDULE_ROWS} รายการ ดูในเว็บ`, size: "xs", color: "#777777", margin: "md" });
  }

  const nav = (label: string, d: string): Row => ({
    type: "button",
    style: "secondary",
    height: "sm",
    flex: 1,
    action: { type: "postback", label, data: `a=today&d=${d}`, displayText: `ตาราง ${thaiDay(d)}` },
  });

  const footer: Row[] = [
    { type: "box", layout: "horizontal", spacing: "sm", contents: [nav("◀ วันก่อน", addDays(day, -1)), nav("วันถัดไป ▶", addDays(day, 1))] },
    {
      type: "button",
      style: "secondary",
      height: "sm",
      action: { type: "datetimepicker", label: "เลือกวัน", data: "a=today", mode: "date", initial: day },
    },
  ];
  if (pendingCount > 0) {
    footer.push({
      type: "button",
      style: "primary",
      height: "sm",
      action: { type: "postback", label: `รออนุมัติ (${pendingCount})`, data: "a=pending", displayText: "รออนุมัติ" },
    });
  }
  footer.push({
    type: "button",
    style: "link",
    height: "sm",
    action: {
      type: "uri",
      label: "เปิดในเว็บ",
      uri: openUrl(`/bookings?date=${day}${rooms.size === 1 ? `&roomId=${encodeURIComponent([...rooms.keys()][0])}` : ""}`),
    },
  });

  await replyLineMessage(replyToken, {
    type: "flex",
    altText: `ตาราง ${thaiDay(day)}: ${bookings.length} รายการ`,
    contents: {
      type: "bubble",
      size: "mega",
      header: {
        type: "box",
        layout: "vertical",
        contents: [
          { type: "text", text: `ตาราง ${thaiDay(day)}`, weight: "bold", size: "lg" },
          { type: "text", text: `${bookings.length} รายการ${pendingCount ? ` · รออนุมัติ ${pendingCount}` : ""}`, size: "xs", color: "#777777" },
        ],
      },
      body: { type: "box", layout: "vertical", contents: rows },
      footer: { type: "box", layout: "vertical", spacing: "sm", contents: footer },
    },
  });
}

// ---------------------------------------------------------------------------
// อุปกรณ์ที่ใช้อยู่ → ใช้งานเสร็จแทน (with a confirm step)
// ---------------------------------------------------------------------------

const MAX_ASSET_BUBBLES = 10;

export async function replyInUseAssets(lineUserId: string, replyToken: string) {
  if (!(await isApproverLineUser(lineUserId))) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }
  const db = getFirestore();
  const snap = await db.collection("assets").where("status", "==", "in_use").get();
  if (snap.empty) {
    await replyLineMessage(replyToken, "ตอนนี้ไม่มีอุปกรณ์ที่กำลังใช้งาน 👍");
    return;
  }

  const assets = snap.docs.map((d) => ({ id: d.id, ...(d.data() as { name: string; currentHolderId?: string; currentBookingId?: string }) }));
  const bookingIds = assets.map((a) => a.currentBookingId).filter((id): id is string => Boolean(id));
  const [users, bookingSnaps] = await Promise.all([
    getUsers(assets.map((a) => a.currentHolderId ?? "")),
    Promise.all(Array.from(new Set(bookingIds)).map((id) => db.collection("bookings").doc(id).get())),
  ]);
  const ends = new Map(bookingSnaps.map((s) => [s.id, s.data()?.end as string | undefined]));
  const now = Date.now();

  const items = assets
    .map((a) => {
      const end = a.currentBookingId ? ends.get(a.currentBookingId) : undefined;
      return { ...a, end, overdue: Boolean(end && now > Date.parse(end)) };
    })
    .sort((x, y) => Number(y.overdue) - Number(x.overdue) || (x.end ?? "~").localeCompare(y.end ?? "~"));

  const bubbles = items.slice(0, MAX_ASSET_BUBBLES).map((a) => ({
    type: "bubble",
    size: "kilo",
    body: {
      type: "box",
      layout: "vertical",
      spacing: "sm",
      contents: [
        { type: "text", text: a.name || "อุปกรณ์", weight: "bold", wrap: true },
        { type: "text", text: users.get(a.currentHolderId ?? "")?.name ?? "ไม่ทราบชื่อ", size: "sm", wrap: true },
        {
          type: "text",
          text: a.end ? `ใช้ได้ถึง ${bangkokTime(a.end)} น.${a.overdue ? " · เกินเวลา" : ""}` : "ไม่จำกัดเวลา",
          size: "xs",
          color: a.overdue ? "#B91C1C" : "#777777",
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
          style: a.overdue ? "primary" : "secondary",
          height: "sm",
          action: { type: "postback", label: "ใช้งานเสร็จแทน", data: `a=fin&asset=${a.id}`, displayText: `ใช้งานเสร็จแทน: ${a.name}` },
        },
      ],
    },
  }));

  const overdueCount = items.filter((i) => i.overdue).length;
  const messages: LineMessage = {
    type: "flex",
    altText: `อุปกรณ์ที่ใช้อยู่ ${items.length} ชิ้น${overdueCount ? ` (เกินเวลา ${overdueCount})` : ""}`,
    contents: { type: "carousel", contents: bubbles },
  };
  await replyLineMessage(replyToken, messages);
}

/** Step 1: ask the staff member to confirm finishing the asset. */
export async function confirmFinishAsset(lineUserId: string, replyToken: string, assetId: string | null) {
  if (!(await isApproverLineUser(lineUserId))) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }
  if (!assetId) return;
  const asset = (await getFirestore().collection("assets").doc(assetId).get()).data();
  if (!asset || asset.status !== "in_use") {
    await replyLineMessage(replyToken, "อุปกรณ์นี้ไม่ได้อยู่ในสถานะกำลังใช้งานแล้ว");
    return;
  }
  const holder = (await getUsers([asset.currentHolderId as string])).get(asset.currentHolderId as string);
  await replyLineMessage(replyToken, {
    type: "template",
    altText: "ยืนยันบันทึกใช้งานเสร็จ",
    template: {
      type: "confirm",
      text: `บันทึกว่า "${String(asset.name).slice(0, 60)}" ของ ${(holder?.name ?? "ผู้ใช้งาน").slice(0, 40)} ใช้งานเสร็จแล้ว?`,
      actions: [
        { type: "postback", label: "ยืนยัน", data: `a=finok&asset=${assetId}`, displayText: "ยืนยัน" },
        { type: "postback", label: "ยกเลิก", data: "a=noop", displayText: "ยกเลิก" },
      ],
    },
  });
}

/** Step 2: finish it, recorded like a normal check-in (onAssetTransactionCreated tells the user). */
export async function finishAssetForUser(lineUserId: string, replyToken: string, assetId: string | null) {
  const staffUid = await approverAppUserId(lineUserId);
  if (!staffUid) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }
  if (!assetId) return;
  const db = getFirestore();
  const assetRef = db.collection("assets").doc(assetId);
  const txRef = db.collection("assetTransactions").doc();

  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(assetRef);
    const asset = snap.data();
    if (!asset) return { kind: "missing" as const };
    if (asset.status !== "in_use") return { kind: "not_in_use" as const, name: asset.name as string };
    tx.update(assetRef, { status: "available", currentHolderId: null, currentBookingId: null });
    tx.set(txRef, {
      assetId,
      userId: staffUid,
      bookingId: (asset.currentBookingId as string | null) ?? null,
      action: "checkin",
      timestamp: new Date().toISOString(),
      holderId: (asset.currentHolderId as string | null) ?? null,
      isDamaged: false,
      conditionNote: "เจ้าหน้าที่บันทึกใช้งานเสร็จแทนผู้ใช้งาน (ผ่าน LINE)",
    });
    return { kind: "done" as const, name: asset.name as string };
  });

  if (result.kind === "missing") {
    await replyLineMessage(replyToken, "ไม่พบอุปกรณ์นี้ในระบบแล้ว");
  } else if (result.kind === "not_in_use") {
    await replyLineMessage(replyToken, `"${result.name}" ไม่ได้อยู่ในสถานะกำลังใช้งานแล้ว (อาจมีคนกดใช้งานเสร็จไปก่อน)`);
  } else {
    await replyLineMessage(replyToken, `✅ บันทึกแล้ว: "${result.name}" ใช้งานเสร็จ\nระบบแจ้งผู้ใช้งานทาง LINE ให้แล้ว (ถ้าเชื่อมบัญชีไว้)`);
  }
}

// ---------------------------------------------------------------------------
// ปฏิเสธพร้อมเหตุผล
// ---------------------------------------------------------------------------

const REJECT_REASONS: Record<string, { label: string; text: string }> = {
  busy: { label: "ห้องไม่ว่าง", text: "ห้องมีกิจกรรมหรือการใช้งานอื่นในช่วงเวลานี้" },
  closed: { label: "นอกเวลาเปิดห้อง", text: "อยู่นอกเวลาเปิดให้บริการของห้อง" },
  incomplete: { label: "ข้อมูลไม่ครบ", text: "ข้อมูลการขอใช้ไม่ครบถ้วน กรุณาระบุวัตถุประสงค์/รายละเอียดแล้วส่งคำขอใหม่" },
  none: { label: "ไม่ระบุเหตุผล", text: "" },
};

const CHAT_STATE = "lineChatState";
const CUSTOM_REASON_MINUTES = 10;
const MAX_REASON_LENGTH = 200;

/** Reject tapped on an approval card: ask for a reason first (nothing changes yet). */
export async function askRejectReason(lineUserId: string, replyToken: string, bookingId: string) {
  if (!(await isApproverLineUser(lineUserId))) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }
  const booking = (await getFirestore().collection("bookings").doc(bookingId).get()).data() as BookingDoc | undefined;
  if (!booking) {
    await replyLineMessage(replyToken, "ไม่พบคำขอนี้แล้ว (ผู้ขออาจยกเลิกไปแล้ว)");
    return;
  }
  if (booking.status !== "pending_approval") {
    await replyLineMessage(replyToken, "คำขอนี้ถูกจัดการไปแล้ว");
    return;
  }
  const roomName = (await getRoomNames([booking.roomId])).get(booking.roomId) ?? ROOM_FALLBACK;
  const pb = (label: string, data: string, displayText: string) => ({
    type: "action",
    action: { type: "postback", label, data, displayText },
  });
  await replyLineMessage(replyToken, {
    type: "text",
    text: `เลือกเหตุผลที่ปฏิเสธคำขอใช้${roomName}\n${bangkokTime(booking.start)}–${bangkokTime(booking.end)} น.\n(ผู้ขอจะเห็นเหตุผลนี้ทาง LINE)`,
    quickReply: {
      items: [
        ...Object.entries(REJECT_REASONS).map(([code, r]) => pb(r.label, `a=rj&b=${bookingId}&r=${code}`, `ปฏิเสธ: ${r.label}`)),
        pb("พิมพ์เหตุผลเอง", `a=rj&b=${bookingId}&r=custom`, "พิมพ์เหตุผลเอง"),
        pb("ยกเลิก (ไม่ปฏิเสธ)", "a=rjcancel", "ยกเลิก"),
      ],
    },
  });
}

/** A reason was picked from the quick reply. */
export async function handleRejectReasonPick(
  lineUserId: string,
  replyToken: string,
  bookingId: string | null,
  code: string | null,
) {
  if (!bookingId || !code) return;
  if (code === "custom") {
    if (!(await isApproverLineUser(lineUserId))) {
      await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
      return;
    }
    await getFirestore()
      .collection(CHAT_STATE)
      .doc(lineUserId)
      .set({
        kind: "rejectReason",
        bookingId,
        expiresAt: new Date(Date.now() + CUSTOM_REASON_MINUTES * 60_000).toISOString(),
      });
    await replyLineMessage(
      replyToken,
      `พิมพ์เหตุผลที่ปฏิเสธ แล้วส่งในแชทนี้ได้เลย (ภายใน ${CUSTOM_REASON_MINUTES} นาที)\nหรือพิมพ์ "ยกเลิก" ถ้าไม่ต้องการปฏิเสธ`,
    );
    return;
  }
  const reason = REJECT_REASONS[code];
  if (!reason) return;
  await rejectWithReason(lineUserId, replyToken, bookingId, reason.text);
}

/**
 * If this LINE user is in the middle of typing a custom reject reason, use
 * this text message for it and return true; otherwise return false so the
 * message is handled normally.
 */
export async function consumePendingChatInput(lineUserId: string, replyToken: string, text: string): Promise<boolean> {
  const ref = getFirestore().collection(CHAT_STATE).doc(lineUserId);
  const state = (await ref.get()).data() as { kind?: string; bookingId?: string; expiresAt?: string } | undefined;
  if (!state) return false;
  await ref.delete();
  if (state.kind !== "rejectReason" || !state.bookingId || !state.expiresAt || Date.now() > Date.parse(state.expiresAt)) {
    return false;
  }
  if (text === "ยกเลิก") {
    await replyLineMessage(replyToken, "ยกเลิกแล้ว คำขอยังรออนุมัติอยู่");
    return true;
  }
  await rejectWithReason(lineUserId, replyToken, state.bookingId, text.slice(0, MAX_REASON_LENGTH));
  return true;
}

async function rejectWithReason(lineUserId: string, replyToken: string, bookingId: string, reason: string) {
  const staffUid = await approverAppUserId(lineUserId);
  if (!staffUid) {
    await replyLineMessage(replyToken, NOT_APPROVER_TEXT);
    return;
  }
  const db = getFirestore();
  const ref = db.collection("bookings").doc(bookingId);
  const result = await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const booking = snap.data() as BookingDoc | undefined;
    if (!booking) return { kind: "missing" as const };
    if (booking.status !== "pending_approval") return { kind: "handled" as const };
    // onBookingStatusChange sends the requester the result, with the reason.
    tx.update(ref, {
      status: "rejected",
      rejectReason: reason ? reason : FieldValue.delete(),
    });
    return { kind: "done" as const, booking };
  });

  if (result.kind === "missing") {
    await replyLineMessage(replyToken, "ไม่พบคำขอนี้แล้ว (ผู้ขออาจยกเลิกไปแล้ว)");
  } else if (result.kind === "handled") {
    await replyLineMessage(replyToken, "คำขอนี้ถูกจัดการไปแล้ว");
  } else {
    const roomName = (await getRoomNames([result.booking.roomId])).get(result.booking.roomId) ?? ROOM_FALLBACK;
    await replyLineMessage(
      replyToken,
      `❌ ปฏิเสธคำขอใช้${roomName} ${bangkokTime(result.booking.start)}–${bangkokTime(result.booking.end)} น. แล้ว` +
        (reason ? `\nเหตุผล: ${reason}` : "") +
        "\nระบบแจ้งผู้ขอให้ทราบแล้ว",
    );
  }
}
