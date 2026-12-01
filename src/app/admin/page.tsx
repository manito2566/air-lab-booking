"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { AdminNav } from "@/components/admin/AdminNav";
import { RequireAuth } from "@/components/RequireAuth";
import { CardLink } from "@/components/ui/Card";

const links = [
  {
    href: "/admin/rooms",
    label: "จัดการห้องปฏิบัติการ",
    desc: "เพิ่ม แก้ไข และกำหนดเวลาเปิด-ปิดห้อง",
    icon: "🏫",
  },
  {
    href: "/admin/assets",
    label: "จัดการอุปกรณ์",
    desc: "เพิ่ม แก้ไข และปรับสถานะอุปกรณ์",
    icon: "🧰",
  },
  {
    href: "/admin/users",
    label: "จัดการผู้ใช้งาน",
    desc: "กำหนดสิทธิ์การใช้งานของผู้ใช้",
    icon: "👥",
  },
  {
    href: "/admin/reports",
    label: "รายงานการใช้งาน",
    desc: "สถิติการใช้ห้อง อุปกรณ์ และการไม่มาใช้งาน",
    icon: "📊",
  },
];

export default function AdminHomePage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <AppShell>
        <div className="flex flex-col gap-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-foreground">จัดการระบบ (Admin)</h1>
              <p className="mt-1 text-sm text-muted">เลือกเมนูที่ต้องการจัดการด้านล่าง</p>
            </div>
            <Link href="/dashboard" className="text-sm text-muted underline hover:text-foreground">
              กลับหน้าหลัก
            </Link>
          </div>
          <AdminNav />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {links.map((link) => (
              <Link key={link.href} href={link.href}>
                <CardLink className="flex h-full flex-col gap-2">
                  <span className="text-2xl">{link.icon}</span>
                  <span className="font-semibold text-foreground">{link.label}</span>
                  <span className="text-sm text-muted">{link.desc}</span>
                </CardLink>
              </Link>
            ))}
          </div>
        </div>
      </AppShell>
    </RequireAuth>
  );
}
