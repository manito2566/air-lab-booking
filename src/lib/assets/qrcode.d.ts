/**
 * The `qrcode` package ships no TypeScript types. This is a minimal
 * declaration covering the browser APIs this module actually uses.
 */
declare module "qrcode" {
  export interface QRCodeToDataURLOptions {
    width?: number;
    margin?: number;
    color?: { dark?: string; light?: string };
  }

  export function toDataURL(
    text: string,
    options?: QRCodeToDataURLOptions
  ): Promise<string>;
}
