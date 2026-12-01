"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Label, Select } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { logEntry, subscribeRooms } from "@/lib/access-log/api";
import type { AccessLogAction } from "@/lib/types";
import type { Room } from "@/lib/types";

function AccessLogForm() {
  const { appUser } = useAuth();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomId, setRoomId] = useState<string>("");
  const [submitting, setSubmitting] = useState<AccessLogAction | null>(null);
  const [result, setResult] = useState<
    | { action: AccessLogAction; matchedBooking: boolean; roomName: string }
    | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeRooms((list) => {
      setRooms(list);
      setRoomId((current) => current || list[0]?.id || "");
    });
    return unsubscribe;
  }, []);

  const handleLog = async (action: AccessLogAction) => {
    if (!appUser || !roomId) return;
    setSubmitting(action);
    setError(null);
    try {
      const { matchedBooking } = await logEntry(appUser.id, roomId, action);
      const roomName = rooms.find((r) => r.id === roomId)?.name ?? roomId;
      setResult({ action, matchedBooking, roomName });
    } catch {
      setError("บันทึกไม่สำเร็จ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">บันทึกเข้า-ออกห้อง</h1>
          <p className="mt-1 text-sm text-muted">สแกนเข้า/ออกเมื่อเริ่มและเลิกใช้ห้องปฏิบัติการ</p>
        </div>
        <Link href="/dashboard" className="text-sm text-muted underline hover:text-foreground">
          กลับหน้าหลัก
        </Link>
      </div>

      <Card className="flex flex-col gap-4">
        <Label htmlFor="room">
          เลือกห้อง
          {rooms.length === 0 ? (
            <p className="mt-1 text-sm text-muted">ไม่พบข้อมูลห้อง</p>
          ) : (
            <Select
              id="room"
              value={roomId}
              onChange={(e) => {
                setRoomId(e.target.value);
                setResult(null);
                setError(null);
              }}
            >
              {rooms.map((room) => (
                <option key={room.id} value={room.id}>
                  {room.name}
                </option>
              ))}
            </Select>
          )}
        </Label>

        <div className="grid grid-cols-2 gap-3">
          <Button
            disabled={!roomId || submitting !== null}
            onClick={() => handleLog("in")}
          >
            {submitting === "in" ? "กำลังบันทึก..." : "สแกนเข้า"}
          </Button>
          <Button
            variant="secondary"
            disabled={!roomId || submitting !== null}
            onClick={() => handleLog("out")}
          >
            {submitting === "out" ? "กำลังบันทึก..." : "สแกนออก"}
          </Button>
        </div>
      </Card>

      {error && (
        <Card className="border-danger/30 bg-danger/5 text-sm text-danger">{error}</Card>
      )}

      {result && (
        <Card
          className={
            result.matchedBooking
              ? "border-success/30 bg-success/5"
              : "border-warning/30 bg-warning/5"
          }
        >
          <div className="flex flex-col gap-2">
            <p className="text-sm font-medium text-foreground">
              บันทึก{result.action === "in" ? "เข้า" : "ออก"}ห้อง {result.roomName} เรียบร้อยแล้ว
            </p>
            {result.matchedBooking ? (
              <Badge tone="success" className="w-fit">ตรงกับการจอง</Badge>
            ) : (
              <div className="flex flex-col gap-1">
                <Badge tone="warning" className="w-fit">ไม่พบการจองที่ตรงกัน</Badge>
                <p className="text-sm text-muted">
                  ⚠️ ไม่พบการจองที่ตรงกับช่วงเวลานี้ — เจ้าหน้าที่จะได้รับการแจ้งเตือน
                </p>
              </div>
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

export default function AccessLogPage() {
  return (
    <RequireAuth>
      <AppShell>
        <AccessLogForm />
      </AppShell>
    </RequireAuth>
  );
}
