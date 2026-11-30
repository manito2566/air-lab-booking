"use client";

import Link from "next/link";
import { RequireAuth } from "@/components/RequireAuth";

const links = [
  { href: "/admin/rooms", label: "จัดการห้องปฏิบัติการ" },
  { href: "/admin/assets", label: "จัดการอุปกรณ์" },
  { href: "/admin/users", label: "จัดการผู้ใช้งาน" },
  { href: "/admin/reports", label: "รายงานการใช้งาน" },
];

export default function AdminHomePage() {
  return (
    <RequireAuth roles={["staff", "instructor"]}>
      <main className="mx-auto flex max-w-2xl flex-1 flex-col gap-6 p-6">
        <header className="flex items-center justify-between">
          <h1 className="text-xl font-semibold">จัดการระบบ (Admin)</h1>
          <Link href="/dashboard" className="text-sm text-gray-500 underline">
            กลับหน้าหลัก
          </Link>
        </header>
        <nav className="grid gap-3">
          {links.map((link) => (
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
