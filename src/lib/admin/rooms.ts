import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { Room, RoomOpenHours } from "@/lib/types";

const ROOMS_COLLECTION = "rooms";

export const DAY_KEYS: Array<keyof RoomOpenHours> = [
  "mon",
  "tue",
  "wed",
  "thu",
  "fri",
  "sat",
  "sun",
];

export const DAY_LABELS: Record<keyof RoomOpenHours, string> = {
  mon: "จันทร์",
  tue: "อังคาร",
  wed: "พุธ",
  thu: "พฤหัสบดี",
  fri: "ศุกร์",
  sat: "เสาร์",
  sun: "อาทิตย์",
};

/** Default open hours used as a starting point for a brand-new room (closed every day). */
export function defaultOpenHours(): RoomOpenHours {
  return {
    mon: null,
    tue: null,
    wed: null,
    thu: null,
    fri: null,
    sat: null,
    sun: null,
  };
}

/** List all rooms, sorted by name. */
export async function listRooms(): Promise<Room[]> {
  const snap = await getDocs(query(collection(db, ROOMS_COLLECTION), orderBy("name")));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }) as Room);
}

export interface RoomInput {
  name: string;
  description?: string;
  openHours: RoomOpenHours;
}

/** Create a new room document. */
export async function createRoom(input: RoomInput): Promise<string> {
  const ref = doc(collection(db, ROOMS_COLLECTION));
  const data: Omit<Room, "id"> = {
    name: input.name,
    openHours: input.openHours,
    ...(input.description ? { description: input.description } : {}),
  };
  await setDoc(ref, data);
  return ref.id;
}

/** Update an existing room's fields. */
export async function updateRoom(roomId: string, input: RoomInput): Promise<void> {
  const data: Omit<Room, "id"> = {
    name: input.name,
    openHours: input.openHours,
    ...(input.description ? { description: input.description } : {}),
  };
  await updateDoc(doc(db, ROOMS_COLLECTION, roomId), { ...data });
}

/** Delete a room. */
export async function deleteRoom(roomId: string): Promise<void> {
  await deleteDoc(doc(db, ROOMS_COLLECTION, roomId));
}
