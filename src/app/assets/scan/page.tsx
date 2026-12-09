"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { QrCameraScanner } from "@/components/QrCameraScanner";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label, Textarea } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import {
  AssetActionError,
  checkinAsset,
  checkoutAsset,
  findActiveBookingForUser,
  getAssetByQrCode,
} from "@/lib/assets/api";
import { extractAssetCode } from "@/lib/assets/qr";
import type { Asset, AssetStatus } from "@/lib/types";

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

type LookupResult = { code: string; asset: Asset | null; error: string | null };

function ScanPageContent() {
  const { appUser, firebaseUser } = useAuth();
  const router = useRouter();
  const codeParam = useSearchParams().get("code");

  // The code being looked up: one just scanned/typed, else ?code= from a QR
  // URL opened by the phone's camera (until the user dismisses it).
  const [scannedCode, setScannedCode] = useState<string | null>(null);
  const [dismissedParam, setDismissedParam] = useState<string | null>(null);
  const paramCode = codeParam && codeParam !== dismissedParam ? extractAssetCode(codeParam) : null;
  const activeCode = scannedCode ?? paramCode;

  const [result, setResult] = useState<LookupResult | null>(null);
  const current = result && result.code === activeCode ? result : null;
  const lookupLoading = activeCode !== null && current === null;
  const asset = current?.asset ?? null;
  const scanError = current?.error ?? null;
  const showScanner = activeCode === null;

  const [manualCode, setManualCode] = useState("");

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [conditionNote, setConditionNote] = useState("");
  const [isDamaged, setIsDamaged] = useState(false);

  function acceptCode(raw: string) {
    const code = extractAssetCode(raw);
    if (!code) return;
    setActionError(null);
    setActionSuccess(null);
    setScannedCode(code);
  }

  useEffect(() => {
    if (!activeCode) return;
    let cancelled = false;
    getAssetByQrCode(activeCode)
      .then((found) => {
        if (cancelled) return;
        setResult({
          code: activeCode,
          asset: found,
          error: found ? null : `ไม่พบอุปกรณ์รหัส "${activeCode}" ในระบบ (QR นี้อาจไม่ใช่ QR อุปกรณ์ของ AIR Lab)`,
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setResult({
          code: activeCode,
          asset: null,
          error: err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการค้นหาอุปกรณ์",
        });
      });
    return () => {
      cancelled = true;
    };
  }, [activeCode]);

  function updateAsset(next: Asset) {
    setResult((prev) => (prev ? { ...prev, asset: next } : prev));
  }

  function reset() {
    if (codeParam) {
      setDismissedParam(codeParam);
      router.replace("/assets/scan");
    }
    setScannedCode(null);
    setResult(null);
    setActionError(null);
    setActionSuccess(null);
    setConditionNote("");
    setIsDamaged(false);
    setManualCode("");
  }

  function handleManualSubmit(e: FormEvent) {
    e.preventDefault();
    acceptCode(manualCode);
  }

  async function handleCheckout() {
    if (!asset || !firebaseUser) return;
    setActionLoading(true);
    setActionError(null);
    try {
      const booking = await findActiveBookingForUser(firebaseUser.uid);
      if (!booking) {
        setActionError(
          "ไม่พบการจองห้องที่อนุมัติแล้วและอยู่ในช่วงเวลานี้ กรุณาจองห้องและรอการอนุมัติก่อนเบิกอุปกรณ์"
        );
        return;
      }
      await checkoutAsset(asset.id, firebaseUser.uid, booking.id);
      setActionSuccess(`เบิก "${asset.name}" สำเร็จ ผูกกับการจอง #${booking.id}`);
      updateAsset({ ...asset, status: "in_use", currentHolderId: firebaseUser.uid, currentBookingId: booking.id });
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
      updateAsset({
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

        {showScanner && (
          <div className="flex flex-col gap-4">
            <QrCameraScanner onDecode={acceptCode} hint="วาง QR ของอุปกรณ์ให้อยู่ในกรอบ" returnPath="/assets/scan" />
            <Card>
              <form onSubmit={handleManualSubmit} className="flex items-end gap-2">
                <Label className="flex-1">
                  <span className="text-xs font-normal text-muted">หรือพิมพ์รหัสอุปกรณ์ (อยู่ใต้ QR)</span>
                  <Input
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="รหัสอุปกรณ์"
                    autoCapitalize="off"
                    autoCorrect="off"
                  />
                </Label>
                <Button type="submit" disabled={!manualCode.trim()}>
                  ค้นหา
                </Button>
              </form>
            </Card>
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
      <Suspense fallback={<p className="p-6 text-center text-sm text-muted">กำลังโหลด...</p>}>
        <ScanPageContent />
      </Suspense>
    </RequireAuth>
  );
}
