import { collection, getDocs, orderBy, query } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { Room } from "@/lib/types";

/** List all rooms, sorted by name. Returns an empty array if none exist yet. */
export async function listRooms(): Promise<Room[]> {
  const snap = await getDocs(query(collection(db, "rooms"), orderBy("name")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Room);
}
