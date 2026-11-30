"use client";

import { addWeeks, format } from "date-fns";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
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
      <main className="mx-auto flex max-w-xl flex-1 flex-col gap-6 p-6">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">สร้างการจองห้อง</h1>
          <Link href="/bookings" className="text-sm text-gray-500 underline">
            ย้อนกลับ
          </Link>
        </header>

        {roomsLoading && <p className="text-sm text-gray-500">กำลังโหลดรายการห้อง...</p>}

        {!roomsLoading && rooms.length === 0 && (
          <div className="rounded-md border border-dashed p-4 text-sm text-gray-500">
            ยังไม่มีห้องในระบบ ไม่สามารถสร้างการจองได้ในขณะนี้
          </div>
        )}

        {!roomsLoading && rooms.length > 0 && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-600">ห้อง</span>
              <select
                className="rounded-md border px-3 py-2 text-sm"
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
              >
                {rooms.map((room) => (
                  <option key={room.id} value={room.id}>
                    {room.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-600">ประเภทการจอง</span>
              <select
                className="rounded-md border px-3 py-2 text-sm"
                value={type}
                onChange={(e) => setType(e.target.value as BookingType)}
              >
                {allowedTypes.map((t) => (
                  <option key={t} value={t}>
                    {BOOKING_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-600">วันที่{isRecurringClass ? " (สัปดาห์แรก)" : ""}</span>
              <input
                type="date"
                required
                className="rounded-md border px-3 py-2 text-sm"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </label>

            <div className="flex gap-3">
              <label className="flex flex-1 flex-col gap-1 text-sm">
                <span className="text-gray-600">เวลาเริ่ม</span>
                <input
                  type="time"
                  required
                  className="rounded-md border px-3 py-2 text-sm"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-sm">
                <span className="text-gray-600">เวลาสิ้นสุด</span>
                <input
                  type="time"
                  required
                  className="rounded-md border px-3 py-2 text-sm"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </label>
            </div>

            {isRecurringClass && (
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-gray-600">จำนวนสัปดาห์ (จองซ้ำทุกสัปดาห์)</span>
                <input
                  type="number"
                  min={1}
                  max={16}
                  className="rounded-md border px-3 py-2 text-sm"
                  value={weeks}
                  onChange={(e) => setWeeks(Number(e.target.value) || 1)}
                />
              </label>
            )}

            <label className="flex flex-col gap-1 text-sm">
              <span className="text-gray-600">หมายเหตุ (ถ้ามี)</span>
              <textarea
                className="rounded-md border px-3 py-2 text-sm"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </label>

            {error && <p className="text-sm text-red-600">{error}</p>}
            {resultMessage && (
              <p className="whitespace-pre-line text-sm text-gray-700">{resultMessage}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
            >
              {submitting ? "กำลังบันทึก..." : "ยืนยันการจอง"}
            </button>
          </form>
        )}
      </main>
    </RequireAuth>
  );
}

export default function NewBookingPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-gray-500">กำลังโหลด...</p>}>
      <NewBookingForm />
    </Suspense>
  );
}
