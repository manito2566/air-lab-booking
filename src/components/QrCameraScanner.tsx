"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

type CameraState =
  | { kind: "off" }
  | { kind: "starting" }
  | { kind: "running" }
  | { kind: "error"; message: string; inLine: boolean };

type Html5QrcodeInstance = import("html5-qrcode").Html5Qrcode;

function isLineInApp(): boolean {
  return /Line\//i.test(navigator.userAgent);
}

function cameraErrorMessage(err: unknown): string {
  const text = err instanceof Error ? `${err.name} ${err.message}` : String(err);
  if (/NotAllowed|Permission/i.test(text)) {
    return "ไม่ได้รับอนุญาตให้ใช้กล้อง: อนุญาตกล้องให้เว็บนี้ในการตั้งค่าเบราว์เซอร์ แล้วกด \"เปิดกล้องอีกครั้ง\"";
  }
  if (/NotFound|Requested device not found|no camera/i.test(text)) {
    return "ไม่พบกล้องบนอุปกรณ์นี้";
  }
  if (/NotReadable|Could not start|in use/i.test(text)) {
    return "กล้องถูกแอปอื่นใช้งานอยู่ ปิดแอปนั้นแล้วลองใหม่";
  }
  return "เปิดกล้องไม่สำเร็จ";
}

async function stopInstance(scanner: Html5QrcodeInstance) {
  try {
    if (scanner.isScanning) await scanner.stop();
    scanner.clear();
  } catch {
    // already stopped
  }
}

/**
 * Rear-camera QR scanner (html5-qrcode) with a photo fallback. The camera
 * starts on mount and stops on unmount, so render it only while scanning.
 * `onDecode` gets the raw QR text once per mount (or per photo).
 */
export function QrCameraScanner({
  onDecode,
  hint = "วาง QR ให้อยู่ในกรอบ",
  returnPath,
}: {
  onDecode: (text: string) => void;
  hint?: string;
  /** Page to reopen in the real browser when the camera is blocked inside LINE. */
  returnPath: string;
}) {
  const regionId = `qr-region-${useId().replace(/:/g, "")}`;
  const fileRegionId = `${regionId}-file`;
  const [camera, setCamera] = useState<CameraState>({ kind: "off" });
  const [attempt, setAttempt] = useState(0);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileScanning, setFileScanning] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Latest callback without restarting the camera when the parent re-renders.
  const onDecodeRef = useRef(onDecode);
  useEffect(() => {
    onDecodeRef.current = onDecode;
  });

  useEffect(() => {
    let cancelled = false;
    let decoded = false;
    let scanner: Html5QrcodeInstance | null = null;

    (async () => {
      const { Html5Qrcode, Html5QrcodeSupportedFormats } = await import("html5-qrcode");
      if (cancelled) return;
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setCamera({ kind: "error", message: "เบราว์เซอร์นี้เปิดกล้องจากหน้าเว็บไม่ได้", inLine: isLineInApp() });
        return;
      }
      setCamera({ kind: "starting" });
      const instance = new Html5Qrcode(regionId, {
        formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
        verbose: false,
      });
      scanner = instance;
      try {
        await instance.start(
          { facingMode: "environment" },
          {
            fps: 10,
            qrbox: (w, h) => {
              const size = Math.max(150, Math.floor(Math.min(w, h) * 0.7));
              return { width: size, height: size };
            },
          },
          (text) => {
            // Fires repeatedly while the code stays in view; report the first.
            if (decoded || cancelled) return;
            decoded = true;
            void stopInstance(instance);
            onDecodeRef.current(text);
          },
          () => {
            // Fired continuously while no QR code is visible: not an error.
          }
        );
        if (cancelled) {
          await stopInstance(instance);
          return;
        }
        setCamera({ kind: "running" });
      } catch (err) {
        if (!cancelled) {
          setCamera({ kind: "error", message: cameraErrorMessage(err), inLine: isLineInApp() });
        }
      }
    })();

    return () => {
      cancelled = true;
      if (scanner) void stopInstance(scanner);
    };
  }, [regionId, attempt]);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setFileError(null);
    setFileScanning(true);
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const reader = new Html5Qrcode(fileRegionId, false);
      try {
        onDecodeRef.current(await reader.scanFile(file, false));
      } finally {
        reader.clear();
      }
    } catch {
      setFileError("ไม่พบ QR ในรูปนี้ ลองถ่ายให้ใกล้และชัดขึ้น");
    } finally {
      setFileScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="mx-auto w-full max-w-sm rounded-card border border-border bg-surface p-3 shadow-sm">
        <div id={regionId} className="overflow-hidden rounded-xl bg-black/5 [&_video]:w-full [&_video]:rounded-xl" />
        {camera.kind === "starting" && (
          <p className="py-6 text-center text-sm text-muted">กำลังเปิดกล้อง... (ถ้ามีถามสิทธิ์ ให้กด &quot;อนุญาต&quot;)</p>
        )}
        {camera.kind === "running" && <p className="pt-2 text-center text-sm text-muted">{hint}</p>}
        {camera.kind === "error" && (
          <div className="flex flex-col gap-3 py-4 text-center">
            <p className="text-sm text-danger">{camera.message}</p>
            {camera.inLine && (
              <Link href={`/open?to=${encodeURIComponent(returnPath)}`}>
                <Button className="w-full">เปิดในเบราว์เซอร์ (แนะนำ)</Button>
              </Link>
            )}
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="text-sm text-primary underline">
              เปิดกล้องอีกครั้ง
            </button>
          </div>
        )}
      </div>

      {/* Hidden mount point html5-qrcode needs for decoding photos. */}
      <div id={fileRegionId} className="hidden" />
      <label className="mx-auto flex w-full max-w-sm flex-col gap-1 text-center">
        <span className="text-xs text-muted">กล้องใช้ไม่ได้? ถ่ายรูป QR แทน</span>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          disabled={fileScanning}
          onChange={(e) => void handleFile(e.target.files?.[0])}
          className="mx-auto text-sm text-foreground file:mr-3 file:rounded-xl file:border-0 file:bg-primary file:px-3 file:py-2 file:text-sm file:text-white"
        />
        {fileScanning && <span className="text-xs text-muted">กำลังอ่าน QR จากรูป...</span>}
        {fileError && <span className="text-xs text-danger">{fileError}</span>}
      </label>
    </div>
  );
}
