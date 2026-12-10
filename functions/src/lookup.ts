import { getFirestore } from "firebase-admin/firestore";

// Batched name lookups shared by the LINE handlers.

export const ROOM_FALLBACK = "ห้องปฏิบัติการ";

export async function getRoomNames(roomIds: string[]): Promise<Map<string, string>> {
  const db = getFirestore();
  const unique = Array.from(new Set(roomIds.filter(Boolean)));
  const snaps = await Promise.all(unique.map((id) => db.collection("rooms").doc(id).get()));
  return new Map(snaps.map((s) => [s.id, (s.data()?.name as string) || ROOM_FALLBACK]));
}

export interface UserSummary {
  name: string;
  role: unknown;
  lineUserId: string | null;
}

export async function getUsers(userIds: string[]): Promise<Map<string, UserSummary>> {
  const db = getFirestore();
  const unique = Array.from(new Set(userIds.filter(Boolean)));
  const snaps = await Promise.all(unique.map((id) => db.collection("users").doc(id).get()));
  return new Map(
    snaps.map((s) => {
      const d = s.data();
      return [
        s.id,
        {
          name: (d?.name as string) || (d?.email as string) || "ไม่ทราบชื่อ",
          role: d?.role as unknown,
          lineUserId: (d?.lineUserId as string | undefined) || null,
        },
      ];
    }),
  );
}
