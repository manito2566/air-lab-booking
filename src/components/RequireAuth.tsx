"use client";

import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import type { UserRole } from "@/lib/types";

export function RequireAuth({
  roles,
  children,
}: {
  roles?: UserRole[];
  children: ReactNode;
}) {
  const { firebaseUser, appUser, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!firebaseUser) {
      router.replace("/login");
      return;
    }
    if (roles && (!appUser || !roles.includes(appUser.role))) {
      router.replace("/");
    }
  }, [loading, firebaseUser, appUser, roles, router]);

  if (loading || !firebaseUser) {
    return <p className="p-6 text-sm text-gray-500">กำลังตรวจสอบสิทธิ์...</p>;
  }
  if (roles && (!appUser || !roles.includes(appUser.role))) {
    return <p className="p-6 text-sm text-gray-500">ไม่มีสิทธิ์เข้าถึงหน้านี้</p>;
  }

  return <>{children}</>;
}
