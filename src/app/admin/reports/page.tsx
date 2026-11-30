"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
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
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">รายงานการใช้งาน</h1>
        <Link href="/admin" className="text-sm text-gray-500 underline">
          กลับ
        </Link>
      </header>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-sm text-gray-500">กำลังโหลด...</p>
      ) : (
        <>
          <section className="flex flex-col gap-3 rounded-md border p-4">
            <h2 className="text-sm font-semibold">
              อุปกรณ์ที่ถูกเบิกใช้มากที่สุด (ย้อนหลัง {REPORT_WINDOW_DAYS} วัน)
            </h2>
            {assetUsage.length === 0 ? (
              <p className="text-sm text-gray-500">ยังไม่มีข้อมูล</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {assetUsage.map((row) => (
                  <li key={row.assetId} className="flex items-center justify-between">
                    <span>{row.assetName}</span>
                    <span className="text-gray-500">{row.checkoutCount} ครั้ง</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-md border p-4">
            <h2 className="text-sm font-semibold">
              การใช้งานห้องปฏิบัติการ (ย้อนหลัง {REPORT_WINDOW_DAYS} วัน)
            </h2>
            {roomUtilization.length === 0 ? (
              <p className="text-sm text-gray-500">ยังไม่มีข้อมูล</p>
            ) : (
              <ul className="flex flex-col gap-1 text-sm">
                {roomUtilization.map((row) => (
                  <li key={row.roomId} className="flex items-center justify-between">
                    <span>{row.roomName}</span>
                    <span className="text-gray-500">{row.approvedBookingCount} การจอง</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="flex flex-col gap-3 rounded-md border p-4">
            <h2 className="text-sm font-semibold">อัตราการไม่มาใช้งานตามที่จอง (No-show)</h2>
            {noShow?.rate === null || noShow === null ? (
              <p className="text-sm text-gray-500">ยังไม่มีข้อมูล</p>
            ) : (
              <p className="text-sm">
                {(noShow.rate * 100).toFixed(1)}% ({noShow.noShowCount} จาก{" "}
                {noShow.noShowCount + noShow.completedCount} การจองที่เสร็จสิ้นแล้ว)
              </p>
            )}
          </section>
        </>
      )}
    </main>
  );
}

export default function AdminReportsPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <AdminReportsContent />
    </RequireAuth>
  );
}
