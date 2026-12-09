"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { Button } from "@/components/ui/Button";
import { safeNextPath } from "@/lib/firebase/client";

/**
 * Google blocks Sign-In entirely inside embedded webviews like LINE's
 * in-app browser ("disallowed_useragent"), no matter which Firebase Auth
 * method is used. LINE links (Rich Menu, messages) should point here
 * instead of straight at the app, so we can detect that webview and try
 * to bounce the user out to their real browser before they ever hit the
 * login page.
 */
function OpenRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const to = safeNextPath(searchParams.get("to"), "/login");

  useEffect(() => {
    if (!/Line\//i.test(navigator.userAgent)) router.replace(to);
  }, [to, router]);

  // These custom-scheme redirects only break out of LINE's webview when
  // fired from a real tap (a user gesture) — a navigation started on page
  // load is silently ignored by iOS/Android — so it runs in the click handler.
  function openInRealBrowser() {
    const absoluteUrl = `${window.location.origin}${to}`;
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/i.test(ua)) {
      window.location.href = absoluteUrl.replace(/^https?:/, (scheme) => `x-safari-${scheme}`);
    } else if (/Android/i.test(ua)) {
      window.location.href = `intent://${absoluteUrl.replace(/^https?:\/\//, "")}#Intent;scheme=https;end`;
    } else {
      window.location.href = absoluteUrl;
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-card border border-border bg-surface p-8 text-center shadow-sm">
        <p className="text-sm text-muted">
          Google ไม่อนุญาตให้เข้าสู่ระบบในเบราว์เซอร์ของ LINE กดปุ่มด้านล่างเพื่อเปิดในเบราว์เซอร์จริงก่อนครับ
        </p>
        <Button className="w-full" onClick={openInRealBrowser}>
          เปิดในเบราว์เซอร์
        </Button>
        <p className="text-xs text-muted">
          ถ้ากดแล้วไม่เปิด ให้กด ⋯ ที่มุมขวาล่างแล้วเลือก &quot;เปิดด้วยเบราว์เซอร์อื่น&quot;
        </p>
      </div>
    </main>
  );
}

export default function OpenPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-muted">กำลังโหลด...</p>}>
      <OpenRedirect />
    </Suspense>
  );
}
