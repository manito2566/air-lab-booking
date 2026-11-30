"use client";

import Link from "next/link";
import { RequireAuth } from "@/components/RequireAuth";
import { useAuth } from "@/contexts/AuthContext";

const links = [
  { href: "/bookings", label: "จองห้องปฏิบัติการ" },
  { href: "/assets", label: "เบิก-คืนอุปกรณ์ (QR)" },
  { href: "/access-log", label: "บันทึกเข้า-ออกห้อง" },
  { href: "/settings/line", label: "ตั้งค่าการแจ้งเตือนทาง LINE" },
];

export default function DashboardPage() {
  const { appUser, signOutUser } = useAuth();
  const isStaffOrInstructor = appUser?.role === "staff" || appUser?.role === "instructor";
  const visibleLinks = isStaffOrInstructor
    ? [...links, { href: "/admin", label: "จัดการระบบ (Admin)" }]
    : links;

  return (
    <RequireAuth>
      <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">
            สวัสดี {appUser?.name ?? "ผู้ใช้"}
          </h1>
          <button
            type="button"
            onClick={() => signOutUser()}
            className="text-sm text-gray-500 underline"
          >
            ออกจากระบบ
          </button>
        </header>
        <nav className="grid gap-3">
          {visibleLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="rounded-md border px-4 py-3 text-sm font-medium hover:bg-gray-50"
            >
              {link.label}
            </Link>
          ))}
        </nav>
      </main>
    </RequireAuth>
  );
}
