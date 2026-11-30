import { collection, doc, getDocs, orderBy, query, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { AppUser, UserRole } from "@/lib/types";

const USERS_COLLECTION = "users";

export const USER_ROLE_LABELS: Record<UserRole, string> = {
  student: "นักศึกษา",
  instructor: "อาจารย์",
  staff: "เจ้าหน้าที่",
};

export const USER_ROLES: UserRole[] = ["student", "instructor", "staff"];

/** List all user profiles, sorted by name. */
export async function listUsers(): Promise<AppUser[]> {
  const snap = await getDocs(query(collection(db, USERS_COLLECTION), orderBy("name")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as AppUser);
}

/** Change a user's role. */
export async function setUserRole(userId: string, role: UserRole): Promise<void> {
  await updateDoc(doc(db, USERS_COLLECTION, userId), { role });
}
