"use client";

import { doc, getDoc } from "firebase/firestore";
import Link from "next/link";
import { useParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { roomDoorQrUrl } from "@/lib/access-log/qr";
import { db } from "@/lib/firebase/client";

/**
 * Printable A4 sign for a room's door. Scanning it (phone camera, LINE's QR
 * reader, or the in-app scanner) opens /access-log with this room picked.
 * Rendered without AppShell so the printout is just the sign.
 */
function DoorQrContent() {
  const { id: roomId } = useParams<{ id: string }>();
  const [roomName, setRoomName] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    getDoc(doc(db, "rooms", roomId))
      .then(async (snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setError("ไม่พบห้องนี้ในระบบ");
          return;
        }
        setRoomName((snap.data().name as string) || "ห้องปฏิบัติการ");
        const QRCode = await import("qrcode");
        const dataUrl = await QRCode.toDataURL(roomDoorQrUrl(window.location.origin, roomId), {
          width: 800,
          margin: 2,
        });
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการสร้าง QR");
      });
    return () => {
      cancelled = true;
    };
  }, [roomId]);

  return (
    <main className="flex min-h-screen flex-col items-center bg-white px-4 py-6 text-black print:p-0">
      <div className="mb-6 flex w-full max-w-xl items-center justify-between gap-3 print:hidden">
        <Link href="/admin/rooms" className="text-sm text-gray-600 underline">
          กลับ
        </Link>
        <div className="flex gap-2">
          {qrDataUrl && (
            <a href={qrDataUrl} download={`door-qr-${roomId}.png`}>
              <Button variant="secondary">ดาวน์โหลด PNG</Button>
            </a>
          )}
          <Button onClick={() => window.print()} disabled={!qrDataUrl}>
            พิมพ์ป้าย
          </Button>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!error && !qrDataUrl && <p className="text-sm text-gray-500">กำลังสร้าง QR...</p>}

      {roomName && qrDataUrl && (
        <div className="flex w-full max-w-xl flex-col items-center gap-6 rounded-3xl border-4 border-black p-10 text-center print:border-0">
          <p className="text-lg font-semibold tracking-wide">AIR Lab · บันทึกเข้า-ออกห้อง</p>
          <h1 className="text-5xl font-bold leading-tight">{roomName}</h1>
          {/* eslint-disable-next-line @next/next/no-img-element -- data: URL from the `qrcode` package */}
          <img src={qrDataUrl} alt={`QR เข้า-ออก ${roomName}`} width={420} height={420} />
          <div className="flex flex-col gap-2 text-xl">
            <p className="font-semibold">สแกนทุกครั้งเมื่อ เข้า และ ออก จากห้อง</p>
            <p className="text-base text-gray-700">
              ใช้กล้องมือถือ หรือเมนู &quot;เข้า-ออกห้อง&quot; ใน LINE AIR Lab แล้วกดปุ่มเดียว
            </p>
          </div>
        </div>
      )}
    </main>
  );
}

export default function DoorQrPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <Suspense fallback={<p className="p-6 text-center text-sm text-gray-500">กำลังโหลด...</p>}>
        <DoorQrContent />
      </Suspense>
    </RequireAuth>
  );
}
