"use client";

import Link from "next/link";
import { useState } from "react";
import { httpsCallable } from "firebase/functions";
import { AppShell } from "@/components/AppShell";
import { AdminNav } from "@/components/admin/AdminNav";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { CardLink } from "@/components/ui/Card";
import { functions } from "@/lib/firebase/client";

const setupLineRichMenus = httpsCallable<void, { staffLinked: number; updatedAt: string }>(
  functions,
  "setupLineRichMenus",
);

function LineRichMenuSetup() {
  const [status, setStatus] = useState<"idle" | "running" | "done" | "error">("idle");
  const [message, setMessage] = useState("");

  async function run() {
    setStatus("running");
    setMessage("");
    try {
      const { data } = await setupLineRichMenus();
      setStatus("done");
      setMessage(`ติดตั้งเมนูเรียบร้อย ผูกเมนูเจ้าหน้าที่ให้ ${data.staffLinked} คน`);
    } catch (err) {
      setStatus("error");
      setMessage(err instanceof Error ? err.message : "ติดตั้งไม่สำเร็จ");
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5">
      <div>
        <h2 className="font-semibold text-foreground">เมนู LINE (Rich Menu)</h2>
        <p className="mt-1 text-sm text-muted">
          ติดตั้งหรืออัปเดตเมนูใต้แชท LINE OA: เมนูผู้ใช้สำหรับทุกคน และเมนูเจ้าหน้าที่ (2 แท็บ)
          สำหรับเจ้าหน้าที่/อาจารย์ที่เชื่อมบัญชีแล้ว กดซ้ำได้เมื่อมีการเปลี่ยนเมนู
        </p>
      </div>
      <Button className="self-start" onClick={run} disabled={status === "running"}>
        {status === "running" ? "กำลังติดตั้ง..." : "ติดตั้ง / อัปเดตเมนู LINE"}
      </Button>
      {message && (
        <p className={`text-sm ${status === "error" ? "text-danger" : "text-foreground"}`}>{message}</p>
      )}
    </div>
  );
}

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
          <LineRichMenuSetup />
        </div>
      </AppShell>
    </RequireAuth>
  );
}
