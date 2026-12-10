// Booking rules shared by the LINE chat flow. They mirror src/lib/bookings/api.ts
// in the web app (ACTIVE_STATUSES, rangesOverlap, initialStatusFor); change both
// together so a booking made in LINE behaves exactly like one made on the web.

export type BookingType = "class" | "training" | "open_lab";
export type BookingStatus = "pending_approval" | "approved" | "rejected" | "cancelled" | "completed" | "no_show";

/** Statuses that still hold a time slot. */
export const ACTIVE_STATUSES: BookingStatus[] = ["pending_approval", "approved"];

export function rangesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  return Date.parse(aStart) < Date.parse(bEnd) && Date.parse(aEnd) > Date.parse(bStart);
}

/** open_lab always waits for approval; class/training are pre-approved (staff/instructor only). */
export function initialStatusFor(type: BookingType): BookingStatus {
  return type === "open_lab" ? "pending_approval" : "approved";
}

export const BOOKING_TYPE_TH: Record<BookingType, string> = {
  class: "คาบเรียน",
  training: "อบรม/ใช้งานเป็นช่วง",
  open_lab: "ขอใช้ห้อง (Open Lab)",
};
