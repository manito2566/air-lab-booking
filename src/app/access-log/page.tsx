"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RequireAuth } from "@/components/RequireAuth";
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
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">บันทึกเข้า-ออกห้อง</h1>
        <Link href="/dashboard" className="text-sm text-gray-500 underline">
          กลับหน้าหลัก
        </Link>
      </header>

      <div className="rounded-md border p-4">
        <label
          htmlFor="room"
          className="mb-2 block text-sm font-medium text-gray-700"
        >
          เลือกห้อง
        </label>
        {rooms.length === 0 ? (
          <p className="text-sm text-gray-500">ไม่พบข้อมูลห้อง</p>
        ) : (
          <select
            id="room"
            value={roomId}
            onChange={(e) => {
              setRoomId(e.target.value);
              setResult(null);
              setError(null);
            }}
            className="w-full rounded-md border px-3 py-2 text-sm"
          >
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>
                {room.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          disabled={!roomId || submitting !== null}
          onClick={() => handleLog("in")}
          className="rounded-md bg-black px-4 py-3 text-sm font-medium text-white disabled:opacity-50"
        >
          {submitting === "in" ? "กำลังบันทึก..." : "สแกนเข้า"}
        </button>
        <button
          type="button"
          disabled={!roomId || submitting !== null}
          onClick={() => handleLog("out")}
          className="rounded-md border px-4 py-3 text-sm font-medium disabled:opacity-50"
        >
          {submitting === "out" ? "กำลังบันทึก..." : "สแกนออก"}
        </button>
      </div>

      {error && (
        <div className="rounded-md border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {result && (
        <div
          className={`rounded-md border p-4 text-sm ${
            result.matchedBooking
              ? "border-green-300 bg-green-50 text-green-700"
              : "border-yellow-300 bg-yellow-50 text-yellow-800"
          }`}
        >
          <p className="font-medium">
            บันทึก{result.action === "in" ? "เข้า" : "ออก"}ห้อง{" "}
            {result.roomName} เรียบร้อยแล้ว
          </p>
          {!result.matchedBooking && (
            <p className="mt-1">
              ⚠️ ไม่พบการจองที่ตรงกับช่วงเวลานี้ — เจ้าหน้าที่จะได้รับการแจ้งเตือน
            </p>
          )}
        </div>
      )}
    </main>
  );
}

export default function AccessLogPage() {
  return (
    <RequireAuth>
      <AccessLogForm />
    </RequireAuth>
  );
}
