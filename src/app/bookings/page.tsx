"use client";

import { format } from "date-fns";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Input, Label, Select } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import {
  BOOKING_STATUS_LABELS,
  BOOKING_TYPE_LABELS,
  cancelBooking,
  getUsersByIds,
  listBookingsForRoomAndDate,
  updateBookingStatus,
} from "@/lib/bookings/api";
import { listRooms } from "@/lib/bookings/rooms";
import type { AppUser, Booking, Room } from "@/lib/types";

function todayStr() {
  return format(new Date(), "yyyy-MM-dd");
}

function statusBadgeTone(status: Booking["status"]): "neutral" | "success" | "warning" | "danger" {
  switch (status) {
    case "approved":
      return "success";
    case "pending_approval":
      return "warning";
    case "rejected":
    case "cancelled":
    case "no_show":
      return "danger";
    default:
      return "neutral";
  }
}

function BookingsView() {
  const { appUser } = useAuth();
  const searchParams = useSearchParams();
  const isApprover = appUser?.role === "staff" || appUser?.role === "instructor";

  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  const [selectedRoomId, setSelectedRoomId] = useState<string>(searchParams.get("roomId") ?? "");
  const [selectedDate, setSelectedDate] = useState<string>(searchParams.get("date") ?? todayStr());

  const [bookings, setBookings] = useState<Booking[]>([]);
  const [requesters, setRequesters] = useState<Record<string, AppUser>>({});
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionPendingId, setActionPendingId] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        setRoomsLoading(true);
        const list = await listRooms();
        setRooms(list);
        setSelectedRoomId((current) => current || list[0]?.id || "");
      } catch (err) {
        setRoomsError(err instanceof Error ? err.message : "โหลดรายการห้องไม่สำเร็จ");
      } finally {
        setRoomsLoading(false);
      }
    })();
  }, []);

  const reloadBookings = useCallback(async () => {
    if (!selectedRoomId) {
      setBookings([]);
      return;
    }
    try {
      setBookingsLoading(true);
      setBookingsError(null);
      const list = await listBookingsForRoomAndDate(selectedRoomId, new Date(`${selectedDate}T00:00:00`));
      setBookings(list);
      setRequesters(await getUsersByIds(list.map((b) => b.userId)));
    } catch (err) {
      setBookingsError(err instanceof Error ? err.message : "โหลดรายการจองไม่สำเร็จ");
    } finally {
      setBookingsLoading(false);
    }
  }, [selectedRoomId, selectedDate]);

  useEffect(() => {
    queueMicrotask(() => {
      reloadBookings();
    });
  }, [reloadBookings]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) ?? null,
    [rooms, selectedRoomId],
  );

  async function handleApprove(bookingId: string) {
    setActionError(null);
    setActionPendingId(bookingId);
    try {
      await updateBookingStatus(bookingId, "approved");
      await reloadBookings();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "อนุมัติการจองไม่สำเร็จ");
    } finally {
      setActionPendingId(null);
    }
  }

  async function handleReject(bookingId: string) {
    // The reason is sent to the requester via LINE; Cancel aborts the reject.
    const reason = window.prompt("เหตุผลที่ปฏิเสธ (ผู้ขอจะเห็นทาง LINE) เว้นว่างได้", "");
    if (reason === null) return;
    setActionError(null);
    setActionPendingId(bookingId);
    try {
      await updateBookingStatus(bookingId, "rejected", reason);
      await reloadBookings();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "ปฏิเสธการจองไม่สำเร็จ");
    } finally {
      setActionPendingId(null);
    }
  }

  async function handleCancel(bookingId: string) {
    setActionError(null);
    setActionPendingId(bookingId);
    try {
      await cancelBooking(bookingId);
      await reloadBookings();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "ยกเลิกการจองไม่สำเร็จ");
    } finally {
      setActionPendingId(null);
    }
  }

  return (
    <RequireAuth>
      <AppShell>
        <div className="flex flex-col gap-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-foreground">จองห้องปฏิบัติการ</h1>
              <p className="mt-1 text-sm text-muted">ดูตารางและจัดการการจองห้องปฏิบัติการ</p>
            </div>
            <Link href="/dashboard" className="text-sm text-muted hover:text-foreground">
              กลับหน้าแรก
            </Link>
          </div>

          {roomsLoading && <p className="py-8 text-center text-sm text-muted">กำลังโหลดรายการห้อง...</p>}
          {roomsError && <p className="text-sm text-danger">{roomsError}</p>}

          {!roomsLoading && !roomsError && rooms.length === 0 && (
            <Card className="text-center text-sm text-muted">
              ยังไม่มีห้องในระบบ กรุณาติดต่อเจ้าหน้าที่เพื่อเพิ่มห้องปฏิบัติการก่อนเริ่มจอง
            </Card>
          )}

          {rooms.length > 0 && (
            <>
              <Card className="flex flex-wrap items-end gap-4">
                <Label className="min-w-[10rem]">
                  ห้อง
                  <Select value={selectedRoomId} onChange={(e) => setSelectedRoomId(e.target.value)}>
                    {rooms.map((room) => (
                      <option key={room.id} value={room.id}>
                        {room.name}
                      </option>
                    ))}
                  </Select>
                </Label>
                <Label className="min-w-[10rem]">
                  วันที่
                  <Input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                  />
                </Label>
                <div className="flex flex-1 justify-end">
                  <Link href={`/bookings/new?roomId=${selectedRoomId}&date=${selectedDate}`}>
                    <Button>+ สร้างการจอง</Button>
                  </Link>
                </div>
              </Card>

              {selectedRoom?.description && (
                <p className="text-sm text-muted">{selectedRoom.description}</p>
              )}

              {actionError && <p className="text-sm text-danger">{actionError}</p>}
              {bookingsError && <p className="text-sm text-danger">{bookingsError}</p>}
              {bookingsLoading && (
                <p className="py-8 text-center text-sm text-muted">กำลังโหลดรายการจอง...</p>
              )}

              {!bookingsLoading && bookings.length === 0 && !bookingsError && (
                <Card className="text-center text-sm text-muted">ไม่มีการจองห้องนี้ในวันที่เลือก</Card>
              )}

              <div className="flex flex-col gap-3">
                {bookings.map((booking) => {
                  const requester = requesters[booking.userId];
                  const isOwner = booking.userId === appUser?.id;
                  const canCancel = isOwner || isApprover;
                  const canModerate = isApprover && booking.status === "pending_approval";
                  const isBusy = actionPendingId === booking.id;
                  return (
                    <Card key={booking.id} className="flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {format(new Date(booking.start), "HH:mm")} - {format(new Date(booking.end), "HH:mm")}
                        </span>
                        <Badge tone={statusBadgeTone(booking.status)}>
                          {BOOKING_STATUS_LABELS[booking.status]}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted">{BOOKING_TYPE_LABELS[booking.type]}</p>
                      <p className="text-sm text-muted">ผู้จอง: {requester?.name ?? "ไม่พบข้อมูลผู้ใช้"}</p>
                      {booking.note && <p className="text-sm text-muted">หมายเหตุ: {booking.note}</p>}
                      {booking.status === "rejected" && booking.rejectReason && (
                        <p className="text-sm text-danger">เหตุผลที่ปฏิเสธ: {booking.rejectReason}</p>
                      )}

                      {(canModerate || canCancel) && (
                        <div className="flex gap-2 pt-1">
                          {canModerate && (
                            <>
                              <Button
                                size="sm"
                                variant="primary"
                                disabled={isBusy}
                                onClick={() => handleApprove(booking.id)}
                              >
                                อนุมัติ
                              </Button>
                              <Button
                                size="sm"
                                variant="danger"
                                disabled={isBusy}
                                onClick={() => handleReject(booking.id)}
                              >
                                ปฏิเสธ
                              </Button>
                            </>
                          )}
                          {canCancel && booking.status !== "cancelled" && (
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={isBusy}
                              onClick={() => handleCancel(booking.id)}
                            >
                              ยกเลิกการจอง
                            </Button>
                          )}
                        </div>
                      )}
                    </Card>
                  );
                })}
              </div>
            </>
          )}
        </div>
      </AppShell>
    </RequireAuth>
  );
}

export default function BookingsPage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <p className="py-8 text-center text-sm text-muted">กำลังโหลด...</p>
        </AppShell>
      }
    >
      <BookingsView />
    </Suspense>
  );
}
