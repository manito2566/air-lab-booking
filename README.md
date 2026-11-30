# AIR Lab Booking

ระบบจองห้องปฏิบัติการ AIR Lab พร้อมติดตามการเบิก-คืนอุปกรณ์/หุ่นยนต์ด้วย QR Code
และบันทึกการเข้า-ออกห้อง

## Stack

- Next.js (App Router, TypeScript, Tailwind)
- Firebase: Auth, Firestore, Hosting
- `html5-qrcode` สำหรับสแกน QR ผ่านกล้องมือถือ/เว็บ
- `qrcode` สำหรับสร้าง QR ของอุปกรณ์แต่ละตัว

## Setup

1. สร้าง Firebase project แล้วเปิดใช้ Authentication (Google) และ Firestore
2. คัดลอก `.env.local.example` เป็น `.env.local` แล้วกรอกค่า config จาก Firebase console
3. `npm install`
4. `npm run dev`

## Data model (Firestore collections)

ดูชนิดข้อมูลทั้งหมดที่ `src/lib/types.ts`:

- `users/{uid}` — โปรไฟล์ผู้ใช้และ role (student / instructor / staff)
- `rooms/{roomId}` — ห้องและเวลาเปิด-ปิด
- `bookings/{bookingId}` — การจองห้อง ผูกกับ room + user
- `assets/{assetId}` — อุปกรณ์/หุ่นยนต์ ผูกกับ QR code เฉพาะตัว
- `assetTransactions/{txId}` — ประวัติเบิก/คืนอุปกรณ์ (audit log, append-only)
- `accessLogs/{logId}` — ประวัติเข้า-ออกห้อง (audit log, append-only)

## Development phases

1. **Scaffold & auth** (this commit) — Next.js setup, Firebase client/admin SDK,
   Google sign-in, role-based route guard, Firestore rules skeleton
2. **Room booking** — calendar UI, booking CRUD, conflict-check transaction,
   approval flow per booking type
3. **Asset QR checkout/checkin** — QR generation, scanner UI, checkout/checkin
   transaction tied to an active booking, live asset status dashboard
4. **Access log** — scan-in/out tied to bookings, mismatch alerts
5. **LINE notifications** — booking reminders, unreturned-asset alerts
6. **Admin dashboard & reports** — usage/utilization reports, admin management UI
7. **Security rules hardening, testing & deploy**

## Security rules

`firestore.rules` is a starting skeleton — tighten per-field validation
(e.g. booking conflict checks, asset status transitions) as those modules
are built, and test with the Firestore emulator before deploying.
