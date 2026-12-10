import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  runTransaction,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { FirebaseError } from "firebase/app";
import { db } from "@/lib/firebase/client";
import type { Asset, AssetTransaction, Booking } from "@/lib/types";

const ASSETS_COLLECTION = "assets";
const TRANSACTIONS_COLLECTION = "assetTransactions";
const BOOKINGS_COLLECTION = "bookings";
const USERS_COLLECTION = "users";

function toAsset(id: string, data: Record<string, unknown>): Asset {
  return {
    id,
    qrCode: (data.qrCode as string) ?? id,
    name: (data.name as string) ?? "",
    category: (data.category as Asset["category"]) ?? "other",
    status: (data.status as Asset["status"]) ?? "available",
    currentHolderId: (data.currentHolderId as string | null | undefined) ?? null,
    currentBookingId: (data.currentBookingId as string | null | undefined) ?? null,
  };
}

/** Subscribes to the live list of assets, sorted by name. */
export function subscribeToAssets(
  onChange: (assets: Asset[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  return onSnapshot(
    collection(db, ASSETS_COLLECTION),
    (snap) => {
      const assets = snap.docs
        .map((d) => toAsset(d.id, d.data()))
        .sort((a, b) => a.name.localeCompare(b.name, "th"));
      onChange(assets);
    },
    (err) => onError?.(err)
  );
}

/** Fetches a single asset by its Firestore document id. */
export async function getAssetById(assetId: string): Promise<Asset | null> {
  const snap = await getDoc(doc(db, ASSETS_COLLECTION, assetId));
  if (!snap.exists()) return null;
  return toAsset(snap.id, snap.data());
}

/**
 * Fetches an asset by the value encoded in its QR code. Per spec, the QR
 * code encodes the asset's own Firestore doc id, so this is just an alias
 * for getAssetById — kept separate in case QR payloads change shape later
 * (e.g. a URL wrapping the id), falling back to a `qrCode` field lookup.
 */
export async function getAssetByQrCode(qrValue: string): Promise<Asset | null> {
  const trimmed = qrValue.trim();
  if (!trimmed) return null;
  // A "/" can't be in a document ID (doc() would throw), e.g. when someone
  // scans an unrelated URL QR code — skip straight to the qrCode lookup.
  if (!trimmed.includes("/")) {
    const byId = await getAssetById(trimmed);
    if (byId) return byId;
  }

  const q = query(collection(db, ASSETS_COLLECTION), where("qrCode", "==", trimmed));
  const snap = await getDocs(q);
  if (snap.empty) return null;
  const docSnap = snap.docs[0];
  return toAsset(docSnap.id, docSnap.data());
}

/** Borrowing may start this long before a booking begins. */
const BORROW_EARLY_MINUTES = 15;

function isActiveBooking(b: Pick<Booking, "start" | "end">, now: number): boolean {
  return Date.parse(b.start) - BORROW_EARLY_MINUTES * 60 * 1000 <= now && now <= Date.parse(b.end);
}

/** Why a user may borrow right now, and which booking the loan is tied to. */
export interface BorrowContext {
  /** The loan is due when this booking ends; null = staff loan with no due time. */
  bookingId: string | null;
  dueAt: string | null;
  reason: "own_booking" | "room_booking" | "staff";
}

/**
 * Decides whether `userId` may borrow equipment now:
 *  1. they own an approved booking that is running now, or
 *  2. they scanned into a room (today, not yet out) that has an approved
 *     booking running now — e.g. a student in an instructor's class, where
 *     the booking is in the instructor's name, or
 *  3. they are staff/instructor (no booking needed, no due time).
 * Returns null if none applies.
 */
export async function findBorrowContext(userId: string, isStaff: boolean): Promise<BorrowContext | null> {
  const now = Date.now();

  const ownSnap = await getDocs(
    query(collection(db, BOOKINGS_COLLECTION), where("userId", "==", userId), where("status", "==", "approved"))
  );
  const own = ownSnap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Booking)
    .find((b) => isActiveBooking(b, now));
  if (own) return { bookingId: own.id, dueAt: own.end, reason: "own_booking" };

  // Rooms the user is currently checked into (latest scan today is "in").
  // Uses the (userId, timestamp) index from firestore.indexes.json.
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const logsSnap = await getDocs(
    query(
      collection(db, "accessLogs"),
      where("userId", "==", userId),
      where("timestamp", ">=", midnight.toISOString())
    )
  );
  const latestByRoom = new Map<string, { action: string; timestamp: string }>();
  for (const d of logsSnap.docs) {
    const log = d.data() as { roomId: string; action: string; timestamp: string };
    const prev = latestByRoom.get(log.roomId);
    if (!prev || log.timestamp > prev.timestamp) latestByRoom.set(log.roomId, log);
  }
  const roomsIn = Array.from(latestByRoom.entries())
    .filter(([, log]) => log.action === "in")
    .map(([roomId]) => roomId);
  for (const roomId of roomsIn) {
    const roomSnap = await getDocs(
      query(collection(db, BOOKINGS_COLLECTION), where("roomId", "==", roomId), where("status", "==", "approved"))
    );
    const running = roomSnap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Booking)
      .find((b) => isActiveBooking(b, now));
    if (running) return { bookingId: running.id, dueAt: running.end, reason: "room_booking" };
  }

  if (isStaff) return { bookingId: null, dueAt: null, reason: "staff" };
  return null;
}

