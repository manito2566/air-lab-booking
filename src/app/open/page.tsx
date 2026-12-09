"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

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
  const to = searchParams.get("to") ?? "/login";
  const [targetUrl, setTargetUrl] = useState<string | null>(null);
  const [showFallback, setShowFallback] = useState(false);

  useEffect(() => {
    const absoluteUrl = `${window.location.origin}${to}`;
    const ua = navigator.userAgent;
    const isLineBrowser = /Line\//i.test(ua);

    if (!isLineBrowser) {
      router.replace(to);
      return;
    }

    setTargetUrl(absoluteUrl);

    if (/iPhone|iPad|iPod/i.test(ua)) {
      window.location.href = absoluteUrl.replace(/^https?:/, (scheme) => `x-safari-${scheme}`);
    } else if (/Android/i.test(ua)) {
      const withoutScheme = absoluteUrl.replace(/^https?:\/\//, "");
      window.location.href = `intent://${withoutScheme}#Intent;scheme=https;end`;
    }

    const timer = setTimeout(() => setShowFallback(true), 1200);
    return () => clearTimeout(timer);
  }, [to, router]);

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-card border border-border bg-surface p-8 text-center shadow-sm">
        <p className="text-sm text-muted">กำลังเปิดในเบราว์เซอร์...</p>
        {showFallback && targetUrl && (
          <>
            <p className="text-xs text-muted">
              ถ้าไม่เปิดอัตโนมัติ แตะปุ่มด้านล่าง หรือกด ⋯ แล้วเลือก &quot;เปิดด้วยเบราว์เซอร์อื่น&quot;
            </p>
            <a
              href={targetUrl}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
            >
              เปิดในเบราว์เซอร์
            </a>
          </>
        )}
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
