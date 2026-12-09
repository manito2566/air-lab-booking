import * as logger from "firebase-functions/logger";

/**
 * LINE Messaging API channel access token.
 *
 * Set it as a Firebase Functions secret (NOT a plain env var, so it's never
 * committed or shown in logs):
 *
 *   firebase functions:secrets:set LINE_CHANNEL_ACCESS_TOKEN
 *
 * Every exported function in this project that needs to push LINE messages
 * must declare the secret via the `secrets: [...]` option in its v2 trigger
 * definition (see index.ts) — that's what makes Firebase inject this value
 * into `process.env.LINE_CHANNEL_ACCESS_TOKEN` at runtime. See
 * functions/README.md for the full setup walkthrough.
 */
const LINE_PUSH_URL = "https://api.line.me/v2/bot/message/push";

/** A raw LINE message object (text, flex, ...); plain strings are sent as text messages. */
export type LineMessage = Record<string, unknown>;

function toLineMessage(message: string | LineMessage): LineMessage {
  return typeof message === "string" ? { type: "text", text: message } : message;
}

/**
 * Sends a single message to a LINE user via the Messaging API's push
 * endpoint. Never throws — a failed push (missing token, invalid user id,
 * LINE API error, network error, etc.) is logged and swallowed so it can
 * never crash the Firestore trigger or scheduled function that called it.
 */
export async function pushLineMessage(lineUserId: string, message: string | LineMessage): Promise<void> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;

  if (!token) {
    logger.error(
      "pushLineMessage: LINE_CHANNEL_ACCESS_TOKEN is not set; skipping push",
      { lineUserId },
    );
    return;
  }

  if (!lineUserId) {
    logger.warn("pushLineMessage: called with an empty lineUserId; skipping");
    return;
  }

  try {
    const res = await fetch(LINE_PUSH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        to: lineUserId,
        messages: [toLineMessage(message)],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "<unreadable body>");
      logger.error("pushLineMessage: LINE API returned a non-OK status", {
        lineUserId,
        status: res.status,
        body,
      });
    }
  } catch (err) {
    logger.error("pushLineMessage: request to LINE API failed", {
      lineUserId,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Pushes the same message to several LINE users, in parallel, ignoring individual failures. */
export async function pushLineMessageToMany(
  lineUserIds: string[],
  message: string | LineMessage,
): Promise<void> {
  const unique = Array.from(new Set(lineUserIds.filter(Boolean)));
  await Promise.all(unique.map((id) => pushLineMessage(id, message)));
}

/** The user's LINE display name, or null if it can't be fetched (e.g. they blocked the OA). */
export async function getLineDisplayName(lineUserId: string): Promise<string | null> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;
  if (!token) return null;
  try {
    const res = await fetch(`https://api.line.me/v2/bot/profile/${encodeURIComponent(lineUserId)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const profile = (await res.json()) as { displayName?: string };
    return profile.displayName ?? null;
  } catch {
    return null;
  }
}

const LINE_REPLY_URL = "https://api.line.me/v2/bot/message/reply";

/**
 * Replies to a specific incoming webhook event using its one-time
 * `replyToken` (free — doesn't count against the push message quota).
 * Never throws, same failure-swallowing behavior as pushLineMessage.
 */
export async function replyLineMessage(replyToken: string, message: string | LineMessage): Promise<void> {
  const token = process.env.LINE_CHANNEL_ACCESS_TOKEN;

  if (!token) {
    logger.error("replyLineMessage: LINE_CHANNEL_ACCESS_TOKEN is not set; skipping reply");
    return;
  }

  try {
    const res = await fetch(LINE_REPLY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        replyToken,
        messages: [toLineMessage(message)],
      }),
    });

    if (!res.ok) {
      const body = await res.text().catch(() => "<unreadable body>");
      logger.error("replyLineMessage: LINE API returned a non-OK status", {
        status: res.status,
        body,
      });
    }
  } catch (err) {
    logger.error("replyLineMessage: request to LINE API failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  }
}
