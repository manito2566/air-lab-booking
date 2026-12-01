"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AdminNav } from "@/components/admin/AdminNav";
import { RequireAuth } from "@/components/RequireAuth";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Input";
import { USER_ROLES, USER_ROLE_LABELS, listUsers, setUserRole } from "@/lib/admin/users";
import type { AppUser, UserRole } from "@/lib/types";

const ROLE_TONE: Record<UserRole, "neutral" | "primary" | "success"> = {
  student: "neutral",
  instructor: "primary",
  staff: "success",
};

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
    <AppShell>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-foreground">จัดการผู้ใช้งาน</h1>
          <Link href="/admin" className="text-sm text-muted underline hover:text-foreground">
            กลับ
          </Link>
        </div>
        <AdminNav />

        <p className="text-xs text-muted">
          รายชื่อผู้ใช้จะปรากฏที่นี่หลังจากผู้ใช้เข้าสู่ระบบครั้งแรกอย่างน้อยหนึ่งครั้ง
        </p>

        {error && <p className="text-sm text-danger">{error}</p>}

        {loading ? (
          <p className="py-8 text-center text-sm text-muted">กำลังโหลด...</p>
        ) : users.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted">ยังไม่มีผู้ใช้ในระบบ</p>
        ) : (
          <div className="flex flex-col gap-3">
            {users.map((user) => (
              <Card key={user.id} className="flex items-center justify-between gap-4">
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-medium text-foreground">{user.name}</p>
                  <p className="text-xs text-muted">{user.email}</p>
                  <Badge tone={ROLE_TONE[user.role]} className="w-fit">
                    {USER_ROLE_LABELS[user.role]}
                  </Badge>
                </div>
                <Select
                  value={user.role}
                  onChange={(e) => handleRoleChange(user.id, e.target.value as UserRole)}
                  className="w-auto"
                >
                  {USER_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {USER_ROLE_LABELS[role]}
                    </option>
                  ))}
                </Select>
              </Card>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export default function AdminUsersPage() {
  return (
    <RequireAuth roles={["staff"]}>
      <AdminUsersContent />
    </RequireAuth>
  );
}
