"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/Button";

export default function LoginPage() {
  const { signInWithGoogle, firebaseUser, signInError } = useAuth();
  const router = useRouter();

  if (firebaseUser) {
    router.replace("/dashboard");
    return null;
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-6 rounded-card border border-border bg-surface p-8 text-center shadow-sm">
        <Image
          src="/logo-etc.jpg"
          alt="ETC"
          width={64}
          height={64}
          className="h-16 w-16 rounded-2xl object-cover"
        />
        <div className="flex flex-col gap-2">
          <h1 className="text-2xl font-semibold text-foreground">AIR Lab Booking</h1>
          <p className="text-xs text-muted">
            ภาควิชาเทคโนโลยีและสื่อสารการศึกษา คณะศึกษาศาสตร์ มหาวิทยาลัยมหาสารคาม
          </p>
          <p className="text-sm text-muted">
            เข้าสู่ระบบด้วยบัญชี Google ของมหาวิทยาลัยเพื่อจองห้องและใช้งานอุปกรณ์
          </p>
        </div>
        <Button className="w-full" onClick={() => signInWithGoogle()}>
          เข้าสู่ระบบด้วย Google
        </Button>
        {signInError && <p className="text-sm text-danger">{signInError}</p>}
      </div>
    </main>
  );
}
