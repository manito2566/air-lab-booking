export type UserRole = "student" | "instructor" | "staff";

export interface AppUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  lineUserId?: string;
}

export type RoomOpenHours = Record<
  "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun",
  { open: string; close: string } | null
>;

export interface Room {
  id: string;
  name: string;
  description?: string;
  openHours: RoomOpenHours;
}

export type BookingType = "class" | "training" | "open_lab";
export type BookingStatus =
  | "pending_approval"
  | "approved"
  | "rejected"
  | "cancelled"
  | "completed"
  | "no_show";

export interface Booking {
  id: string;
  roomId: string;
  userId: string;
  type: BookingType;
  start: string; // ISO timestamp
  end: string; // ISO timestamp
  status: BookingStatus;
  note?: string;
  createdAt: string;
  /** Shown to the requester (LINE + web) when status is "rejected". */
  rejectReason?: string;
}

export type AssetCategory = "lego" | "robot_other" | "accessory" | "other";
export type AssetStatus = "available" | "in_use" | "under_repair" | "lost";

export interface Asset {
  id: string;
  qrCode: string;
  name: string;
  category: AssetCategory;
  status: AssetStatus;
  currentHolderId?: string | null;
  currentBookingId?: string | null;
}

export type AssetTransactionAction = "checkout" | "checkin";

export interface AssetTransaction {
  id: string;
  assetId: string;
  userId: string;
  /** null when staff/instructor borrowed without a booking. */
  bookingId: string | null;
  action: AssetTransactionAction;
  timestamp: string;
  conditionNote?: string;
  /** checkin only: who was using it (differs from userId when staff finished on their behalf). */
  holderId?: string | null;
  /** checkin only: sent to repair. */
  isDamaged?: boolean;
}

export type AccessLogAction = "in" | "out";

export interface AccessLog {
  id: string;
  userId: string;
  roomId: string;
  bookingId?: string | null;
  action: AccessLogAction;
  timestamp: string;
  matchedBooking: boolean;
}
