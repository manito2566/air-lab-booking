"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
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
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              ผู้ที่อยู่ในห้อง{room ? ` ${room.name}` : ""} ตอนนี้
            </h1>
            <p className="mt-1 text-sm text-muted">สถานะการเข้า-ออกของห้องนี้ในวันนี้</p>
          </div>
          <Link href="/access-log" className="text-sm text-muted underline hover:text-foreground">
            กลับ
          </Link>
        </div>

        <section className="flex flex-col gap-3">
          {inRoom.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted">ไม่มีผู้ใช้อยู่ในห้องขณะนี้</p>
          ) : (
            inRoom.map((log) => (
              <Card
                key={log.id}
                className={
                  !log.matchedBooking
                    ? "flex items-center justify-between gap-4 border-warning/30 bg-warning/5"
                    : "flex items-center justify-between gap-4"
                }
              >
                <div>
                  <p className="font-medium text-foreground">{log.userId}</p>
                  <p className="text-sm text-muted">เข้าเมื่อ {formatTime(log.timestamp)}</p>
                </div>
                {!log.matchedBooking && (
                  <Badge tone="warning">ไม่พบการจองที่ตรงกัน</Badge>
                )}
              </Card>
            ))
          )}
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-medium text-foreground">ประวัติวันนี้ทั้งหมด</h2>
          <Card className="p-0">
            {logs.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted">ยังไม่มีบันทึกวันนี้</p>
            ) : (
              <ul className="divide-y divide-border">
                {logs.map((log) => (
                  <li
                    key={log.id}
                    className={`flex items-center justify-between gap-4 p-4 text-sm ${
                      !log.matchedBooking ? "bg-warning/5" : ""
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-foreground">{log.userId}</span>
                      <Badge tone={log.action === "in" ? "primary" : "neutral"}>
                        {log.action === "in" ? "เข้า" : "ออก"}
                      </Badge>
                    </div>
                    <span className="text-muted">{formatTime(log.timestamp)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </section>
      </div>
    </AppShell>
  );
}

export function RoomAccessLogView({ roomId }: { roomId: string }) {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <RoomAccessLogContent roomId={roomId} />
    </RequireAuth>
  );
}
