import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { Asset, AssetCategory, AssetStatus } from "@/lib/types";

const ASSETS_COLLECTION = "assets";

export const ASSET_CATEGORY_LABELS: Record<AssetCategory, string> = {
  lego: "ชุดเลโก้",
  robot_other: "หุ่นยนต์อื่นๆ",
  accessory: "อุปกรณ์เสริม",
  other: "อื่นๆ",
};

export const ASSET_STATUS_LABELS: Record<AssetStatus, string> = {
  available: "พร้อมใช้งาน",
  in_use: "ถูกเบิกใช้งานอยู่",
  under_repair: "ซ่อมบำรุง",
  lost: "สูญหาย",
};

/** Statuses that can be set directly from this admin screen for correction purposes. */
export const MANUAL_ASSET_STATUSES: AssetStatus[] = ["available", "under_repair", "lost"];

/** List all assets, sorted by name. */
export async function listAssets(): Promise<Asset[]> {
  const snap = await getDocs(query(collection(db, ASSETS_COLLECTION), orderBy("name")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Asset);
}

export interface AssetInput {
  name: string;
  category: AssetCategory;
}

/**
 * Create a new asset. The doc id is generated client-side first so `qrCode`
 * can default to it, matching how the asset-QR module looks assets up by id.
 */
export async function createAsset(input: AssetInput): Promise<string> {
  const ref = doc(collection(db, ASSETS_COLLECTION));
  const data: Omit<Asset, "id"> = {
    name: input.name,
    category: input.category,
    status: "available",
    qrCode: ref.id,
    currentHolderId: null,
    currentBookingId: null,
  };
  await setDoc(ref, data);
  return ref.id;
}

/** Update an asset's name/category (does not touch status/holder/booking). */
export async function updateAsset(assetId: string, input: AssetInput): Promise<void> {
  await updateDoc(doc(db, ASSETS_COLLECTION, assetId), {
    name: input.name,
    category: input.category,
  });
}

/**
 * Manually correct an asset's status (e.g. mark under_repair/lost, or reset
 * back to available). This is a direct field edit for staff corrections —
 * normal checkout/checkin should go through the /assets/scan flow instead,
 * which also manages currentHolderId/currentBookingId via a transaction.
 */
export async function setAssetStatus(assetId: string, status: AssetStatus): Promise<void> {
  const update: Record<string, unknown> = { status };
  if (status !== "in_use") {
    update.currentHolderId = null;
    update.currentBookingId = null;
  }
  await updateDoc(doc(db, ASSETS_COLLECTION, assetId), update);
}

/** Delete an asset. */
export async function deleteAsset(assetId: string): Promise<void> {
  await deleteDoc(doc(db, ASSETS_COLLECTION, assetId));
}
