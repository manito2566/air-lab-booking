"use client";

import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/Button";

export function AppShell({ children }: { children: ReactNode }) {
  const { appUser, signOutUser } = useAuth();

  return (
    <div className="flex min-h-full flex-1 flex-col">
      <header className="border-b border-border bg-surface/80 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-foreground">
            <Image
              src="/logo-etc.jpg"
              alt="ETC"
              width={32}
              height={32}
              className="h-8 w-8 rounded-lg object-cover"
            />
            AIR Lab Booking
          </Link>
          <div className="flex items-center gap-3">
            {appUser && (
              <span className="hidden text-sm text-muted sm:inline">{appUser.name}</span>
            )}
            <Button variant="secondary" size="sm" onClick={() => signOutUser()}>
              ออกจากระบบ
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}
