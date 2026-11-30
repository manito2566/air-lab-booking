"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import {
  createRoom,
  defaultOpenHours,
  deleteRoom,
  DAY_KEYS,
  DAY_LABELS,
  listRooms,
  updateRoom,
  type RoomInput,
} from "@/lib/admin/rooms";
import type { Room, RoomOpenHours } from "@/lib/types";

function emptyForm(): RoomInput {
  return { name: "", description: "", openHours: defaultOpenHours() };
}

function RoomOpenHoursEditor({
  openHours,
  onChange,
}: {
  openHours: RoomOpenHours;
  onChange: (next: RoomOpenHours) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-sm font-medium">เวลาเปิด-ปิด</span>
      {DAY_KEYS.map((day) => {
        const hours = openHours[day];
        const isOpen = hours !== null;
        return (
          <div key={day} className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex w-28 items-center gap-2">
              <input
                type="checkbox"
                checked={isOpen}
                onChange={(e) =>
                  onChange({
                    ...openHours,
                    [day]: e.target.checked ? { open: "09:00", close: "17:00" } : null,
                  })
                }
              />
              {DAY_LABELS[day]}
            </label>
            <input
              type="time"
              value={hours?.open ?? ""}
              disabled={!isOpen}
              onChange={(e) =>
                onChange({
                  ...openHours,
                  [day]: { open: e.target.value, close: hours?.close ?? "17:00" },
                })
              }
              className="rounded-md border px-2 py-1 disabled:bg-gray-100"
            />
            <span>ถึง</span>
            <input
              type="time"
              value={hours?.close ?? ""}
              disabled={!isOpen}
              onChange={(e) =>
                onChange({
                  ...openHours,
                  [day]: { open: hours?.open ?? "09:00", close: e.target.value },
                })
              }
              className="rounded-md border px-2 py-1 disabled:bg-gray-100"
            />
          </div>
        );
      })}
    </div>
  );
}

function RoomFormCard({
  title,
  form,
  onChange,
  onSubmit,
  onCancel,
  submitLabel,
}: {
  title: string;
  form: RoomInput;
  onChange: (next: RoomInput) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  submitLabel: string;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-md border p-4">
      <h2 className="text-sm font-semibold">{title}</h2>
      <label className="flex flex-col gap-1 text-sm">
        ชื่อห้อง
        <input
          type="text"
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
          className="rounded-md border px-3 py-2"
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        คำอธิบาย (ถ้ามี)
        <input
          type="text"
          value={form.description ?? ""}
          onChange={(e) => onChange({ ...form, description: e.target.value })}
          className="rounded-md border px-3 py-2"
        />
      </label>
      <RoomOpenHoursEditor
        openHours={form.openHours}
        onChange={(next) => onChange({ ...form, openHours: next })}
      />
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={!form.name.trim()}
          className="rounded-md bg-gray-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          {submitLabel}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className="text-sm text-gray-500 underline">
            ยกเลิก
          </button>
        )}
      </div>
    </div>
  );
}

function AdminRoomsContent() {
  const [rooms, setRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState<RoomInput>(emptyForm());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<RoomInput>(emptyForm());

  async function refresh() {
    setLoading(true);
    try {
      setRooms(await listRooms());
      setError(null);
    } catch {
      setError("โหลดข้อมูลห้องไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => {
      refresh();
    });
  }, []);

  async function handleCreate() {
    try {
      await createRoom(createForm);
      setShowCreate(false);
      setCreateForm(emptyForm());
      await refresh();
    } catch {
      setError("สร้างห้องไม่สำเร็จ");
    }
  }

  function startEdit(room: Room) {
    setEditingId(room.id);
    setEditForm({ name: room.name, description: room.description ?? "", openHours: room.openHours });
  }

  async function handleUpdate() {
    if (!editingId) return;
    try {
      await updateRoom(editingId, editForm);
      setEditingId(null);
      await refresh();
    } catch {
      setError("บันทึกการแก้ไขไม่สำเร็จ");
    }
  }

  async function handleDelete(roomId: string) {
    if (!confirm("ยืนยันการลบห้องนี้?")) return;
    try {
      await deleteRoom(roomId);
      await refresh();
    } catch {
      setError("ลบห้องไม่สำเร็จ");
    }
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">จัดการห้องปฏิบัติการ</h1>
        <Link href="/admin" className="text-sm text-gray-500 underline">
          กลับ
        </Link>
      </header>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {!showCreate && editingId === null && (
        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="self-start rounded-md border px-4 py-2 text-sm font-medium hover:bg-gray-50"
        >
          + เพิ่มห้องใหม่
        </button>
      )}

      {showCreate && (
        <RoomFormCard
          title="เพิ่มห้องใหม่"
          form={createForm}
          onChange={setCreateForm}
          onSubmit={handleCreate}
          onCancel={() => {
            setShowCreate(false);
            setCreateForm(emptyForm());
          }}
          submitLabel="สร้างห้อง"
        />
      )}

      {loading ? (
        <p className="text-sm text-gray-500">กำลังโหลด...</p>
      ) : rooms.length === 0 ? (
        <p className="text-sm text-gray-500">ยังไม่มีห้องในระบบ</p>
      ) : (
        <div className="flex flex-col gap-3">
          {rooms.map((room) =>
            editingId === room.id ? (
              <RoomFormCard
                key={room.id}
                title={`แก้ไข: ${room.name}`}
                form={editForm}
                onChange={setEditForm}
                onSubmit={handleUpdate}
                onCancel={() => setEditingId(null)}
                submitLabel="บันทึก"
              />
            ) : (
              <div key={room.id} className="flex items-center justify-between rounded-md border p-4">
                <div>
                  <p className="text-sm font-medium">{room.name}</p>
                  {room.description && <p className="text-xs text-gray-500">{room.description}</p>}
                </div>
                <div className="flex gap-3 text-sm">
                  <button type="button" onClick={() => startEdit(room)} className="underline">
                    แก้ไข
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(room.id)}
                    className="text-red-600 underline"
                  >
                    ลบ
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      )}
    </main>
  );
}

export default function AdminRoomsPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <AdminRoomsContent />
    </RequireAuth>
  );
}
