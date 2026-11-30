"use client";

import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";

export default function LoginPage() {
  const { signInWithGoogle, firebaseUser } = useAuth();
  const router = useRouter();

  if (firebaseUser) {
    router.replace("/dashboard");
    return null;
  }

  return (
    <main className="flex flex-1 items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4 text-center">
        <h1 className="text-2xl font-semibold">AIR Lab Booking</h1>
        <p className="text-sm text-gray-500">
          เข้าสู่ระบบด้วยบัญชี Google ของมหาวิทยาลัยเพื่อจองห้องและใช้งานอุปกรณ์
        </p>
        <button
          type="button"
          onClick={() => signInWithGoogle()}
          className="rounded-md bg-black px-4 py-2 text-sm font-medium text-white"
        >
          เข้าสู่ระบบด้วย Google
        </button>
      </div>
    </main>
  );
}
