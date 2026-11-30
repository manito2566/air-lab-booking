"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/contexts/AuthContext";
import { getUserNames, subscribeToAssets } from "@/lib/assets/api";
import type { Asset, AssetCategory, AssetStatus } from "@/lib/types";

const STATUS_LABEL: Record<AssetStatus, string> = {
  available: "พร้อมให้เบิก",
  in_use: "กำลังถูกเบิกใช้",
  under_repair: "ซ่อมบำรุง",
  lost: "สูญหาย",
};

const STATUS_BADGE_CLASS: Record<AssetStatus, string> = {
  available: "bg-green-100 text-green-700",
  in_use: "bg-amber-100 text-amber-700",
  under_repair: "bg-orange-100 text-orange-700",
  lost: "bg-red-100 text-red-700",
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
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">เบิก-คืนอุปกรณ์ (QR)</h1>
        <Link
          href="/dashboard"
          className="text-sm text-gray-500 underline"
        >
          กลับหน้าหลัก
        </Link>
      </header>

      <div className="flex flex-wrap gap-3">
        <Link
          href="/assets/scan"
          className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
        >
          สแกน QR เพื่อเบิก/คืน
        </Link>
        {isStaffOrInstructor && (
          <p className="self-center text-xs text-gray-500">
            สร้าง QR สำหรับอุปกรณ์ได้ที่หน้ารายละเอียดอุปกรณ์แต่ละตัว
          </p>
        )}
      </div>

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          เกิดข้อผิดพลาด: {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-gray-500">กำลังโหลดรายการอุปกรณ์...</p>
      ) : assets.length === 0 ? (
        <p className="text-sm text-gray-500">ยังไม่มีอุปกรณ์ในระบบ</p>
      ) : (
        <ul className="grid gap-3">
          {assets.map((asset) => (
            <li
              key={asset.id}
              className="flex items-center justify-between gap-3 rounded-md border px-4 py-3"
            >
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium">{asset.name}</span>
                <span className="text-xs text-gray-500">
                  {CATEGORY_LABEL[asset.category]}
                </span>
                {asset.status === "in_use" && asset.currentHolderId && (
                  <span className="text-xs text-gray-500">
                    ผู้ถือ: {holderNames[asset.currentHolderId] ?? "กำลังโหลด..."}
                  </span>
                )}
              </div>
              <div className="flex flex-col items-end gap-2">
                <span
                  className={`rounded-full px-3 py-1 text-xs font-medium ${STATUS_BADGE_CLASS[asset.status]}`}
                >
                  {STATUS_LABEL[asset.status]}
                </span>
                {isStaffOrInstructor && (
                  <Link
                    href={`/assets/${asset.id}/qr`}
                    className="text-xs text-blue-600 underline"
                  >
                    ดู QR
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export default function AssetsPage() {
  return (
    <RequireAuth>
      <AssetsDashboard />
    </RequireAuth>
  );
}
