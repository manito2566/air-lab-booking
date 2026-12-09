import { getApps, initializeApp, type FirebaseOptions } from "firebase/app";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";
import { getFunctions } from "firebase/functions";

// Fall back to harmless placeholders so server-side rendering/build (which
// evaluates this module without real env vars) doesn't crash on an empty
// apiKey. Real values from .env.local are required for auth to work in the
// browser.
const firebaseConfig: FirebaseOptions = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "build-placeholder-api-key",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "placeholder.firebaseapp.com",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "placeholder-project",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "1:0:web:placeholder",
};

const app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
// Callable Cloud Functions are deployed to the default region.
export const functions = getFunctions(app, "us-central1");
export default app;

/** Only same-site paths are allowed as redirect targets ("//host" or "/\host" would leave the site). */
export function safeNextPath(value: string | null | undefined, fallback = "/dashboard"): string {
  return value && /^\/(?![/\\])/.test(value) ? value : fallback;
}

/**
 * OAuth client ID for Google Identity Services (the "Sign in with Google"
 * button) — same client Firebase's Google provider already uses, from
 * Firebase Console > Authentication > Sign-in method > Google > Web SDK
 * configuration. Not a secret (it's a public OAuth client identifier, safe
 * to ship to the browser).
 */
export const GOOGLE_CLIENT_ID =
  process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID || "build-placeholder-client-id";
