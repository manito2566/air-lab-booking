"use client";

import { doc, setDoc } from "firebase/firestore";
import Link from "next/link";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input, Label } from "@/components/ui/Input";
import { useAuth } from "@/contexts/AuthContext";
import { db } from "@/lib/firebase/client";

function LineSettingsForm() {
  const { appUser, firebaseUser } = useAuth();

  const [lineUserId, setLineUserId] = useState(appUser?.lineUserId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!firebaseUser) return;
    setError(null);
    setSaved(false);

    const trimmed = lineUserId.trim();
    if (trimmed && !trimmed.startsWith("U")) {
      setError('LINE User ID มักขึ้นต้นด้วยตัวอักษร "U" กรุณาตรวจสอบอีกครั้ง');
      return;
    }

    setSaving(true);
    try {
      await setDoc(
        doc(db, "users", firebaseUser.uid),
        { lineUserId: trimmed },
        { merge: true },
      );
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ กรุณาลองใหม่");
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold text-foreground">ตั้งค่าการแจ้งเตือนทาง LINE</h1>
          <Link href="/dashboard" className="text-sm text-muted underline hover:text-foreground">
            ย้อนกลับ
          </Link>
        </div>

        <Card className="flex flex-col gap-6">
          <div className="flex flex-col gap-2 text-sm text-muted">
            <p className="font-medium text-foreground">วิธีหา LINE User ID ของคุณ</p>
            <ol className="list-decimal space-y-1 pl-4">
              <li>เพิ่มเพื่อน LINE Official Account ของห้องปฏิบัติการ (สอบถาน QR/ลิงก์ได้จากเจ้าหน้าที่)</li>
              <li>ส่งข้อความทักทายไปที่บัญชี OA อย่างน้อย 1 ครั้ง (เช่น พิมพ์ชื่อ-นามสกุลของคุณ)</li>
              <li>แจ้งเจ้าหน้าที่/อาจารย์ให้ช่วยตรวจสอบ LINE User ID จากระบบ และส่งให้คุณ</li>
              <li>
                นำ LINE User ID ที่ได้ (ขึ้นต้นด้วย{" "}
                <code className="rounded bg-accent-soft px-1 text-foreground">U</code> ตามด้วยตัวอักษร/ตัวเลข)
                มากรอกด้านล่าง
              </li>
            </ol>
            <p>
              หากยังไม่กรอก LINE User ID ระบบจะไม่ส่งการแจ้งเตือนทาง LINE ให้คุณ
              (เช่น ผลการอนุมัติการจอง หรือแจ้งเตือนใช้งานอุปกรณ์เกินเวลา)
            </p>
          </div>

          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <Label>
              LINE User ID
              <Input
                type="text"
                placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
                value={lineUserId}
                onChange={(e) => setLineUserId(e.target.value)}
              />
            </Label>

            {error && <p className="text-sm text-danger">{error}</p>}
            {saved && !error && <p className="text-sm text-success">บันทึกเรียบร้อยแล้ว</p>}

            <Button type="submit" disabled={saving} className="w-full">
              {saving ? "กำลังบันทึก..." : "บันทึก"}
            </Button>
          </form>
        </Card>
      </div>
    </AppShell>
  );
}

export default function LineSettingsPage() {
  return (
    <RequireAuth>
      <LineSettingsForm />
    </RequireAuth>
  );
}
