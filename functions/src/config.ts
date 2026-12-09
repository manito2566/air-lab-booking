import { getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";

/** Attach to every function that calls the LINE API (it's injected as process.env.LINE_CHANNEL_ACCESS_TOKEN). */
export const lineChannelAccessToken = defineSecret("LINE_CHANNEL_ACCESS_TOKEN");
/** Used to verify that webhook requests really come from LINE (X-Line-Signature). */
export const lineChannelSecret = defineSecret("LINE_CHANNEL_SECRET");

export const APP_URL = "https://air-lab-booking--air-lab-booking.asia-southeast1.hosted.app";

export const CONTACT_PHONE = "0997949551";
export const CONTACT_PHONE_DISPLAY = "099-794-9551";

/** Web app link for use inside LINE: goes through /open so the user escapes LINE's in-app browser (where Google Sign-In is blocked). */
export function openUrl(path: string): string {
  return `${APP_URL}/open?to=${encodeURIComponent(path)}`;
}

export type UserRole = "student" | "instructor" | "staff";

export function isApproverRole(role: unknown): boolean {
  return role === "staff" || role === "instructor";
}

/** True if any app account linked to this LINE user is staff/instructor. */
export async function isApproverLineUser(lineUserId: string): Promise<boolean> {
  const snap = await getFirestore().collection("users").where("lineUserId", "==", lineUserId).get();
  return snap.docs.some((d) => isApproverRole(d.data().role));
}
