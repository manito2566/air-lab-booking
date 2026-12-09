"use client";

import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User as FirebaseUser,
} from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { auth, db } from "@/lib/firebase/client";
import type { AppUser } from "@/lib/types";

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  appUser: AppUser | null;
  loading: boolean;
  signInError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * Popup-based sign-in is unreliable on mobile browsers and Safari (Safari's
 * Intelligent Tracking Prevention blocks the cross-window storage access the
 * popup flow needs, which otherwise surfaces as a confusing
 * "missing initial state" error) — use a full-page redirect there instead.
 */
function shouldUseRedirect(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const isMobile = /Android|iPhone|iPad|iPod/i.test(ua);
  const isSafari = /^((?!chrome|android).)*safari/i.test(ua);
  return isMobile || isSafari;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [appUser, setAppUser] = useState<AppUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [signInError, setSignInError] = useState<string | null>(null);

  useEffect(() => {
    getRedirectResult(auth).catch((err) => {
      setSignInError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่");
    });
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        const userRef = doc(db, "users", user.uid);
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          setAppUser({ id: user.uid, ...(snap.data() as Omit<AppUser, "id">) });
        } else {
          // First sign-in: create a users/{uid} profile doc with a safe
          // default role. Without this, no user doc ever exists, so no one
          // could be promoted to staff/instructor via the admin users page.
          const newUser: Omit<AppUser, "id"> = {
            name: user.displayName ?? user.email ?? "ผู้ใช้ใหม่",
            email: user.email ?? "",
            role: "student",
          };
          await setDoc(userRef, newUser);
          setAppUser({ id: user.uid, ...newUser });
        }
      } else {
        setAppUser(null);
      }
      setLoading(false);
    });
  }, []);

  const signInWithGoogle = async () => {
    setSignInError(null);
    const provider = new GoogleAuthProvider();
    if (shouldUseRedirect()) {
      await signInWithRedirect(auth, provider);
    } else {
      await signInWithPopup(auth, provider);
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{ firebaseUser, appUser, loading, signInError, signInWithGoogle, signOutUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
