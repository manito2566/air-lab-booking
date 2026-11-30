"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { RequireAuth } from "@/components/RequireAuth";
import {
  currentlyIn,
  subscribeRooms,
  subscribeTodayAccessLogsForRoom,
} from "@/lib/access-log/api";
import type { AccessLog, Room } from "@/lib/types";

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("th-TH", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function RoomAccessLogContent({ roomId }: { roomId: string }) {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [logs, setLogs] = useState<AccessLog[]>([]);

  useEffect(() => subscribeRooms(setRooms), []);
  useEffect(
    () => subscribeTodayAccessLogsForRoom(roomId, setLogs),
    [roomId],
  );

  const room = rooms.find((r) => r.id === roomId);
  const inRoom = currentlyIn(logs);

  return (
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">
          ผู้ที่อยู่ในห้อง{room ? ` ${room.name}` : ""} ตอนนี้
        </h1>
        <Link href="/access-log" className="text-sm text-gray-500 underline">
          กลับ
        </Link>
      </header>

      <section className="rounded-md border">
        {inRoom.length === 0 ? (
          <p className="p-4 text-sm text-gray-500">ไม่มีผู้ใช้อยู่ในห้องขณะนี้</p>
        ) : (
          <ul className="divide-y">
            {inRoom.map((log) => (
              <li
                key={log.id}
                className={`flex items-center justify-between p-4 text-sm ${
                  !log.matchedBooking ? "bg-yellow-50" : ""
                }`}
              >
                <div>
                  <p className="font-medium">{log.userId}</p>
                  <p className="text-gray-500">
                    เข้าเมื่อ {formatTime(log.timestamp)}
                  </p>
                </div>
                {!log.matchedBooking && (
                  <span className="rounded-full border border-yellow-400 bg-yellow-100 px-2 py-1 text-xs font-medium text-yellow-800">
                    ไม่พบการจองที่ตรงกัน
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-sm font-medium text-gray-700">
          ประวัติวันนี้ทั้งหมด
        </h2>
        <div className="rounded-md border">
          {logs.length === 0 ? (
            <p className="p-4 text-sm text-gray-500">ยังไม่มีบันทึกวันนี้</p>
          ) : (
            <ul className="divide-y">
              {logs.map((log) => (
                <li
                  key={log.id}
                  className={`flex items-center justify-between p-3 text-sm ${
                    !log.matchedBooking ? "bg-yellow-50" : ""
                  }`}
                >
                  <span>
                    {log.userId} — {log.action === "in" ? "เข้า" : "ออก"}
                  </span>
                  <span className="text-gray-500">
                    {formatTime(log.timestamp)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </main>
  );
}

export function RoomAccessLogView({ roomId }: { roomId: string }) {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <RoomAccessLogContent roomId={roomId} />
    </RequireAuth>
  );
}
