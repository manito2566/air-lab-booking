import { collection, getDocs, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { AssetTransaction, Booking } from "@/lib/types";

const REPORT_WINDOW_DAYS = 30;

function windowStartIso(days: number): string {
  const start = new Date();
  start.setDate(start.getDate() - days);
  return start.toISOString();
}

export interface AssetUsageRow {
  assetId: string;
  assetName: string;
  checkoutCount: number;
}

/**
 * Most-used assets over the last 30 days: counts `assetTransactions` with
 * action == "checkout", grouped by assetId, joined against asset names.
 */
export async function getMostUsedAssets(days = REPORT_WINDOW_DAYS): Promise<AssetUsageRow[]> {
  const sinceIso = windowStartIso(days);
  const txSnap = await getDocs(
    query(collection(db, "assetTransactions"), where("action", "==", "checkout"))
  );
  const counts = new Map<string, number>();
  txSnap.docs.forEach((d) => {
    const tx = d.data() as AssetTransaction;
    if (tx.timestamp < sinceIso) return;
    counts.set(tx.assetId, (counts.get(tx.assetId) ?? 0) + 1);
  });

  const assetSnap = await getDocs(collection(db, "assets"));
  const names = new Map<string, string>();
  assetSnap.docs.forEach((d) => names.set(d.id, (d.data().name as string) ?? d.id));

  return Array.from(counts.entries())
    .map(([assetId, checkoutCount]) => ({
      assetId,
      assetName: names.get(assetId) ?? assetId,
      checkoutCount,
    }))
    .sort((a, b) => b.checkoutCount - a.checkoutCount);
}

export interface RoomUtilizationRow {
  roomId: string;
  roomName: string;
  approvedBookingCount: number;
}

/** Room utilization over the last 30 days: counts approved bookings per room. */
export async function getRoomUtilization(days = REPORT_WINDOW_DAYS): Promise<RoomUtilizationRow[]> {
  const sinceIso = windowStartIso(days);
  const bookingSnap = await getDocs(
    query(collection(db, "bookings"), where("status", "==", "approved"))
  );
  const counts = new Map<string, number>();
  bookingSnap.docs.forEach((d) => {
    const booking = d.data() as Booking;
    if (booking.start < sinceIso) return;
    counts.set(booking.roomId, (counts.get(booking.roomId) ?? 0) + 1);
  });

  const roomSnap = await getDocs(collection(db, "rooms"));
  const names = new Map<string, string>();
  roomSnap.docs.forEach((d) => names.set(d.id, (d.data().name as string) ?? d.id));

  return Array.from(counts.entries())
    .map(([roomId, approvedBookingCount]) => ({
      roomId,
      roomName: names.get(roomId) ?? roomId,
      approvedBookingCount,
    }))
    .sort((a, b) => b.approvedBookingCount - a.approvedBookingCount);
}

export interface NoShowStats {
  /** null means there is not enough data to compute a meaningful rate yet. */
  rate: number | null;
  noShowCount: number;
  completedCount: number;
}

/**
 * Booking no-show rate: no_show / (completed + no_show), over all bookings
 * (not just the last 30 days, since no_show bookings may be rare). The
 * booking module currently has no UI that sets a booking to "no_show", so
 * when there is no completed/no_show data yet this reports `rate: null`
 * rather than inventing a number.
 */
export async function getNoShowStats(): Promise<NoShowStats> {
  const [completedSnap, noShowSnap] = await Promise.all([
    getDocs(query(collection(db, "bookings"), where("status", "==", "completed"))),
    getDocs(query(collection(db, "bookings"), where("status", "==", "no_show"))),
  ]);
  const completedCount = completedSnap.size;
  const noShowCount = noShowSnap.size;
  const total = completedCount + noShowCount;
  return {
    rate: total > 0 ? noShowCount / total : null,
    noShowCount,
    completedCount,
  };
}
