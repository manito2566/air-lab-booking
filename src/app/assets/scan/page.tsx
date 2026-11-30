"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/contexts/AuthContext";
import {
  AssetActionError,
  checkinAsset,
  checkoutAsset,
  findActiveBookingForUser,
  getAssetByQrCode,
} from "@/lib/assets/api";
import type { Asset, AssetStatus } from "@/lib/types";

const SCANNER_ELEMENT_ID = "qr-scanner-region";

const STATUS_LABEL: Record<AssetStatus, string> = {
  available: "พร้อมให้เบิก",
  in_use: "กำลังถูกเบิกใช้",
  under_repair: "ซ่อมบำรุง",
  lost: "สูญหาย",
};

function ScanPageContent() {
  const { appUser, firebaseUser } = useAuth();
  const [scannerActive, setScannerActive] = useState(true);
  const [scanError, setScanError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [conditionNote, setConditionNote] = useState("");
  const [isDamaged, setIsDamaged] = useState(false);

  // html5-qrcode instance, kept in a ref so it survives re-renders without
  // triggering them, and so we can clean it up on unmount.
  const scannerRef = useRef<import("html5-qrcode").Html5QrcodeScanner | null>(null);

  async function stopScanner() {
    setScannerActive(false);
    try {
      await scannerRef.current?.clear();
    } catch {
      // ignore
    }
    scannerRef.current = null;
  }

  async function handleScanned(decodedText: string) {
    setScanError(null);
    setActionError(null);
    setActionSuccess(null);
    setLookupLoading(true);
    await stopScanner();
    try {
      const found = await getAssetByQrCode(decodedText);
      if (!found) {
        setScanError("ไม่พบอุปกรณ์ที่ตรงกับ QR นี้ในระบบ");
        setAsset(null);
      } else {
        setAsset(found);
      }
    } catch (err) {
      setScanError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการค้นหาอุปกรณ์");
    } finally {
      setLookupLoading(false);
    }
  }

  useEffect(() => {
    if (!scannerActive) return;
    let cancelled = false;

    import("html5-qrcode").then(({ Html5QrcodeScanner }) => {
      if (cancelled) return;
      const scanner = new Html5QrcodeScanner(
        SCANNER_ELEMENT_ID,
        { fps: 10, qrbox: 250 },
        false
      );
      scannerRef.current = scanner;
      scanner.render(
        (decodedText) => {
          void handleScanned(decodedText);
        },
        () => {
          // Fired continuously while no QR code is visible — not an error
          // worth surfacing to the user.
        }
      );
    });

    return () => {
      cancelled = true;
      scannerRef.current?.clear().catch(() => undefined);
      scannerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scannerActive]);

  function reset() {
    setAsset(null);
    setScanError(null);
    setActionError(null);
    setActionSuccess(null);
    setConditionNote("");
    setIsDamaged(false);
    setScannerActive(true);
  }

  async function handleCheckout() {
    if (!asset || !firebaseUser) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const booking = await findActiveBookingForUser(firebaseUser.uid);
      if (!booking) {
        setActionError(
          "ไม่พบการจองห้องที่อนุมัติแล้วและกำลังดำเนินการอยู่ในขณะนี้ กรุณาจองห้องและรอการอนุมัติก่อนเบิกอุปกรณ์"
        );
        return;
      }
      await checkoutAsset(asset.id, firebaseUser.uid, booking.id);
      setActionSuccess(`เบิก "${asset.name}" สำเร็จ ผูกกับการจอง #${booking.id}`);
      setAsset({ ...asset, status: "in_use", currentHolderId: firebaseUser.uid, currentBookingId: booking.id });
    } catch (err) {
      setActionError(
        err instanceof AssetActionError || err instanceof Error
          ? err.message
          : "เกิดข้อผิดพลาดในการเบิกอุปกรณ์"
      );
    } finally {
      setActionLoading(false);
    }
  }

  async function handleCheckin() {
    if (!asset || !firebaseUser) return;
    setActionLoading(true);
    setActionError(null);
    try {
      await checkinAsset(asset.id, firebaseUser.uid, {
        conditionNote: conditionNote.trim() || undefined,
        isDamaged,
      });
      setActionSuccess(
        isDamaged
          ? `คืน "${asset.name}" สำเร็จ และส่งเข้าสถานะซ่อมบำรุง`
          : `คืน "${asset.name}" สำเร็จ`
      );
      setAsset({
        ...asset,
        status: isDamaged ? "under_repair" : "available",
        currentHolderId: null,
        currentBookingId: null,
      });
    } catch (err) {
      setActionError(
        err instanceof AssetActionError || err instanceof Error
          ? err.message
          : "เกิดข้อผิดพลาดในการคืนอุปกรณ์"
      );
    } finally {
      setActionLoading(false);
    }
  }

  const isMyHold = asset?.currentHolderId === firebaseUser?.uid;

  return (
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">สแกน QR อุปกรณ์</h1>
        <Link href="/assets" className="text-sm text-gray-500 underline">
          กลับ
        </Link>
      </header>

      {scannerActive && (
        <div className="rounded-md border p-3">
          <div id={SCANNER_ELEMENT_ID} />
        </div>
      )}

      {lookupLoading && <p className="text-sm text-gray-500">กำลังค้นหาอุปกรณ์...</p>}

      {scanError && (
        <div className="flex flex-col gap-2 rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <span>{scanError}</span>
          <button type="button" onClick={reset} className="self-start underline">
            สแกนใหม่
          </button>
        </div>
      )}

      {asset && (
        <div className="flex flex-col gap-4 rounded-md border p-4">
          <div>
            <p className="text-sm font-medium">{asset.name}</p>
            <p className="text-xs text-gray-500">
              สถานะปัจจุบัน: {STATUS_LABEL[asset.status]}
            </p>
          </div>

          {actionSuccess && (
            <p className="rounded-md border border-green-200 bg-green-50 p-3 text-sm text-green-700">
              {actionSuccess}
            </p>
          )}
          {actionError && (
            <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {actionError}
            </p>
          )}

          {!actionSuccess && asset.status === "available" && (
            <button
              type="button"
              onClick={handleCheckout}
              disabled={actionLoading}
              className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {actionLoading ? "กำลังเบิก..." : "เบิกอุปกรณ์นี้"}
            </button>
          )}

          {!actionSuccess && asset.status === "in_use" && (
            <div className="flex flex-col gap-3">
              {!isMyHold && (
                <p className="text-xs text-amber-600">
                  หมายเหตุ: อุปกรณ์นี้ถูกเบิกโดยผู้ใช้อื่น หากคุณเป็นผู้คืนแทน
                  (เช่น เจ้าหน้าที่) สามารถดำเนินการคืนต่อได้
                </p>
              )}
              <label className="flex flex-col gap-1 text-sm">
                หมายเหตุสภาพอุปกรณ์ (ถ้ามี)
                <textarea
                  value={conditionNote}
                  onChange={(e) => setConditionNote(e.target.value)}
                  className="rounded-md border px-3 py-2 text-sm"
                  rows={2}
                  placeholder="เช่น สายชาร์จหาย, ตัวเครื่องมีรอยแตก"
                />
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={isDamaged}
                  onChange={(e) => setIsDamaged(e.target.checked)}
                />
                อุปกรณ์เสียหาย / ต้องส่งซ่อม
              </label>
              <button
                type="button"
                onClick={handleCheckin}
                disabled={actionLoading}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {actionLoading ? "กำลังคืน..." : "คืนอุปกรณ์นี้"}
              </button>
            </div>
          )}

          {!actionSuccess && asset.status !== "available" && asset.status !== "in_use" && (
            <p className="text-sm text-gray-500">
              อุปกรณ์นี้อยู่ในสถานะ {STATUS_LABEL[asset.status]} ไม่สามารถเบิก/คืนได้จากหน้านี้
            </p>
          )}

          <button type="button" onClick={reset} className="self-start text-sm text-gray-500 underline">
            สแกนอุปกรณ์อื่น
          </button>
        </div>
      )}

      {!appUser && (
        <p className="text-xs text-gray-400">กำลังโหลดข้อมูลผู้ใช้...</p>
      )}
    </main>
  );
}

export default function ScanPage() {
  return (
    <RequireAuth>
      <ScanPageContent />
    </RequireAuth>
  );
}
