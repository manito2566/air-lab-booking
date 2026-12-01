"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/admin", label: "ภาพรวม" },
  { href: "/admin/rooms", label: "ห้องปฏิบัติการ" },
  { href: "/admin/assets", label: "อุปกรณ์" },
  { href: "/admin/users", label: "ผู้ใช้งาน" },
  { href: "/admin/reports", label: "รายงาน" },
];

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav className="flex flex-wrap gap-1 rounded-xl border border-border bg-background p-1">
      {items.map((item) => {
        const active = pathname === item.href;
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
              active
                ? "bg-primary text-primary-foreground"
                : "text-muted hover:bg-accent-soft hover:text-foreground"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
