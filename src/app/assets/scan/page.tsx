"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Label, Textarea } from "@/components/ui/Input";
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

const STATUS_TONE: Record<AssetStatus, "success" | "primary" | "warning" | "danger"> = {
  available: "success",
  in_use: "primary",
  under_repair: "warning",
  lost: "danger",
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
    <AppShell>
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-foreground">สแกน QR อุปกรณ์</h1>
          <Link href="/assets" className="text-sm text-muted hover:text-foreground hover:underline">
            กลับ
          </Link>
        </div>

        {scannerActive && (
          <div className="flex flex-col gap-2">
            <p className="text-center text-sm text-muted">วาง QR ของอุปกรณ์ให้อยู่ในกรอบกล้องด้านล่าง</p>
            <div className="mx-auto w-full max-w-sm rounded-card border border-border bg-surface p-3 shadow-sm">
              <div id={SCANNER_ELEMENT_ID} />
            </div>
          </div>
        )}

        {lookupLoading && <p className="text-center text-sm text-muted">กำลังค้นหาอุปกรณ์...</p>}

        {scanError && (
          <Card className="flex flex-col gap-2 border-danger/30 bg-danger/10">
            <span className="text-sm text-danger">{scanError}</span>
            <button type="button" onClick={reset} className="self-start text-sm text-danger underline">
              สแกนใหม่
            </button>
          </Card>
        )}

        {asset && (
          <Card className="flex flex-col gap-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-base font-medium text-foreground">{asset.name}</p>
                <p className="text-xs text-muted">สถานะปัจจุบัน</p>
              </div>
              <Badge tone={STATUS_TONE[asset.status]}>{STATUS_LABEL[asset.status]}</Badge>
            </div>

            {actionSuccess && (
              <p className="rounded-xl border border-success/30 bg-success/10 p-3 text-sm text-success">
                {actionSuccess}
              </p>
            )}
            {actionError && (
              <p className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">
                {actionError}
              </p>
            )}

            {!actionSuccess && asset.status === "available" && (
              <Button onClick={handleCheckout} disabled={actionLoading}>
                {actionLoading ? "กำลังเบิก..." : "เบิกอุปกรณ์นี้"}
              </Button>
            )}

            {!actionSuccess && asset.status === "in_use" && (
              <div className="flex flex-col gap-4">
                {!isMyHold && (
                  <p className="text-xs text-warning">
                    หมายเหตุ: อุปกรณ์นี้ถูกเบิกโดยผู้ใช้อื่น หากคุณเป็นผู้คืนแทน
                    (เช่น เจ้าหน้าที่) สามารถดำเนินการคืนต่อได้
                  </p>
                )}
                <Label>
                  หมายเหตุสภาพอุปกรณ์ (ถ้ามี)
                  <Textarea
                    value={conditionNote}
                    onChange={(e) => setConditionNote(e.target.value)}
                    rows={2}
                    placeholder="เช่น สายชาร์จหาย, ตัวเครื่องมีรอยแตก"
                  />
                </Label>
                <label className="flex items-center gap-2 text-sm text-foreground">
                  <input
                    type="checkbox"
                    checked={isDamaged}
                    onChange={(e) => setIsDamaged(e.target.checked)}
                    className="h-4 w-4 rounded border-border text-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                  />
                  อุปกรณ์เสียหาย / ต้องส่งซ่อม
                </label>
                <Button onClick={handleCheckin} disabled={actionLoading}>
                  {actionLoading ? "กำลังคืน..." : "คืนอุปกรณ์นี้"}
                </Button>
              </div>
            )}

            {!actionSuccess && asset.status !== "available" && asset.status !== "in_use" && (
              <p className="text-sm text-muted">
                อุปกรณ์นี้อยู่ในสถานะ {STATUS_LABEL[asset.status]} ไม่สามารถเบิก/คืนได้จากหน้านี้
              </p>
            )}

            <button type="button" onClick={reset} className="self-start text-sm text-muted hover:text-foreground hover:underline">
              สแกนอุปกรณ์อื่น
            </button>
          </Card>
        )}

        {!appUser && <p className="text-center text-xs text-muted">กำลังโหลดข้อมูลผู้ใช้...</p>}
      </div>
    </AppShell>
  );
}

export default function ScanPage() {
  return (
    <RequireAuth>
      <ScanPageContent />
    </RequireAuth>
  );
}
