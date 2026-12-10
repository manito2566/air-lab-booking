"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/contexts/AuthContext";
import { getUserNames, subscribeToAssets } from "@/lib/assets/api";
import type { Asset, AssetCategory, AssetStatus } from "@/lib/types";

const STATUS_LABEL: Record<AssetStatus, string> = {
  available: "ว่าง พร้อมใช้งาน",
  in_use: "กำลังใช้งาน",
  under_repair: "ซ่อมบำรุง",
  lost: "สูญหาย",
};

const STATUS_TONE: Record<AssetStatus, "success" | "primary" | "warning" | "danger"> = {
  available: "success",
  in_use: "primary",
  under_repair: "warning",
  lost: "danger",
};

const CATEGORY_LABEL: Record<AssetCategory, string> = {
  lego: "ชุด LEGO",
  robot_other: "หุ่นยนต์อื่น ๆ",
  accessory: "อุปกรณ์เสริม",
  other: "อื่น ๆ",
};

function AssetsDashboard() {
  const { appUser } = useAuth();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [holderNames, setHolderNames] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const isStaffOrInstructor = appUser?.role === "staff" || appUser?.role === "instructor";

  useEffect(() => {
    const unsubscribe = subscribeToAssets(
      (list) => {
        setAssets(list);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, []);

  const holderIds = useMemo(
    () => Array.from(new Set(assets.map((a) => a.currentHolderId).filter(Boolean))) as string[],
    [assets]
  );

  useEffect(() => {
    if (holderIds.length === 0) return;
    let cancelled = false;
    getUserNames(holderIds).then((names) => {
      if (!cancelled) setHolderNames((prev) => ({ ...prev, ...names }));
    });
    return () => {
      cancelled = true;
    };
  }, [holderIds]);

  return (
    <AppShell>
      <div className="mx-auto flex max-w-2xl flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">ใช้งานอุปกรณ์ (QR)</h1>
            <p className="mt-1 text-sm text-muted">ดูสถานะอุปกรณ์ในห้องปฏิบัติการ และสแกน QR เพื่อขอใช้งานหรือแจ้งใช้งานเสร็จ</p>
          </div>
          <Link href="/dashboard" className="shrink-0 text-sm text-muted hover:text-foreground hover:underline">
            กลับหน้าหลัก
          </Link>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Link href="/assets/scan">
            <Button>สแกน QR อุปกรณ์</Button>
          </Link>
          {isStaffOrInstructor && (
            <p className="text-xs text-muted">สร้าง QR สำหรับอุปกรณ์ได้ที่หน้ารายละเอียดอุปกรณ์แต่ละตัว</p>
          )}
        </div>

        {error && (
          <Card className="border-danger/30 bg-danger/10">
            <p className="text-sm text-danger">เกิดข้อผิดพลาด: {error}</p>
          </Card>
        )}

        {loading ? (
          <p className="py-8 text-center text-sm text-muted">กำลังโหลดรายการอุปกรณ์...</p>
        ) : assets.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">ยังไม่มีอุปกรณ์ในระบบ</p>
        ) : (
          <div className="flex flex-col gap-3">
            {assets.map((asset) => (
              <Card key={asset.id} className="flex items-center justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <span className="text-sm font-medium text-foreground">{asset.name}</span>
                  <span className="text-xs text-muted">{CATEGORY_LABEL[asset.category]}</span>
                  {asset.status === "in_use" && asset.currentHolderId && (
                    <span className="text-xs text-muted">
                      ผู้ถือ: {holderNames[asset.currentHolderId] ?? "กำลังโหลด..."}
                    </span>
                  )}
                </div>
                <div className="flex flex-col items-end gap-2">
                  <Badge tone={STATUS_TONE[asset.status]}>{STATUS_LABEL[asset.status]}</Badge>
                  {isStaffOrInstructor && (
                    <Link href={`/assets/${asset.id}/qr`} className="text-xs text-primary hover:underline">
                      ดู QR
                    </Link>
                  )}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AssetsPage() {
  return (
    <RequireAuth>
      <AssetsDashboard />
    </RequireAuth>
  );
}
