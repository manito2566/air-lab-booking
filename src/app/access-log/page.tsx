"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { QrCameraScanner } from "@/components/QrCameraScanner";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAuth } from "@/contexts/AuthContext";
import { logEntry, subscribeMyTodayAccessLogs, subscribeRooms } from "@/lib/access-log/api";
import { extractRoomId } from "@/lib/access-log/qr";
import { finishAssets, listMyInUseAssets } from "@/lib/assets/api";
import { qrLinkParam } from "@/lib/qr-link";
import type { AccessLog, AccessLogAction, Asset, Room } from "@/lib/types";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
}

/** Equipment still marked in use when the user scanned out. */
interface Leftover {
  assets: Asset[];
  finishing: boolean;
  /** null until "finish all" ran; then the names that failed (empty = all done). */
  failed: string[] | null;
}

interface LogResult {
  roomId: string;
  action: AccessLogAction;
  matchedBooking: boolean;
  at: string;
}

function AccessLogContent() {
  const { appUser } = useAuth();
  const userId = appUser?.id ?? null;
  const isStaff = appUser?.role === "staff" || appUser?.role === "instructor";
  const router = useRouter();
  const roomParam = useSearchParams().get("room");

  // Room comes from the door QR link (?room=), a scan on this page, or the
  // list; `override` wins over the URL once the user picks/scans here.
  const [override, setOverride] = useState<{ roomId: string | null } | null>(null);
  const roomId = override ? override.roomId : roomParam;

  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [myLogs, setMyLogs] = useState<AccessLog[] | null>(null);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [scanKey, setScanKey] = useState(0);
  const [scanError, setScanError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<AccessLogAction | null>(null);
  const [result, setResult] = useState<LogResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [leftover, setLeftover] = useState<Leftover | null>(null);

  useEffect(() => subscribeRooms(setRooms), []);

  useEffect(() => {
    if (!userId) return;
    return subscribeMyTodayAccessLogs(userId, setMyLogs, (err) => {
      console.error("subscribeMyTodayAccessLogs", err);
      setLogsError("โหลดสถานะการเข้า-ออกไม่สำเร็จ (ถ้าเพิ่ง deploy ให้รอสร้าง index สักครู่)");
    });
  }, [userId]);

  const roomName = (id: string) => rooms?.find((r) => r.id === id)?.name ?? "ห้อง";
  const room = roomId && rooms ? (rooms.find((r) => r.id === roomId) ?? null) : null;
  const unknownRoom = roomId !== null && rooms !== null && room === null;

  // My latest action per room today → rooms I'm currently inside.
  const latestByRoom = new Map<string, AccessLog>();
  for (const log of myLogs ?? []) {
    if (!latestByRoom.has(log.roomId)) latestByRoom.set(log.roomId, log);
  }
  const roomsImIn = Array.from(latestByRoom.values()).filter((l) => l.action === "in");
  const latestHere = roomId ? latestByRoom.get(roomId) : undefined;
  const isInside = latestHere?.action === "in";
  const nextAction: AccessLogAction = isInside ? "out" : "in";
  const statusReady = myLogs !== null || logsError !== null;

  function chooseRoom(id: string | null) {
    setOverride({ roomId: id });
    setResult(null);
    setLeftover(null);
    setError(null);
    setScanError(null);
    router.replace(id ? `/access-log?room=${encodeURIComponent(id)}` : "/access-log");
  }

  function handleDecode(text: string) {
    const id = extractRoomId(text);
    if (id) {
      chooseRoom(id);
      return;
    }
    setScanError(
      qrLinkParam(text, "code")
        ? "นี่คือ QR ของอุปกรณ์ ใช้เมนู \"ใช้งานอุปกรณ์\" แทน"
        : "QR นี้ไม่ใช่ QR ประตูห้องของ AIR Lab"
    );
  }

  function rescan() {
    setScanError(null);
    setScanKey((k) => k + 1);
  }

  async function handleLog(action: AccessLogAction) {
    if (!userId || !roomId) return;
    setSubmitting(action);
    setError(null);
    setResult(null);
    setLeftover(null);
    try {
      const { matchedBooking } = await logEntry(userId, roomId, action);
      setResult({ roomId, action, matchedBooking, at: new Date().toISOString() });
      if (action === "out") {
        // Equipment stays in the lab, so leaving with something still marked
        // "in use" almost always means the user forgot to finish it.
        listMyInUseAssets(userId)
          .then((assets) => {
            if (assets.length > 0) setLeftover({ assets, finishing: false, failed: null });
          })
          .catch((err) => console.error("listMyInUseAssets", err));
      }
    } catch (err) {
      console.error("logEntry", err);
      setError("บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setSubmitting(null);
    }
  }

  async function finishAll() {
    if (!userId || !leftover) return;
    setLeftover({ ...leftover, finishing: true });
    const failed = await finishAssets(leftover.assets, userId);
    setLeftover({ assets: leftover.assets, finishing: false, failed });
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">บันทึกเข้า-ออกห้อง</h1>
          <p className="mt-1 text-sm text-muted">สแกน QR ที่ประตูห้อง แล้วกดปุ่มเดียว</p>
        </div>
        <Link href="/dashboard" className="text-sm text-muted underline hover:text-foreground">
          กลับหน้าหลัก
        </Link>
      </div>

      {logsError && <Card className="border-warning/30 bg-warning/5 text-sm text-warning">{logsError}</Card>}

      {roomId === null ? (
        <>
          {roomsImIn.length > 0 && (
            <Card className="flex flex-col gap-3 border-success/30 bg-success/5">
              <p className="text-sm font-medium text-foreground">คุณยังอยู่ในห้อง</p>
              {roomsImIn.map((log) => (
                <div key={log.roomId} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-foreground">
                    {roomName(log.roomId)} <span className="text-muted">(เข้า {formatTime(log.timestamp)})</span>
                  </span>
                  <Button variant="secondary" onClick={() => chooseRoom(log.roomId)}>
                    บันทึกออก
                  </Button>
                </div>
              ))}
            </Card>
          )}

          <section className="flex flex-col gap-3">
            <h2 className="text-center text-base font-medium text-foreground">สแกน QR ที่ประตูห้อง</h2>
            {scanError ? (
              <Card className="flex flex-col gap-2 border-danger/30 bg-danger/10">
                <span className="text-sm text-danger">{scanError}</span>
                <button type="button" onClick={rescan} className="self-start text-sm text-danger underline">
                  สแกนใหม่
                </button>
              </Card>
            ) : (
              <QrCameraScanner
                key={scanKey}
                onDecode={handleDecode}
                hint="วาง QR ที่ติดหน้าห้องให้อยู่ในกรอบ"
                returnPath="/access-log"
              />
            )}
          </section>

          <Card className="flex flex-col gap-3">
            <p className="text-sm font-medium text-foreground">หรือเลือกห้องเอง</p>
            {rooms === null ? (
              <p className="text-sm text-muted">กำลังโหลด...</p>
            ) : rooms.length === 0 ? (
              <p className="text-sm text-muted">ไม่พบข้อมูลห้อง</p>
            ) : (
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {rooms.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => chooseRoom(r.id)}
                    className="flex items-center justify-between gap-2 rounded-xl border border-border bg-background px-4 py-3 text-left text-sm text-foreground hover:border-primary"
                  >
                    {r.name}
                    {latestByRoom.get(r.id)?.action === "in" && <Badge tone="success">อยู่ในห้อง</Badge>}
                  </button>
                ))}
              </div>
            )}
          </Card>

          {isStaff && rooms && rooms.length > 0 && (
            <Card className="flex flex-col gap-2">
              <p className="text-sm font-medium text-foreground">ใครอยู่ในห้องตอนนี้ (เจ้าหน้าที่)</p>
              <div className="flex flex-wrap gap-3 text-sm">
                {rooms.map((r) => (
                  <Link key={r.id} href={`/access-log/room/${r.id}`} className="text-primary underline">
                    {r.name}
                  </Link>
                ))}
              </div>
            </Card>
          )}
        </>
      ) : unknownRoom ? (
        <Card className="flex flex-col gap-2 border-danger/30 bg-danger/10">
          <span className="text-sm text-danger">ไม่พบห้องนี้ในระบบ (QR อาจเก่าหรือห้องถูกลบไปแล้ว)</span>
          <button type="button" onClick={() => chooseRoom(null)} className="self-start text-sm text-danger underline">
            เลือกห้องใหม่
          </button>
        </Card>
      ) : (
        <Card className="flex flex-col gap-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs text-muted">ห้อง</p>
              <p className="text-xl font-semibold text-foreground">{room?.name ?? "กำลังโหลด..."}</p>
            </div>
            <button
              type="button"
              onClick={() => chooseRoom(null)}
              className="text-sm text-muted underline hover:text-foreground"
            >
              เปลี่ยนห้อง
            </button>
          </div>

          <p className="text-sm text-foreground">
            {!statusReady
              ? "กำลังโหลดสถานะ..."
              : isInside && latestHere
                ? `คุณอยู่ในห้องนี้ตั้งแต่ ${formatTime(latestHere.timestamp)}`
                : "คุณยังไม่ได้อยู่ในห้องนี้"}
          </p>

          <Button
            className="py-4! text-base!"
            disabled={!statusReady || !room || submitting !== null}
            onClick={() => handleLog(nextAction)}
          >
            {submitting ? "กำลังบันทึก..." : nextAction === "in" ? "บันทึกเข้าห้อง" : "บันทึกออกจากห้อง"}
          </Button>

          <button
            type="button"
            disabled={!statusReady || !room || submitting !== null}
            onClick={() => handleLog(nextAction === "in" ? "out" : "in")}
            className="self-center text-xs text-muted underline hover:text-foreground disabled:opacity-50"
          >
            สถานะไม่ถูกต้อง? บันทึก{nextAction === "in" ? "ออก" : "เข้า"}แทน
          </button>
        </Card>
      )}

      {error && <Card className="border-danger/30 bg-danger/5 text-sm text-danger">{error}</Card>}

      {result && result.roomId === roomId && (
        <Card className={result.matchedBooking ? "border-success/30 bg-success/5" : "border-warning/30 bg-warning/5"}>
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-foreground">
              บันทึก{result.action === "in" ? "เข้า" : "ออกจาก"}ห้อง {roomName(result.roomId)} แล้ว เวลา{" "}
              {formatTime(result.at)}
            </p>
            {result.matchedBooking ? (
              <Badge tone="success" className="w-fit">ตรงกับการจอง</Badge>
            ) : (
              <div className="flex flex-col gap-1">
                <Badge tone="warning" className="w-fit">ไม่พบการจองที่ตรงกัน</Badge>
                {result.action === "in" && !isStaff && (
                  <p className="text-sm text-muted">ไม่พบการจองในช่วงเวลานี้ ระบบแจ้งเจ้าหน้าที่ทาง LINE แล้ว</p>
                )}
              </div>
            )}
          </div>
        </Card>
      )}

      {leftover && result?.action === "out" && result.roomId === roomId && (
        <Card
          className={
            leftover.failed?.length === 0
              ? "flex flex-col gap-3 border-success/30 bg-success/5"
              : "flex flex-col gap-3 border-warning/30 bg-warning/5"
          }
        >
          {leftover.failed?.length === 0 ? (
            <p className="text-sm font-medium text-success">
              บันทึกใช้งานเสร็จแล้วทั้งหมด {leftover.assets.length} ชิ้น ✅
            </p>
          ) : (
            <>
              <p className="text-sm font-medium text-foreground">
                คุณยังมีอุปกรณ์ที่กำลังใช้งานอยู่ {leftover.assets.length} ชิ้น
              </p>
              <ul className="list-disc pl-5 text-sm text-foreground">
                {leftover.assets.map((a) => (
                  <li key={a.id}>{a.name}</li>
                ))}
              </ul>
              {leftover.failed && leftover.failed.length > 0 && (
                <p className="text-sm text-danger">
                  บันทึกไม่สำเร็จ: {leftover.failed.join(", ")} ลองอีกครั้ง หรือสแกน QR ที่อุปกรณ์
                </p>
              )}
              <Button className="py-3!" disabled={leftover.finishing} onClick={finishAll}>
                {leftover.finishing ? "กำลังบันทึก..." : "ใช้งานเสร็จทั้งหมด"}
              </Button>
              <p className="text-xs text-muted">ถ้ามีเพื่อนจะใช้ต่อ ให้กดใช้งานเสร็จก่อน แล้วให้เพื่อนสแกน QR ที่อุปกรณ์เพื่อขอใช้งานต่อ</p>
            </>
          )}
        </Card>
      )}
    </div>
  );
}

export default function AccessLogPage() {
  return (
    <RequireAuth>
      <AppShell>
        <Suspense fallback={<p className="p-6 text-center text-sm text-muted">กำลังโหลด...</p>}>
          <AccessLogContent />
        </Suspense>
      </AppShell>
    </RequireAuth>
  );
}
