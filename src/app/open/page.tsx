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
  const requested = searchParams.get("to") ?? "";
  // Only same-site paths; "//host" or "/\host" would leave the site.
  const to = /^\/(?![/\\])/.test(requested) ? requested : "/login";
  const [escapeHref, setEscapeHref] = useState<string | null>(null);

  useEffect(() => {
    const absoluteUrl = `${window.location.origin}${to}`;
    const ua = navigator.userAgent;
    const isLineBrowser = /Line\//i.test(ua);

    if (!isLineBrowser) {
      router.replace(to);
      return;
    }

    // These custom-scheme redirects only actually break out of LINE's
    // webview when fired from a real tap (a user gesture) — a JS-triggered
    // navigation on page load is silently ignored by iOS/Android. So
    // instead of firing it here, we hand it to the user as the href of a
    // button they tap themselves.
    if (/iPhone|iPad|iPod/i.test(ua)) {
      setEscapeHref(absoluteUrl.replace(/^https?:/, (scheme) => `x-safari-${scheme}`));
    } else if (/Android/i.test(ua)) {
      const withoutScheme = absoluteUrl.replace(/^https?:\/\//, "");
      setEscapeHref(`intent://${withoutScheme}#Intent;scheme=https;end`);
    } else {
      setEscapeHref(absoluteUrl);
    }
  }, [to, router]);

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4">
      <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-card border border-border bg-surface p-8 text-center shadow-sm">
        <p className="text-sm text-muted">
          Google ไม่อนุญาตให้เข้าสู่ระบบในเบราว์เซอร์ของ LINE กดปุ่มด้านล่างเพื่อเปิดในเบราว์เซอร์จริงก่อนครับ
        </p>
        {escapeHref && (
          <a
            href={escapeHref}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-4 py-2.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary-hover"
          >
            เปิดในเบราว์เซอร์
          </a>
        )}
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
