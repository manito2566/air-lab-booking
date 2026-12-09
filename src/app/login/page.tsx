"use client";

import Image from "next/image";
import Script from "next/script";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/Button";
import { GOOGLE_CLIENT_ID, safeNextPath } from "@/lib/firebase/client";

interface GoogleCredentialResponse {
  credential: string;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (config: {
            client_id: string;
            callback: (response: GoogleCredentialResponse) => void;
          }) => void;
          renderButton: (
            parent: HTMLElement,
            options: {
              type?: "standard" | "icon";
              theme?: "outline" | "filled_blue" | "filled_black";
              size?: "large" | "medium" | "small";
              text?: "signin_with" | "signup_with" | "continue_with" | "signin";
              width?: number;
              locale?: string;
            },
          ) => void;
        };
      };
    };
  }
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}

function LoginForm() {
  const next = safeNextPath(useSearchParams().get("next"));
  const { signInWithGoogle, signInWithGoogleCredential, firebaseUser, signInError } = useAuth();
  const router = useRouter();
  const buttonRef = useRef<HTMLDivElement>(null);
  const [showFallback, setShowFallback] = useState(false);

  if (firebaseUser) {
    router.replace(next);
    return null;
  }

  function handleGisLoaded() {
    if (!window.google || !buttonRef.current) return;
    window.google.accounts.id.initialize({
      client_id: GOOGLE_CLIENT_ID,
      callback: (response) => {
        signInWithGoogleCredential(response.credential);
      },
    });
    window.google.accounts.id.renderButton(buttonRef.current, {
      theme: "outline",
      size: "large",
      text: "signin_with",
      width: 300,
      locale: "th",
    });
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4">
      {/*
        Google Identity Services renders its own sign-in button and handles
        the whole flow via postMessage/FedCM — no popup or redirect through
        Firebase's authDomain, which is what makes this reliable on mobile
        Safari and in Firebase App Hosting's custom-domain setup (see
        AuthContext.signInWithGoogleCredential for why that matters).
      */}
      <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onLoad={handleGisLoaded} />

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

        <div ref={buttonRef} />

        {signInError && <p className="text-sm text-danger">{signInError}</p>}

        {!showFallback ? (
          <button
            type="button"
            onClick={() => setShowFallback(true)}
            className="text-xs text-muted underline hover:text-foreground"
          >
            ปุ่มด้านบนใช้ไม่ได้?
          </button>
        ) : (
          <Button variant="secondary" className="w-full" onClick={() => signInWithGoogle()}>
            เข้าสู่ระบบด้วย Google (วิธีสำรอง)
          </Button>
        )}
      </div>
    </main>
  );
}
