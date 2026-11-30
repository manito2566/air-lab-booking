"use client";

import { format } from "date-fns";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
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
    setActionError(null);
    setActionPendingId(bookingId);
    try {
      await updateBookingStatus(bookingId, "rejected");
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
      <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">จองห้องปฏิบัติการ</h1>
          <Link href="/dashboard" className="text-sm text-gray-500 underline">
            กลับหน้าแรก
          </Link>
        </header>

        {roomsLoading && <p className="text-sm text-gray-500">กำลังโหลดรายการห้อง...</p>}
        {roomsError && <p className="text-sm text-red-600">{roomsError}</p>}

        {!roomsLoading && !roomsError && rooms.length === 0 && (
          <div className="rounded-md border border-dashed p-4 text-sm text-gray-500">
            ยังไม่มีห้องในระบบ กรุณาติดต่อเจ้าหน้าที่เพื่อเพิ่มห้องปฏิบัติการก่อนเริ่มจอง
          </div>
        )}

        {rooms.length > 0 && (
          <>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-gray-600">ห้อง</span>
                <select
                  className="rounded-md border px-3 py-2 text-sm"
                  value={selectedRoomId}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                >
                  {rooms.map((room) => (
                    <option key={room.id} value={room.id}>
                      {room.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-sm">
                <span className="text-gray-600">วันที่</span>
                <input
                  type="date"
                  className="rounded-md border px-3 py-2 text-sm"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
              </label>
              <div className="flex flex-1 items-end justify-end">
                <Link
                  href={`/bookings/new?roomId=${selectedRoomId}&date=${selectedDate}`}
                  className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white"
                >
                  + สร้างการจอง
                </Link>
              </div>
            </div>

            {selectedRoom?.description && (
              <p className="text-sm text-gray-500">{selectedRoom.description}</p>
            )}

            {actionError && <p className="text-sm text-red-600">{actionError}</p>}
            {bookingsError && <p className="text-sm text-red-600">{bookingsError}</p>}
            {bookingsLoading && <p className="text-sm text-gray-500">กำลังโหลดรายการจอง...</p>}

            {!bookingsLoading && bookings.length === 0 && !bookingsError && (
              <div className="rounded-md border border-dashed p-4 text-sm text-gray-500">
                ไม่มีการจองห้องนี้ในวันที่เลือก
              </div>
            )}

            <ul className="flex flex-col gap-3">
              {bookings.map((booking) => {
                const requester = requesters[booking.userId];
                const isOwner = booking.userId === appUser?.id;
                const canCancel = isOwner || isApprover;
                const canModerate = isApprover && booking.status === "pending_approval";
                const isBusy = actionPendingId === booking.id;
                return (
                  <li key={booking.id} className="flex flex-col gap-2 rounded-md border p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium">
                        {format(new Date(booking.start), "HH:mm")} - {format(new Date(booking.end), "HH:mm")}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-xs font-medium ${statusBadgeClass(booking.status)}`}
                      >
                        {BOOKING_STATUS_LABELS[booking.status]}
                      </span>
                    </div>
                    <p className="text-sm text-gray-600">{BOOKING_TYPE_LABELS[booking.type]}</p>
                    <p className="text-sm text-gray-500">
                      ผู้จอง: {requester?.name ?? "ไม่พบข้อมูลผู้ใช้"}
                    </p>
                    {booking.note && <p className="text-sm text-gray-500">หมายเหตุ: {booking.note}</p>}

                    {(canModerate || canCancel) && (
                      <div className="flex gap-2 pt-1">
                        {canModerate && (
                          <>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleApprove(booking.id)}
                              className="rounded-md border border-green-600 px-3 py-1 text-xs font-medium text-green-700 disabled:opacity-50"
                            >
                              อนุมัติ
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleReject(booking.id)}
                              className="rounded-md border border-red-600 px-3 py-1 text-xs font-medium text-red-700 disabled:opacity-50"
                            >
                              ปฏิเสธ
                            </button>
                          </>
                        )}
                        {canCancel && booking.status !== "cancelled" && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleCancel(booking.id)}
                            className="rounded-md border px-3 py-1 text-xs font-medium text-gray-600 disabled:opacity-50"
                          >
                            ยกเลิกการจอง
                          </button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </main>
    </RequireAuth>
  );
}

export default function BookingsPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-gray-500">กำลังโหลด...</p>}>
      <BookingsView />
    </Suspense>
  );
}

function statusBadgeClass(status: Booking["status"]): string {
  switch (status) {
    case "approved":
      return "bg-green-100 text-green-700";
    case "pending_approval":
      return "bg-yellow-100 text-yellow-700";
    case "rejected":
    case "cancelled":
      return "bg-gray-100 text-gray-500";
    default:
      return "bg-blue-100 text-blue-700";
  }
}
