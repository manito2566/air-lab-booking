import { appLinkQrUrl, qrLinkParam } from "@/lib/qr-link";

/**
 * What an asset's printed QR code contains:
 *   https://<app>/open?to=/assets/scan?code=<assetId>
 *
 * Older labels encode the bare asset ID, which only the in-app scanner
 * understands (a phone camera or LINE's QR reader just shows the text).
 */
export function assetQrUrl(origin: string, assetId: string): string {
  return appLinkQrUrl(origin, `/assets/scan?code=${encodeURIComponent(assetId)}`);
}

/**
 * Turns whatever a QR code contained into an asset code: the `code` param
 * of a URL made by {@link assetQrUrl}, or the text itself for old bare-ID
 * labels and custom `qrCode` values.
 */
export function extractAssetCode(raw: string): string {
  return qrLinkParam(raw, "code") ?? raw.trim();
}
