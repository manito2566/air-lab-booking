"use client";

import {
  GoogleAuthProvider,
  getRedirectResult,
  onAuthStateChanged,
  signInWithCredential,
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
  signInWithGoogleCredential: (idToken: string) => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

/**
 * signInWithRedirect is the one that's actually unreliable on Safari: its
 * round trip through the (cross-origin) authDomain relies on sessionStorage
 * surviving the navigation, which Safari's Intelligent Tracking Prevention
 * can wipe, surfacing as "missing initial state". Popup doesn't have that
 * problem, so it's the default everywhere; redirect is only a fallback for
 * the few environments that outright block popups (some embedded webviews).
 */
const POPUP_UNSUPPORTED_CODES = new Set([
  "auth/popup-blocked",
  "auth/operation-not-supported-in-this-environment",
]);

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
    try {
      await signInWithPopup(auth, provider);
    } catch (err) {
      const code = (err as { code?: string }).code;
      if (code && POPUP_UNSUPPORTED_CODES.has(code)) {
        await signInWithRedirect(auth, provider);
        return;
      }
      // "auth/popup-closed-by-user" / "auth/cancelled-popup-request" happen
      // when the user just dismisses the popup — not a real error to show.
      if (code !== "auth/popup-closed-by-user" && code !== "auth/cancelled-popup-request") {
        setSignInError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่");
      }
    }
  };

  /**
   * Primary sign-in path: takes the ID token JWT from Google Identity
   * Services' "Sign in with Google" button (see /login) and exchanges it
   * for a Firebase credential directly — no popup or redirect through
   * Firebase's authDomain at all, so it sidesteps the cross-origin
   * storage issues that break signInWithPopup/signInWithRedirect on
   * Safari and in-app browsers when the app's own domain differs from
   * authDomain (as it does on Firebase App Hosting's *.hosted.app URLs).
   */
  const signInWithGoogleCredential = async (idToken: string) => {
    setSignInError(null);
    try {
      await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    } catch (err) {
      setSignInError(err instanceof Error ? err.message : "เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่");
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        appUser,
        loading,
        signInError,
        signInWithGoogle,
        signInWithGoogleCredential,
        signOutUser,
      }}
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
