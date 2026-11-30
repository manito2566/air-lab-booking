"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { USER_ROLES, USER_ROLE_LABELS, listUsers, setUserRole } from "@/lib/admin/users";
import type { AppUser, UserRole } from "@/lib/types";

function AdminUsersContent() {
  const [users, setUsers] = useState<AppUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function refresh() {
    setLoading(true);
    try {
      setUsers(await listUsers());
      setError(null);
    } catch {
      setError("โหลดข้อมูลผู้ใช้ไม่สำเร็จ");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    queueMicrotask(() => {
      refresh();
    });
  }, []);

  async function handleRoleChange(userId: string, role: UserRole) {
    try {
      await setUserRole(userId, role);
      await refresh();
    } catch {
      setError("เปลี่ยนสิทธิ์ผู้ใช้ไม่สำเร็จ");
    }
  }

  return (
    <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">จัดการผู้ใช้งาน</h1>
        <Link href="/admin" className="text-sm text-gray-500 underline">
          กลับ
        </Link>
      </header>

      <p className="text-xs text-gray-500">
        รายชื่อผู้ใช้จะปรากฏที่นี่หลังจากผู้ใช้เข้าสู่ระบบครั้งแรกอย่างน้อยหนึ่งครั้ง
      </p>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {loading ? (
        <p className="text-sm text-gray-500">กำลังโหลด...</p>
      ) : users.length === 0 ? (
        <p className="text-sm text-gray-500">ยังไม่มีผู้ใช้ในระบบ</p>
      ) : (
        <div className="flex flex-col gap-3">
          {users.map((user) => (
            <div key={user.id} className="flex items-center justify-between rounded-md border p-4">
              <div>
                <p className="text-sm font-medium">{user.name}</p>
                <p className="text-xs text-gray-500">{user.email}</p>
              </div>
              <select
                value={user.role}
                onChange={(e) => handleRoleChange(user.id, e.target.value as UserRole)}
                className="rounded-md border px-3 py-2 text-sm"
              >
                {USER_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {USER_ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

export default function AdminUsersPage() {
  return (
    <RequireAuth roles={["staff"]}>
      <AdminUsersContent />
    </RequireAuth>
  );
}
