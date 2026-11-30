"use client";

import { doc, setDoc } from "firebase/firestore";
import Link from "next/link";
import { useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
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
    <main className="mx-auto flex max-w-xl flex-1 flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">ตั้งค่าการแจ้งเตือนทาง LINE</h1>
        <Link href="/dashboard" className="text-sm text-gray-500 underline">
          ย้อนกลับ
        </Link>
      </header>

      <div className="flex flex-col gap-2 rounded-md border border-dashed p-4 text-sm text-gray-600">
        <p className="font-medium text-gray-800">วิธีหา LINE User ID ของคุณ</p>
        <ol className="list-decimal space-y-1 pl-4">
          <li>เพิ่มเพื่อน LINE Official Account ของห้องปฏิบัติการ (สอบถาน QR/ลิงก์ได้จากเจ้าหน้าที่)</li>
          <li>ส่งข้อความทักทายไปที่บัญชี OA อย่างน้อย 1 ครั้ง (เช่น พิมพ์ชื่อ-นามสกุลของคุณ)</li>
          <li>แจ้งเจ้าหน้าที่/อาจารย์ให้ช่วยตรวจสอบ LINE User ID จากระบบ และส่งให้คุณ</li>
          <li>นำ LINE User ID ที่ได้ (ขึ้นต้นด้วย <code className="rounded bg-gray-100 px-1">U</code> ตามด้วยตัวอักษร/ตัวเลข) มากรอกด้านล่าง</li>
        </ol>
        <p className="text-gray-500">
          หากยังไม่กรอก LINE User ID ระบบจะไม่ส่งการแจ้งเตือนทาง LINE ให้คุณ
          (เช่น ผลการอนุมัติการจอง หรือแจ้งเตือนคืนอุปกรณ์เกินกำหนด)
        </p>
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-gray-600">LINE User ID</span>
          <input
            type="text"
            placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
            className="rounded-md border px-3 py-2 text-sm"
            value={lineUserId}
            onChange={(e) => setLineUserId(e.target.value)}
          />
        </label>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {saved && !error && (
          <p className="text-sm text-green-700">บันทึกเรียบร้อยแล้ว</p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {saving ? "กำลังบันทึก..." : "บันทึก"}
        </button>
      </form>
    </main>
  );
}

export default function LineSettingsPage() {
  return (
    <RequireAuth>
      <LineSettingsForm />
    </RequireAuth>
  );
}
