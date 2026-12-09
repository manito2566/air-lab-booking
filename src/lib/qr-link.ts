/**
 * Printed QR codes (asset labels, room door signs) encode a full app URL
 * rather than a bare ID, so any scanner works: the phone's camera app opens
 * the browser, and LINE's QR reader opens LINE's in-app browser, where /open
 * offers to bounce the user to a real browser (Google sign-in is blocked
 * inside LINE). Normal browsers are forwarded by /open straight to `path`.
 */
export function appLinkQrUrl(origin: string, path: string): string {
  return `${origin}/open?to=${encodeURIComponent(path)}`;
}

/**
 * Reads query param `name` from a scanned QR text made by appLinkQrUrl (the
 * param may sit on the URL itself or inside /open's `to`). Returns null when
 * the text isn't a URL or has no such param.
 */
export function qrLinkParam(raw: string, name: string): string | null {
  const text = raw.trim();
  if (!/^https?:\/\//i.test(text)) return null;
  try {
    let url = new URL(text);
    const to = url.searchParams.get("to");
    if (to) url = new URL(to, url.origin);
    return url.searchParams.get(name)?.trim() || null;
  } catch {
    return null;
  }
}
