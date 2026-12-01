"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AdminNav } from "@/components/admin/AdminNav";
import { RequireAuth } from "@/components/RequireAuth";
import { Card } from "@/components/ui/Card";
import {
  getMostUsedAssets,
  getNoShowStats,
  getRoomUtilization,
  type AssetUsageRow,
  type NoShowStats,
  type RoomUtilizationRow,
} from "@/lib/admin/reports";

const REPORT_WINDOW_DAYS = 30;

function AdminReportsContent() {
  const [assetUsage, setAssetUsage] = useState<AssetUsageRow[]>([]);
  const [roomUtilization, setRoomUtilization] = useState<RoomUtilizationRow[]>([]);
  const [noShow, setNoShow] = useState<NoShowStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const [usage, utilization, noShowStats] = await Promise.all([
          getMostUsedAssets(),
          getRoomUtilization(),
          getNoShowStats(),
        ]);
        setAssetUsage(usage);
        setRoomUtilization(utilization);
        setNoShow(noShowStats);
      } catch {
        setError("โหลดข้อมูลรายงานไม่สำเร็จ");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-foreground">รายงานการใช้งาน</h1>
          <Link href="/admin" className="text-sm text-muted underline hover:text-foreground">
            กลับ
          </Link>
        </div>
        <AdminNav />

        {error && <p className="text-sm text-danger">{error}</p>}

        {loading ? (
          <p className="py-8 text-center text-sm text-muted">กำลังโหลด...</p>
        ) : (
          <div className="flex flex-col gap-4">
            <Card className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-foreground">
                อุปกรณ์ที่ถูกเบิกใช้มากที่สุด (ย้อนหลัง {REPORT_WINDOW_DAYS} วัน)
              </h2>
              {assetUsage.length === 0 ? (
                <p className="text-sm text-muted">ยังไม่มีข้อมูล</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {assetUsage.map((row) => (
                    <li key={row.assetId} className="flex items-center justify-between">
                      <span className="text-foreground">{row.assetName}</span>
                      <span className="font-medium text-muted">{row.checkoutCount} ครั้ง</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-foreground">
                การใช้งานห้องปฏิบัติการ (ย้อนหลัง {REPORT_WINDOW_DAYS} วัน)
              </h2>
              {roomUtilization.length === 0 ? (
                <p className="text-sm text-muted">ยังไม่มีข้อมูล</p>
              ) : (
                <ul className="flex flex-col gap-2 text-sm">
                  {roomUtilization.map((row) => (
                    <li key={row.roomId} className="flex items-center justify-between">
                      <span className="text-foreground">{row.roomName}</span>
                      <span className="font-medium text-muted">{row.approvedBookingCount} การจอง</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card className="flex flex-col gap-3">
              <h2 className="text-sm font-semibold text-foreground">อัตราการไม่มาใช้งานตามที่จอง (No-show)</h2>
              {noShow?.rate === null || noShow === null ? (
                <p className="text-sm text-muted">ยังไม่มีข้อมูล</p>
              ) : (
                <p className="text-2xl font-semibold text-foreground">
                  {(noShow.rate * 100).toFixed(1)}%
                  <span className="ml-2 text-sm font-normal text-muted">
                    ({noShow.noShowCount} จาก {noShow.noShowCount + noShow.completedCount} การจองที่เสร็จสิ้นแล้ว)
                  </span>
                </p>
              )}
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AdminReportsPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <AdminReportsContent />
    </RequireAuth>
  );
}
