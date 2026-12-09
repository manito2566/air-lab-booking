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

/**
 * Finds a booking belonging to `userId` that is approved and currently
 * active (now is within start/end). Queries the shared `bookings`
 * collection directly — this module does not depend on the bookings
 * module being built in parallel.
 */
export async function findActiveBookingForUser(userId: string): Promise<Booking | null> {
  const nowIso = new Date().toISOString();
  const q = query(
    collection(db, BOOKINGS_COLLECTION),
    where("userId", "==", userId),
    where("status", "==", "approved")
  );
  const snap = await getDocs(q);
  const active = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Booking)
    .filter((b) => b.start <= nowIso && nowIso <= b.end);
  return active[0] ?? null;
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
  bookingId: string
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
        "อุปกรณ์นี้ไม่พร้อมให้เบิก (อาจมีผู้เบิกไปแล้วหรืออยู่ระหว่างซ่อม)"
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
      throw new AssetActionError("อุปกรณ์นี้ไม่ได้อยู่ในสถานะเบิกใช้งานอยู่");
    }
    const bookingId = asset.currentBookingId;
    if (!bookingId) {
      throw new AssetActionError("ไม่พบข้อมูลการจองที่ผูกกับอุปกรณ์นี้");
    }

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
      ...(conditionNote ? { conditionNote } : {}),
    };
    tx.set(txRef, transaction);
  });
}
