"use client";

import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { CardLink } from "@/components/ui/Card";
import { useAuth } from "@/contexts/AuthContext";

const links = [
  { href: "/bookings", label: "จองห้องปฏิบัติการ", desc: "ดูตารางและจองเวลาใช้ห้อง", icon: "📅" },
  { href: "/assets", label: "ใช้งานอุปกรณ์ (QR)", desc: "สแกน QR เพื่อขอใช้งานหรือแจ้งใช้งานเสร็จ", icon: "🤖" },
  { href: "/access-log", label: "บันทึกเข้า-ออกห้อง", desc: "เช็คอิน/เช็คเอาท์เมื่อเข้าใช้ห้อง", icon: "🚪" },
  { href: "/settings/line", label: "ตั้งค่าการแจ้งเตือนทาง LINE", desc: "รับแจ้งเตือนสถานะการจอง", icon: "🔔" },
];

export default function DashboardPage() {
  const { appUser } = useAuth();
  const isStaffOrInstructor = appUser?.role === "staff" || appUser?.role === "instructor";
  const visibleLinks = isStaffOrInstructor
    ? [
        ...links,
        { href: "/admin", label: "จัดการระบบ (Admin)", desc: "จัดการห้อง อุปกรณ์ ผู้ใช้ และรายงาน", icon: "⚙️" },
      ]
    : links;

  return (
    <RequireAuth>
      <AppShell>
        <div className="flex flex-col gap-8">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">
              สวัสดี, {appUser?.name ?? "ผู้ใช้"} 👋
            </h1>
            <p className="mt-1 text-sm text-muted">เลือกเมนูที่ต้องการใช้งานด้านล่าง</p>
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {visibleLinks.map((link) => (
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