/** End time of each booking, keyed by id (missing bookings are left out). */
export async function getBookingEnds(bookingIds: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(bookingIds.filter(Boolean)));
  const entries = await Promise.all(
    unique.map(async (id) => {
      try {
        const snap = await getDoc(doc(db, BOOKINGS_COLLECTION, id));
        const end = snap.data()?.end;
        return typeof end === "string" ? ([id, end] as const) : null;
      } catch {
        return null;
      }
    })
  );
  return Object.fromEntries(entries.filter((e): e is readonly [string, string] => e !== null));
}

/** Thai message for errors from the borrow/return actions. */
export function assetActionErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof AssetActionError) return err.message;
  if (err instanceof FirebaseError && err.code === "permission-denied") {
    return "ไม่มีสิทธิ์ทำรายการนี้ (กดใช้งานเสร็จได้เฉพาะผู้ใช้งาน หรือเจ้าหน้าที่/อาจารย์)";
  }
  if (err instanceof FirebaseError && err.code === "unavailable") {
    return "เชื่อมต่ออินเทอร์เน็ตไม่ได้ ลองใหม่อีกครั้ง";
  }
  return fallback;
}

/** Best-effort lookup of a few users' display names, keyed by uid. */
export async function getUserNames(userIds: string[]): Promise<Record<string, string>> {
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  const entries = await Promise.all(
    unique.map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, USERS_COLLECTION, uid));
        const data = snap.data();
        const name = snap.exists() && data ? ((data.name as string) ?? uid) : uid;
        return [uid, name] as const;
      } catch {
        return [uid, uid] as const;
      }
    })
  );
  return Object.fromEntries(entries);
}

export class AssetActionError extends Error {}

/**
 * Checks an asset out to `userId` against `bookingId`, inside a Firestore
 * transaction so a race between two people scanning the same asset at the
 * same time results in exactly one winner.
 */
export async function checkoutAsset(
  assetId: string,
  userId: string,
  bookingId: string | null
): Promise<void> {
  const assetRef = doc(db, ASSETS_COLLECTION, assetId);
  const txRef = doc(collection(db, TRANSACTIONS_COLLECTION));

  await runTransaction(db, async (tx) => {
    const assetSnap = await tx.get(assetRef);
    if (!assetSnap.exists()) {
      throw new AssetActionError("ไม่พบอุปกรณ์นี้ในระบบ");
    }
    const asset = toAsset(assetSnap.id, assetSnap.data());
    if (asset.status !== "available") {
      throw new AssetActionError(
        "อุปกรณ์นี้ไม่ว่าง (อาจมีผู้ใช้งานอยู่หรืออยู่ระหว่างซ่อม)"
      );
    }

    const timestamp = new Date().toISOString();
    tx.update(assetRef, {
      status: "in_use",
      currentHolderId: userId,
      currentBookingId: bookingId,
    });
    const transaction: Omit<AssetTransaction, "id"> = {
      assetId,
      userId,
      bookingId,
      action: "checkout",
      timestamp,
    };
    tx.set(txRef, transaction);
  });
}

/**
 * Checks an asset back in. `userId` is whoever is performing the check-in
 * (normally the current holder, but staff may do it on someone's behalf),
 * recorded on the audit transaction. If `isDamaged` is true, the asset is
 * routed to "under_repair" instead of back to "available".
 */
export async function checkinAsset(
  assetId: string,
  userId: string,
  options: { conditionNote?: string; isDamaged?: boolean } = {}
): Promise<void> {
  const { conditionNote, isDamaged } = options;
  const assetRef = doc(db, ASSETS_COLLECTION, assetId);
  const txRef = doc(collection(db, TRANSACTIONS_COLLECTION));

  await runTransaction(db, async (tx) => {
    const assetSnap = await tx.get(assetRef);
    if (!assetSnap.exists()) {
      throw new AssetActionError("ไม่พบอุปกรณ์นี้ในระบบ");
    }
    const asset = toAsset(assetSnap.id, assetSnap.data());
    if (asset.status !== "in_use") {
      throw new AssetActionError("อุปกรณ์นี้ไม่ได้อยู่ในสถานะกำลังใช้งาน");
    }
    const bookingId = asset.currentBookingId ?? null;

    const timestamp = new Date().toISOString();
    tx.update(assetRef, {
      status: isDamaged ? "under_repair" : "available",
      currentHolderId: null,
      currentBookingId: null,
    });
    const transaction: Omit<AssetTransaction, "id"> = {
      assetId,
      userId,
      bookingId,
      action: "checkin",
      timestamp,
      holderId: asset.currentHolderId,
      isDamaged: Boolean(isDamaged),
      ...(conditionNote ? { conditionNote } : {}),
    };
    tx.set(txRef, transaction);
  });
}

/** Equipment `userId` is currently marked as using. */
export async function listMyInUseAssets(userId: string): Promise<Asset[]> {
  const snap = await getDocs(query(collection(db, ASSETS_COLLECTION), where("currentHolderId", "==", userId)));
  return snap.docs.map((d) => toAsset(d.id, d.data())).filter((a) => a.status === "in_use");
}

/**
 * Marks every given asset as finished by `userId` (one transaction each, so
 * one failure doesn't block the rest). Returns the names that failed.
 */
export async function finishAssets(assets: Asset[], userId: string): Promise<string[]> {
  const failed: string[] = [];
  for (const asset of assets) {
    try {
      await checkinAsset(asset.id, userId);
    } catch {
      failed.push(asset.name);
    }
  }
  return failed;
}
