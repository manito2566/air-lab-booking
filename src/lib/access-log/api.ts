import {
  addDoc,
  collection,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { AccessLog, AccessLogAction, Booking, Room } from "@/lib/types";

/**
 * Check-in may happen a little before the booking starts and check-out a
 * little after it ends and still count as matching. Keep in sync with
 * ACCESS_GRACE_MINUTES in functions/src/accessLog.ts, which re-checks every
 * log server-side.
 */
export const ACCESS_GRACE_MINUTES = 15;

/**
 * Finds an approved booking for this user/room whose [start, end) window
 * (widened by ACCESS_GRACE_MINUTES) contains `at`. Queried directly against the shared `bookings` collection
 * (no dependency on another module) using the `Booking` type from
 * `src/lib/types.ts`.
 */
async function findMatchingBooking(
  userId: string,
  roomId: string,
  at: Date,
): Promise<Booking | null> {
  const bookingsRef = collection(db, "bookings");
  const q = query(
    bookingsRef,
    where("userId", "==", userId),
    where("roomId", "==", roomId),
    where("status", "==", "approved"),
  );
  const snap = await getDocs(q);

  const now = at.getTime();
  const grace = ACCESS_GRACE_MINUTES * 60 * 1000;
  for (const docSnap of snap.docs) {
    const data = docSnap.data() as Omit<Booking, "id">;
    if (Date.parse(data.start) - grace <= now && now < Date.parse(data.end) + grace) {
      return { id: docSnap.id, ...data };
    }
  }
  return null;
}

export interface LogEntryResult {
  matchedBooking: boolean;
  bookingId: string | null;
  logId: string;
}

/**
 * Records a check-in ("in") or check-out ("out") for `userId` at `roomId`.
 * Looks for an approved booking covering the current time; if found, the
 * log is linked to it via `bookingId` and `matchedBooking` is true.
 */
export async function logEntry(
  userId: string,
  roomId: string,
  action: AccessLogAction,
): Promise<LogEntryResult> {
  const now = new Date();
  const booking = await findMatchingBooking(userId, roomId, now);

  const logData: Omit<AccessLog, "id"> = {
    userId,
    roomId,
    bookingId: booking?.id ?? null,
    action,
    timestamp: now.toISOString(),
    matchedBooking: booking !== null,
  };

  const docRef = await addDoc(collection(db, "accessLogs"), logData);

  return {
    matchedBooking: logData.matchedBooking,
    bookingId: logData.bookingId ?? null,
    logId: docRef.id,
  };
}

/** List of rooms, for the room picker. Queried directly (no rooms module yet). */
export function subscribeRooms(
  onChange: (rooms: Room[]) => void,
): Unsubscribe {
  const roomsRef = collection(db, "rooms");
  return onSnapshot(roomsRef, (snap) => {
    const rooms = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<Room, "id">),
    }));
    onChange(rooms);
  });
}

function startOfTodayIso(): string {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

/**
 * Live view of today's access logs for a room, newest first. Intended for
 * staff/instructor screens that need to see who is currently in the room
 * (entries with action "in" and no later matching "out").
 */
export function subscribeTodayAccessLogsForRoom(
  roomId: string,
  onChange: (logs: AccessLog[]) => void,
): Unsubscribe {
  const logsRef = collection(db, "accessLogs");
  const q = query(
    logsRef,
    where("roomId", "==", roomId),
    where("timestamp", ">=", startOfTodayIso()),
    orderBy("timestamp", "desc"),
  );
  return onSnapshot(q, (snap) => {
    const logs = snap.docs.map((d) => ({
      id: d.id,
      ...(d.data() as Omit<AccessLog, "id">),
    }));
    onChange(logs);
  });
}

/**
 * Derives who is currently "in" a room from a list of today's logs for that
 * room: for each user, the most recent log action determines their current
 * state. Returns only users whose latest action is "in".
 */
export function currentlyIn(logs: AccessLog[]): AccessLog[] {
  const latestByUser = new Map<string, AccessLog>();
  // logs is assumed sorted newest-first; keep the first (latest) per user.
  for (const log of logs) {
    if (!latestByUser.has(log.userId)) {
      latestByUser.set(log.userId, log);
    }
  }
  return Array.from(latestByUser.values()).filter((l) => l.action === "in");
}

/**
 * Live view of `userId`'s own access logs since local midnight, newest
 * first. Needs the composite index (userId, timestamp) from
 * firestore.indexes.json.
 */
export function subscribeMyTodayAccessLogs(
  userId: string,
  onChange: (logs: AccessLog[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, "accessLogs"),
    where("userId", "==", userId),
    where("timestamp", ">=", startOfTodayIso()),
  );
  return onSnapshot(
    q,
    (snap) => {
      const logs = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AccessLog, "id">) }))
        .sort((a, b) => b.timestamp.localeCompare(a.timestamp));
      onChange(logs);
    },
    (err) => onError?.(err),
  );
}
