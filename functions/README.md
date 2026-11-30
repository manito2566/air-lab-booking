# AIR Lab Booking — Cloud Functions (LINE notifications)

Firebase Cloud Functions (Node 20, TypeScript, `firebase-functions` v2) that
push LINE Messaging API notifications for booking approvals, open-lab
requests, and overdue asset reminders.

## 1. Create a LINE Official Account + Messaging API channel

1. Go to the [LINE Developers Console](https://developers.line.biz/console/)
   and create a **Provider** (if you don't have one yet).
2. Under that provider, create a new **Messaging API** channel. This also
   creates a LINE Official Account (OA) that users will add/message.
3. Open the channel's **Messaging API** tab:
   - Note the **Channel ID** / **Channel secret** (not used by this code
     directly, but useful if you later add LINE Login).
   - Under **Channel access token**, issue a **long-lived channel access
     token** (or a channel access token v2.1 — either works with the push
     API used here). Copy it — you won't be able to see it again.
4. (Optional but recommended) Disable auto-reply/greeting messages you don't
   want, and turn on "Allow bot to join group chats" only if you need it
   (not required for 1:1 push notifications).

> LINE Notify was discontinued in 2025. This project uses the **Messaging
> API** instead: a channel access token + `https://api.line.me/v2/bot/message/push`
> with a specific user's LINE user ID (see `src/lineClient.ts`).

## 2. Get a user's LINE user ID

Each `users/{uid}` Firestore doc has an optional `lineUserId` field. Users set
it themselves on the `/settings/line` page in the Next.js app. To find their
LINE user ID, they add the lab's LINE OA as a friend and message it; staff can
read the sender's user ID from the LINE Developers Console's **Messaging API
> Webhook** logs (or from any webhook handler, if one is added later) and
relay it to the user, since this project does not implement a full LINE
Login OAuth flow.

## 3. Store the channel access token as a Firebase secret

Never put the token in `.env`, source code, or Firebase Functions **config**
(the old `functions.config()` API) — use a **secret**, which is encrypted at
rest and only injected into the function's runtime environment:

```sh
firebase functions:secrets:set LINE_CHANNEL_ACCESS_TOKEN
# paste the channel access token when prompted
```

Every exported function that sends LINE messages declares this secret via
`secrets: [lineChannelAccessToken]` in its trigger options (see
`src/index.ts`), which is what makes Firebase inject the value into
`process.env.LINE_CHANNEL_ACCESS_TOKEN` at runtime.

To update the secret later: `firebase functions:secrets:set LINE_CHANNEL_ACCESS_TOKEN`
again. To see which secrets exist: `firebase functions:secrets:access LINE_CHANNEL_ACCESS_TOKEN`.

## 4. Install, build, deploy

From the `functions/` directory:

```sh
npm install
npm run build        # compiles TypeScript -> lib/
npm run typecheck     # tsc --noEmit, no build output
```

From the **repo root** (so the Firebase CLI picks up `firebase.json`):

```sh
firebase deploy --only functions
```

## What's deployed

- `onBookingStatusChange` (Firestore `onDocumentUpdated` on `bookings/{bookingId}`) —
  when a booking's `status` changes to `approved` or `rejected`, pushes a Thai
  confirmation message to the booking owner's `lineUserId`, if set.
- `onOpenLabRequest` (Firestore `onDocumentCreated` on `bookings/{bookingId}`) —
  when a new `open_lab` booking is created (`status == "pending_approval"`),
  pushes a notification to every `staff`/`instructor` user who has a
  `lineUserId` set.
- `checkOverdueAssets` (scheduled, every 15 minutes) — for every asset with
  `status == "in_use"`, looks up its `currentBookingId`'s `end` time; if more
  than 15 minutes overdue, pushes a reminder to `currentHolderId`.
  **Anti-spam limitation (documented, intentional):** re-notification for the
  same asset is throttled to once per `NOTIFY_COOLDOWN_MINUTES` (60 min, see
  `src/index.ts`) via a `lastOverdueNotifiedAt` timestamp stored on the asset
  doc — so a holder gets at most one reminder per hour per overdue asset, not
  one every 15-minute run.

All LINE pushes go through `pushLineMessage` / `pushLineMessageToMany` in
`src/lineClient.ts`, which logs and swallows any failure (missing token,
invalid user id, LINE API error, network error) so a notification failure
never crashes a trigger.
