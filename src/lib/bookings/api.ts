import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  updateDoc,
  where,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { AppUser, Booking, BookingStatus, BookingType, UserRole } from "@/lib/types";

/** Statuses that still "hold" a time slot and must be checked for overlaps. */
const ACTIVE_STATUSES: BookingStatus[] = ["pending_approval", "approved"];

export const BOOKING_TYPE_LABELS: Record<BookingType, string> = {
  class: "คาบเรียน (อนุมัติอัตโนมัติ)",
  training: "อบรม/ใช้งานเป็นช่วง (อนุมัติอัตโนมัติ)",
  open_lab: "ขอใช้ห้องปฏิบัติการ (รออนุมัติ)",
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  pending_approval: "รออนุมัติ",
  approved: "อนุมัติแล้ว",
  rejected: "ถูกปฏิเสธ",
  cancelled: "ยกเลิกแล้ว",
  completed: "เสร็จสิ้น",
  no_show: "ไม่มาใช้งาน",
};

/** Booking types a student is allowed to create. */
export const STUDENT_BOOKING_TYPES: BookingType[] = ["open_lab"];
/** Booking types an instructor/staff user is allowed to create directly. */
export const STAFF_BOOKING_TYPES: BookingType[] = ["class", "training", "open_lab"];

function isStaffOrInstructor(role: UserRole): boolean {
  return role === "staff" || role === "instructor";
}

/** Initial status for a newly created booking, based on its type and the creator's role. */
export function initialStatusFor(type: BookingType, role: UserRole): BookingStatus {
  if (type === "open_lab") return "pending_approval";
  // "class" / "training" are pre-approved, but only instructor/staff may create them.
  if (!isStaffOrInstructor(role)) {
    throw new Error("เฉพาะอาจารย์/เจ้าหน้าที่เท่านั้นที่สร้างการจองประเภทนี้ได้");
  }
  return "approved";
}

function rangesOverlap(aStart: string | Date, aEnd: string | Date, bStart: string | Date, bEnd: string | Date): boolean {
  const aS = new Date(aStart).getTime();
  const aE = new Date(aEnd).getTime();
  const bS = new Date(bStart).getTime();
  const bE = new Date(bEnd).getTime();
  return aS < bE && aE > bS;
}

type BookingData = Omit<Booking, "id">;

/**
 * Firestore's client-side transactions can only re-read documents by
 * reference, not by query. So we first query for candidate overlapping
 * bookings (outside the transaction), then re-read each candidate by
 * reference *inside* the transaction to guard against a concurrent change,
 * before writing the new booking. This closes the common race window; it
 * does not guarantee serializability against two brand-new concurrent
 * creates for the exact same slot (a known limitation of this approach).
 */
async function findOverlapCandidates(
  roomId: string,
  start: Date,
  end: Date,
  excludeId?: string,
): Promise<Array<BookingData & { id: string }>> {
  const snap = await getDocs(query(collection(db, "bookings"), where("roomId", "==", roomId)));
  return snap.docs
    .filter((d) => d.id !== excludeId)
    .map((d) => ({ id: d.id, ...(d.data() as BookingData) }))
    .filter((b) => ACTIVE_STATUSES.includes(b.status) && rangesOverlap(b.start, b.end, start, end));
}

export interface CreateBookingInput {
  roomId: string;
  userId: string;
  userRole: UserRole;
  type: BookingType;
  start: Date;
  end: Date;
  note?: string;
}

/**
 * Creates a booking, rejecting it if any active (pending/approved) booking
 * for the same room overlaps the requested time range.
 */
export async function createBooking(input: CreateBookingInput): Promise<string> {
  const { roomId, userId, userRole, type, start, end, note } = input;

  if (end.getTime() <= start.getTime()) {
    throw new Error("เวลาสิ้นสุดต้องอยู่หลังเวลาเริ่ม");
  }

  const status = initialStatusFor(type, userRole);
  const candidates = await findOverlapCandidates(roomId, start, end);
  if (candidates.length > 0) {
    throw new Error("ช่วงเวลานี้มีการจองห้องนี้อยู่แล้ว กรุณาเลือกเวลาอื่น");
  }

  return runTransaction(db, async (tx) => {
    for (const candidate of candidates) {
      const freshSnap = await tx.get(doc(db, "bookings", candidate.id));
      if (!freshSnap.exists()) continue;
      const fresh = freshSnap.data() as BookingData;
      if (ACTIVE_STATUSES.includes(fresh.status) && rangesOverlap(fresh.start, fresh.end, start, end)) {
        throw new Error("ช่วงเวลานี้มีการจองห้องนี้อยู่แล้ว กรุณาเลือกเวลาอื่น");
      }
    }

    const newRef = doc(collection(db, "bookings"));
    const booking: BookingData = {
      roomId,
      userId,
      type,
      start: start.toISOString(),
      end: end.toISOString(),
      status,
      createdAt: new Date().toISOString(),
      ...(note ? { note } : {}),
    };
    tx.set(newRef, booking);
    return newRef.id;
  });
}

/** List bookings for a room that overlap the given calendar day. */
export async function listBookingsForRoomAndDate(roomId: string, date: Date): Promise<Booking[]> {
  const dayStart = new Date(date);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(date);
  dayEnd.setHours(23, 59, 59, 999);

  const snap = await getDocs(query(collection(db, "bookings"), where("roomId", "==", roomId)));
  return snap.docs
    .map((d) => ({ id: d.id, ...(d.data() as BookingData) }) as Booking)
    .filter((b) => rangesOverlap(b.start, b.end, dayStart, dayEnd))
    .sort((a, b) => a.start.localeCompare(b.start));
}

/** Approve or reject a pending booking, or otherwise change its status. Staff/instructor only (enforced by Firestore rules). */
export async function updateBookingStatus(
  bookingId: string,
  status: BookingStatus,
  rejectReason?: string,
): Promise<void> {
  const reason = rejectReason?.trim().slice(0, 200);
  await updateDoc(doc(db, "bookings", bookingId), status === "rejected" && reason ? { status, rejectReason: reason } : { status });
}

/**
 * Cancels a booking by deleting it. Both the owner and staff/instructor are
 * allowed to delete a booking (see firestore.rules); deleting rather than
 * flipping `status` avoids colliding with the rule that only staff/instructor
 * may change a booking's status.
 */
export async function cancelBooking(bookingId: string): Promise<void> {
  await deleteDoc(doc(db, "bookings", bookingId));
}

/** Fetch user profiles for a set of uids, e.g. to show requester names next to a booking. */
export async function getUsersByIds(ids: string[]): Promise<Record<string, AppUser>> {
  const uniqueIds = Array.from(new Set(ids.filter(Boolean)));
  const snaps = await Promise.all(uniqueIds.map((id) => getDoc(doc(db, "users", id))));
  const result: Record<string, AppUser> = {};
  snaps.forEach((snap) => {
    if (snap.exists()) result[snap.id] = snap.data() as AppUser;
  });
  return result;
}
