"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { getAssetById } from "@/lib/assets/api";
import type { Asset } from "@/lib/types";

function AssetQrContent() {
  const params = useParams<{ id: string }>();
  const assetId = params.id;

  const [asset, setAsset] = useState<Asset | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    getAssetById(assetId)
      .then(async (found) => {
        if (cancelled) return;
        if (!found) {
          setError("ไม่พบอุปกรณ์นี้ในระบบ");
          return;
        }
        setAsset(found);
        const QRCode = await import("qrcode");
        const dataUrl = await QRCode.toDataURL(found.id, {
          width: 400,
          margin: 2,
        });
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสร้าง QR");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [assetId]);

  return (
    <main className="mx-auto flex max-w-md flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold">QR อุปกรณ์</h1>
        <Link href="/assets" className="text-sm text-gray-500 underline">
          กลับ
        </Link>
      </header>

      {loading && <p className="text-sm text-gray-500">กำลังสร้าง QR...</p>}

      {error && (
        <p className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}

      {asset && qrDataUrl && (
        <div className="flex flex-col items-center gap-4 rounded-md border p-6">
          <p className="text-base font-medium">{asset.name}</p>
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from the `qrcode` package, not an optimizable remote image */}
          <img src={qrDataUrl} alt={`QR code ของ ${asset.name}`} width={320} height={320} />
          <p className="text-xs text-gray-400">รหัสอุปกรณ์: {asset.id}</p>
          <a
            href={qrDataUrl}
            download={`asset-qr-${asset.id}.png`}
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            ดาวน์โหลด QR
          </a>
          <p className="text-center text-xs text-gray-500">
            พิมพ์และติดบนตัวอุปกรณ์จริง เพื่อให้สแกนเบิก-คืนผ่านกล้องมือถือได้
          </p>
        </div>
      )}
    </main>
  );
}

export default function AssetQrPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <Suspense
        fallback={<p className="p-6 text-sm text-gray-500">กำลังโหลด...</p>}
      >
        <AssetQrContent />
      </Suspense>
    </RequireAuth>
  );
}
