"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AdminNav } from "@/components/admin/AdminNav";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label } from "@/components/ui/Input";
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
      <span className="text-sm font-medium text-foreground">เวลาเปิด-ปิด</span>
      <div className="flex flex-col gap-2 rounded-xl border border-border bg-background p-3">
        {DAY_KEYS.map((day) => {
          const hours = openHours[day];
          const isOpen = hours !== null;
          return (
            <div key={day} className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex w-28 items-center gap-2 text-foreground">
                <input
                  type="checkbox"
                  checked={isOpen}
                  onChange={(e) =>
                    onChange({
                      ...openHours,
                      [day]: e.target.checked ? { open: "09:00", close: "17:00" } : null,
                    })
                  }
                  className="h-4 w-4 rounded border-border accent-primary"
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
                className="rounded-xl border border-border bg-surface px-2 py-1.5 text-sm text-foreground outline-none focus:border-primary disabled:bg-accent-soft disabled:text-muted"
              />
              <span className="text-muted">ถึง</span>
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
                className="rounded-xl border border-border bg-surface px-2 py-1.5 text-sm text-foreground outline-none focus:border-primary disabled:bg-accent-soft disabled:text-muted"
              />
            </div>
          );
        })}
      </div>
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
    <Card className="flex flex-col gap-4">
      <h2 className="text-sm font-semibold text-foreground">{title}</h2>
      <Label>
        ชื่อห้อง
        <Input
          type="text"
          value={form.name}
          onChange={(e) => onChange({ ...form, name: e.target.value })}
        />
      </Label>
      <Label>
        คำอธิบาย (ถ้ามี)
        <Input
          type="text"
          value={form.description ?? ""}
          onChange={(e) => onChange({ ...form, description: e.target.value })}
        />
      </Label>
      <RoomOpenHoursEditor
        openHours={form.openHours}
        onChange={(next) => onChange({ ...form, openHours: next })}
      />
      <div className="flex gap-2">
        <Button type="button" onClick={onSubmit} disabled={!form.name.trim()}>
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            ยกเลิก
          </Button>
        )}
      </div>
    </Card>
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
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-foreground">จัดการห้องปฏิบัติการ</h1>
          <Link href="/admin" className="text-sm text-muted underline hover:text-foreground">
            กลับ
          </Link>
        </div>
        <AdminNav />

        {error && <p className="text-sm text-danger">{error}</p>}

        {!showCreate && editingId === null && (
          <Button type="button" variant="secondary" className="self-start" onClick={() => setShowCreate(true)}>
            + เพิ่มห้องใหม่
          </Button>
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
          <p className="py-8 text-center text-sm text-muted">กำลังโหลด...</p>
        ) : rooms.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">ยังไม่มีห้องในระบบ</p>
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
                <Card key={room.id} className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-medium text-foreground">{room.name}</p>
                    {room.description && <p className="text-xs text-muted">{room.description}</p>}
                  </div>
                  <div className="flex gap-3 text-sm">
                    <Link href={`/admin/rooms/${room.id}/door-qr`} className="text-primary underline">
                      QR ประตู
                    </Link>
                    <button
                      type="button"
                      onClick={() => startEdit(room)}
                      className="text-muted underline hover:text-foreground"
                    >
                      แก้ไข
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(room.id)}
                      className="text-danger underline hover:opacity-80"
                    >
                      ลบ
                    </button>
                  </div>
                </Card>
              )
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AdminRoomsPage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <AdminRoomsContent />
    </RequireAuth>
  );
}
