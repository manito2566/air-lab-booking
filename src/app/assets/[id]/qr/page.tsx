"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { getAssetById } from "@/lib/assets/api";
import { assetQrUrl } from "@/lib/assets/qr";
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
        const dataUrl = await QRCode.toDataURL(assetQrUrl(window.location.origin, found.id), {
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
    <AppShell>
      <div className="mx-auto flex max-w-md flex-col gap-6">
        <div className="flex items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-foreground">QR อุปกรณ์</h1>
          <Link href="/assets" className="text-sm text-muted hover:text-foreground hover:underline">
            กลับ
          </Link>
        </div>

        {loading && <p className="text-center text-sm text-muted">กำลังสร้าง QR...</p>}

        {error && (
          <Card className="border-danger/30 bg-danger/10">
            <p className="text-sm text-danger">{error}</p>
          </Card>
        )}

        {asset && qrDataUrl && (
          <Card className="flex flex-col items-center gap-4 p-8 text-center">
            <p className="text-base font-semibold text-foreground">{asset.name}</p>
            <p className="text-xs text-muted">รหัสอุปกรณ์: {asset.id}</p>
            <div className="rounded-xl border border-border bg-white p-4">
              {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from the `qrcode` package, not an optimizable remote image */}
              <img src={qrDataUrl} alt={`QR code ของ ${asset.name}`} width={320} height={320} />
            </div>
            <a href={qrDataUrl} download={`asset-qr-${asset.id}.png`} className="w-full">
              <Button className="w-full">ดาวน์โหลด QR</Button>
            </a>
            <p className="text-center text-xs text-muted">
              พิมพ์และติดบนตัวอุปกรณ์จริง สแกนได้ทั้งกล้องมือถือ ตัวสแกน QR ของ LINE
              และหน้า &quot;สแกน QR&quot; ในเว็บแอป
            </p>
            <p className="text-center text-xs text-warning">
              QR ที่พิมพ์ก่อนวันที่ 9 ธ.ค. 2569 สแกนได้เฉพาะในเว็บแอป ควรพิมพ์ใหม่จากหน้านี้
            </p>
          </Card>
        )}
      </div>
    </AppShell>
  );
}

export default function AssetQrPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <Suspense
        fallback={<p className="p-6 text-center text-sm text-muted">กำลังโหลด...</p>}
      >
        <AssetQrContent />
      </Suspense>
    </RequireAuth>
  );
}
