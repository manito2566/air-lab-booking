"use client";

import { addWeeks, format } from "date-fns";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label, Select, Textarea } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import {
  BOOKING_TYPE_LABELS,
  STAFF_BOOKING_TYPES,
  STUDENT_BOOKING_TYPES,
  createBooking,
} from "@/lib/bookings/api";
import { listRooms } from "@/lib/bookings/rooms";
import type { BookingType, Room } from "@/lib/types";

function todayStr() {
  return format(new Date(), "yyyy-MM-dd");
}

function NewBookingForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { appUser } = useAuth();
  const isApprover = appUser?.role === "staff" || appUser?.role === "instructor";
  const allowedTypes = isApprover ? STAFF_BOOKING_TYPES : STUDENT_BOOKING_TYPES;

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);

  const [roomId, setRoomId] = useState(searchParams.get("roomId") ?? "");
  const [type, setType] = useState<BookingType>(allowedTypes[0]);
  const [date, setDate] = useState(searchParams.get("date") ?? todayStr());
  const [startTime, setStartTime] = useState("09:00");
  const [endTime, setEndTime] = useState("10:00");
  const [note, setNote] = useState("");
  const [weeks, setWeeks] = useState(1);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resultMessage, setResultMessage] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const list = await listRooms();
        setRooms(list);
        setRoomId((current) => current || list[0]?.id || "");
      } finally {
        setRoomsLoading(false);
      }
    })();
  }, []);

  const isRecurringClass = type === "class";

  const occurrences = useMemo(() => {
    if (!date || !startTime || !endTime) return [];
    const count = isRecurringClass ? Math.max(1, Math.min(weeks, 16)) : 1;
    const baseStart = new Date(`${date}T${startTime}:00`);
    const baseEnd = new Date(`${date}T${endTime}:00`);
    return Array.from({ length: count }, (_, i) => ({
      start: addWeeks(baseStart, i),
      end: addWeeks(baseEnd, i),
    }));
  }, [date, startTime, endTime, isRecurringClass, weeks]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!appUser) return;
    setError(null);
    setResultMessage(null);

    if (!roomId) {
      setError("กรุณาเลือกห้อง");
      return;
    }
    if (occurrences.length === 0) {
      setError("กรุณากรอกวันและเวลาให้ถูกต้อง");
      return;
    }

    setSubmitting(true);
    const failures: string[] = [];
    let successCount = 0;
    try {
      for (const occurrence of occurrences) {
        try {
          await createBooking({
            roomId,
            userId: appUser.id,
            userRole: appUser.role,
            type,
            start: occurrence.start,
            end: occurrence.end,
            note,
          });
          successCount += 1;
        } catch (err) {
          failures.push(
            `${format(occurrence.start, "d MMM yyyy HH:mm")}: ${
              err instanceof Error ? err.message : "สร้างการจองไม่สำเร็จ"
            }`,
          );
        }
      }

      if (failures.length === 0) {
        router.push(`/bookings?roomId=${roomId}&date=${date}`);
        return;
      }

      setResultMessage(
        `สร้างการจองสำเร็จ ${successCount}/${occurrences.length} รายการ\nรายการที่ไม่สำเร็จ:\n${failures.join("\n")}`,
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <RequireAuth>
      <AppShell>
        <div className="mx-auto flex max-w-xl flex-col gap-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-foreground">สร้างการจองห้อง</h1>
              <p className="mt-1 text-sm text-muted">กรอกรายละเอียดเพื่อจองห้องปฏิบัติการ</p>
            </div>
            <Link href="/bookings" className="text-sm text-muted hover:text-foreground">
              ย้อนกลับ
            </Link>
          </div>

          {roomsLoading && <p className="py-8 text-center text-sm text-muted">กำลังโหลดรายการห้อง...</p>}

          {!roomsLoading && rooms.length === 0 && (
            <Card className="text-center text-sm text-muted">
              ยังไม่มีห้องในระบบ ไม่สามารถสร้างการจองได้ในขณะนี้
            </Card>
          )}

          {!roomsLoading && rooms.length > 0 && (
            <Card>
              <form onSubmit={handleSubmit} className="flex flex-col gap-4">
                <Label>
                  ห้อง
                  <Select value={roomId} onChange={(e) => setRoomId(e.target.value)}>
                    {rooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.name}
                      </option>
                    ))}
                  </Select>
                </Label>

                <Label>
                  ประเภทการจอง
                  <Select value={type} onChange={(e) => setType(e.target.value as BookingType)}>
                    {allowedTypes.map((t) => (
                      <option key={t} value={t}>
                        {BOOKING_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </Select>
                </Label>

                <Label>
                  วันที่{isRecurringClass ? " (สัปดาห์แรก)" : ""}
                  <Input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </Label>

                <div className="flex gap-3">
                  <Label className="flex-1">
                    เวลาเริ่ม
                    <Input
                      type="time"
                      required
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </Label>
                  <Label className="flex-1">
                    เวลาสิ้นสุด
                    <Input
                      type="time"
                      required
                      value={endTime}
                      onChange={(e) => setEndTime(e.target.value)}
                    />
                  </Label>
                </div>

                {isRecurringClass && (
                  <Label>
                    จำนวนสัปดาห์ (จองซ้ำทุกสัปดาห์)
                    <Input
                      type="number"
                      min={1}
                      max={16}
                      value={weeks}
                      onChange={(e) => setWeeks(Number(e.target.value) || 1)}
                    />
                  </Label>
                )}

                <Label>
                  หมายเหตุ (ถ้ามี)
                  <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
                </Label>

                {error && <p className="text-sm text-danger">{error}</p>}
                {resultMessage && (
                  <p className="whitespace-pre-line text-sm text-muted">{resultMessage}</p>
                )}

                <div className="flex justify-end gap-3 pt-1">
                  <Link href="/bookings">
                    <Button type="button" variant="secondary">
                      ยกเลิก
                    </Button>
                  </Link>
                  <Button type="submit" disabled={submitting}>
                    {submitting ? "กำลังบันทึก..." : "ยืนยันการจอง"}
                  </Button>
                </div>
              </form>
            </Card>
          )}
        </div>
      </AppShell>
    </RequireAuth>
  );
}

export default function NewBookingPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <p className="py-8 text-center text-sm text-muted">กำลังโหลด...</p>
        </AppShell>
      }
    >
      <NewBookingForm />
    </Suspense>
  );
}
