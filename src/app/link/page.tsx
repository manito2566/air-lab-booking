"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { RequireAuth } from "@/components/RequireAuth";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/contexts/AuthContext";
import { functions } from "@/lib/firebase/client";

interface LinkResult {
  displayName: string | null;
  email: string;
  linked: boolean;
}

const linkLineAccount = httpsCallable<{ code: string; confirm: boolean }, LinkResult>(
  functions,
  "linkLineAccount",
);

type State =
  | { step: "checking" }
  | { step: "confirm"; displayName: string | null; email: string }
  | { step: "saving" }
  | { step: "done"; email: string }
  | { step: "error"; message: string };

function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "เชื่อมบัญชีไม่สำเร็จ กรุณาลองใหม่";
}

function LinkLineAccount() {
  const code = useSearchParams().get("code") ?? "";
  const { firebaseUser } = useAuth();
  const [checkedState, setState] = useState<State>({ step: "checking" });
  const checked = useRef(false);

  useEffect(() => {
    if (!firebaseUser || !code || checked.current) return;
    checked.current = true;
    linkLineAccount({ code, confirm: false })
      .then(({ data }) => setState({ step: "confirm", displayName: data.displayName, email: data.email }))
      .catch((err) => setState({ step: "error", message: errorMessage(err) }));
  }, [firebaseUser, code]);

  const state: State = code
    ? checkedState
    : { step: "error", message: "ลิงก์ไม่ถูกต้อง กรุณากด \"เชื่อมบัญชี\" ใน LINE ใหม่" };

  async function confirmLink() {
    setState({ step: "saving" });
    try {
      const { data } = await linkLineAccount({ code, confirm: true });
      setState({ step: "done", email: data.email });
    } catch (err) {
      setState({ step: "error", message: errorMessage(err) });
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-5 rounded-card border border-border bg-surface p-8 text-center shadow-sm">
        <h1 className="text-xl font-semibold text-foreground">เชื่อมบัญชีกับ LINE</h1>

        {(state.step === "checking" || state.step === "saving") && (
          <p className="text-sm text-muted">กำลังตรวจสอบ...</p>
        )}

        {state.step === "confirm" && (
          <>
            <div className="flex w-full flex-col gap-2 rounded-xl bg-background p-4 text-left text-sm">
              <p>
                <span className="text-muted">บัญชี LINE: </span>
                <span className="font-medium text-foreground">{state.displayName ?? "(ไม่ทราบชื่อ)"}</span>
              </p>
              <p>
                <span className="text-muted">บัญชีในระบบ: </span>
                <span className="font-medium text-foreground">{state.email}</span>
              </p>
            </div>
            <p className="text-xs text-muted">
              ตรวจดูว่าชื่อ LINE ด้านบนเป็นของคุณ ถ้าไม่ใช่ อย่ากดยืนยัน
            </p>
            <Button className="w-full" onClick={confirmLink}>
              ยืนยันเชื่อมบัญชี
            </Button>
            <Link href="/dashboard" className="text-xs text-muted underline hover:text-foreground">
              ยกเลิก
            </Link>
          </>
        )}

        {state.step === "done" && (
          <>
            <p className="text-sm text-foreground">
              เชื่อมบัญชี {state.email} สำเร็จ ✅
            </p>
            <p className="text-sm text-muted">กลับไปที่แชท LINE ได้เลย เมนูจะอัปเดตให้อัตโนมัติ</p>
            <Link href="/dashboard" className="text-xs text-muted underline hover:text-foreground">
              ไปหน้าหลักของเว็บ
            </Link>
          </>
        )}

        {state.step === "error" && (
          <>
            <p className="text-sm text-danger">{state.message}</p>
            <Link href="/dashboard" className="text-xs text-muted underline hover:text-foreground">
              ไปหน้าหลักของเว็บ
            </Link>
          </>
        )}
      </div>
    </main>
  );
}

export default function LinkPage() {
  return (
    <RequireAuth>
      <Suspense fallback={<p className="p-6 text-sm text-muted">กำลังโหลด...</p>}>
        <LinkLineAccount />
      </Suspense>
    </RequireAuth>
  );
}
