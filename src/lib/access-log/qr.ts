import { appLinkQrUrl, qrLinkParam } from "@/lib/qr-link";

/**
 * What a room's door QR sign contains:
 *   https://<app>/open?to=/access-log?room=<roomId>
 * Scanning it opens /access-log with that room picked, ready to record
 * entry or exit with one tap.
 */
export function roomDoorQrUrl(origin: string, roomId: string): string {
  return appLinkQrUrl(origin, `/access-log?room=${encodeURIComponent(roomId)}`);
}

/** The room ID in a scanned door QR, or null if it isn't one. */
export function extractRoomId(raw: string): string | null {
  return qrLinkParam(raw, "room");
}
