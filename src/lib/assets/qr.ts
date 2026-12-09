/**
 * What an asset's printed QR code contains.
 *
 * Older labels encode the bare asset ID, which only means something to the
 * in-app scanner: a phone's camera app or LINE's QR reader just shows the
 * text and stops. New labels encode a full URL instead, so any scanner opens
 * the app straight on that asset:
 *
 *   https://<app>/open?to=/assets/scan?code=<assetId>
 *
 * It goes through /open so that LINE's QR reader (which opens links in
 * LINE's in-app browser, where Google sign-in is blocked) can bounce the user
 * to their real browser; other browsers are forwarded to /assets/scan at once.
 */
export function assetQrUrl(origin: string, assetId: string): string {
  const target = `/assets/scan?code=${encodeURIComponent(assetId)}`;
  return `${origin}/open?to=${encodeURIComponent(target)}`;
}

/**
 * Turns whatever a QR code contained into an asset code: the `code` param
 * of a URL made by {@link assetQrUrl} (directly or nested in /open's `to`),
 * or the text itself for old bare-ID labels and custom `qrCode` values.
 */
export function extractAssetCode(raw: string): string {
  const text = raw.trim();
  if (!/^https?:\/\//i.test(text)) return text;
  try {
    let url = new URL(text);
    const to = url.searchParams.get("to");
    if (to) url = new URL(to, url.origin);
    return url.searchParams.get("code")?.trim() || text;
  } catch {
    return text;
  }
}
