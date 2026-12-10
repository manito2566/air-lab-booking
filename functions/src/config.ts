import { getFirestore } from "firebase-admin/firestore";
import { defineSecret } from "firebase-functions/params";

/** Attach to every function that calls the LINE API (it's injected as process.env.LINE_CHANNEL_ACCESS_TOKEN). */
export const lineChannelAccessToken = defineSecret("LINE_CHANNEL_ACCESS_TOKEN");
/** Used to verify that webhook requests really come from LINE (X-Line-Signature). */
export const lineChannelSecret = defineSecret("LINE_CHANNEL_SECRET");

export const APP_URL = "https://air-lab-booking--air-lab-booking.asia-southeast1.hosted.app";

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

/** LINE user IDs of every staff/instructor account that has linked LINE. */
export async function getApproverLineUserIds(): Promise<string[]> {
  const snap = await getFirestore().collection("users").where("role", "in", ["staff", "instructor"]).get();
  const ids = snap.docs.map((d) => d.data().lineUserId).filter((id): id is string => typeof id === "string" && id !== "");
  return Array.from(new Set(ids));
}

export const NOT_APPROVER_TEXT =
  "เมนูนี้สำหรับเจ้าหน้าที่/อาจารย์เท่านั้น\nถ้าคุณเป็นเจ้าหน้าที่ กด \"เชื่อมบัญชี\" แล้วเข้าสู่ระบบด้วยบัญชีเจ้าหน้าที่";

/** ISO timestamp of the most recent midnight in Bangkok. */
export function startOfBangkokDayIso(now = new Date()): string {
  const day = now.toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
  return new Date(`${day}T00:00:00+07:00`).toISOString();
}

/** HH:MM in Bangkok time. */
export function bangkokTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Bangkok" });
}

/** App user ID (users doc) of the staff/instructor account linked to this LINE user, or null. */
export async function approverAppUserId(lineUserId: string): Promise<string | null> {
  const snap = await getFirestore().collection("users").where("lineUserId", "==", lineUserId).get();
  return snap.docs.find((d) => isApproverRole(d.data().role))?.id ?? null;
}

export interface LinkedAppUser {
  id: string;
  name: string;
  role: UserRole;
}

/** The app account linked to this LINE user (a staff/instructor account wins if several are linked), or null. */
export async function linkedAppUser(lineUserId: string): Promise<LinkedAppUser | null> {
  const snap = await getFirestore().collection("users").where("lineUserId", "==", lineUserId).get();
  if (snap.empty) return null;
  const doc = snap.docs.find((d) => isApproverRole(d.data().role)) ?? snap.docs[0];
  const data = doc.data();
  return { id: doc.id, name: (data.name as string) || (data.email as string) || "", role: data.role as UserRole };
}
