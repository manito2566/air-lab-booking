// Renders the three Rich Menu images into functions/assets/richmenu/.
// Layout must match the tap areas in src/richMenu.ts: 2500×1686, a 230px
// header/tab strip, then a 2×3 grid.
//
// Usage (needs Playwright + Chromium):
//   FONT_DIR=/path/with/prompt-500.ttf+prompt-700.ttf node scripts/render-richmenu.cjs
// Without FONT_DIR it falls back to whatever Thai font the system has.
// After changing images, run "ติดตั้ง / อัปเดตเมนู LINE" on /admin again.

const fs = require("node:fs");
const path = require("node:path");
const { chromium } = require("playwright");

const OUT_DIR = path.join(__dirname, "..", "assets", "richmenu");
const FONT_DIR = process.env.FONT_DIR;

const icons = {
  calendarPlus:
    '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 13v6M9 16h6"/>',
  calendarList:
    '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M7 14h10M7 18h6"/>',
  scan:
    '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3"/><rect x="8" y="8" width="8" height="8" rx="1"/>',
  door: '<path d="M5 21V4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17M3 21h18"/><circle cx="15" cy="12" r="1"/>',
  link:
    '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  chat: '<path d="M21 12a8 8 0 0 1-11.5 7.2L4 21l1.8-5.5A8 8 0 1 1 21 12z"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l2.5 2.5L16 9.5"/>',
  users:
    '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14a5 5 0 0 1 5.5 5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  building:
    '<rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 21v-4h6v4M8 7h2M14 7h2M8 11h2M14 11h2"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"/><path d="M3 7l9 4 9-4M12 11v10"/>',
  userCog:
    '<circle cx="10" cy="8" r="4"/><path d="M3 21a7 7 0 0 1 10-6.3"/><circle cx="18" cy="17" r="2.5"/><path d="M18 13v1.5M18 19.5V21M14 17h1.5M20.5 17H22"/>',
  chart:
    '<path d="M3 21h18"/><rect x="5" y="11" width="3" height="7"/><rect x="10.5" y="6" width="3" height="12"/><rect x="16" y="13" width="3" height="5"/>',
  globe:
    '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
};

const C = {
  blue: "#1C4FA0",
  orange: "#E8590C",
  green: "#2F9E44",
  teal: "#0B7285",
  purple: "#6741D9",
  slate: "#495057",
  red: "#C92A2A",
};

const menus = {
  user: {
    header: { kind: "banner", title: "AIR Lab Booking", subtitle: "ห้องปฏิบัติการหุ่นยนต์และปัญญาประดิษฐ์ · มมส." },
    tiles: [
      ["จองห้อง", "จองในแชท ไม่กี่แตะ", "calendarPlus", C.orange],
      ["การจองของฉัน", "ดูสถานะ / ยกเลิก", "calendarList", C.blue],
      ["ใช้งานอุปกรณ์", "สแกน QR บนอุปกรณ์", "scan", C.teal],
      ["เข้า-ออกห้อง", "สแกน QR หน้าห้อง", "door", C.purple],
      ["เชื่อมบัญชี", "ทำครั้งแรกครั้งเดียว", "link", C.slate],
      ["ติดต่อเจ้าหน้าที่", "พิมพ์ถามในแชท LINE", "chat", C.green],
    ],
  },
  "staff-today": {
    header: { kind: "tabs", active: 0 },
    tiles: [
      ["รออนุมัติ", "อนุมัติ/ปฏิเสธในแชท", "check", C.green],
      ["ตารางวันนี้", "ดูในแชท เลือกวันได้", "calendarList", C.blue],
      ["ใครอยู่ในห้อง", "ดูในแชททันที", "users", C.purple],
      ["อุปกรณ์ที่ใช้อยู่", "ใครใช้ / กดเสร็จแทน", "clock", C.red],
      ["ใช้งานอุปกรณ์", "สแกน QR", "scan", C.teal],
      ["จองห้อง", "จองให้ชั้นเรียน/อบรม", "calendarPlus", C.orange],
    ],
  },
  "staff-admin": {
    header: { kind: "tabs", active: 1 },
    tiles: [
      ["ห้อง", "เพิ่ม/แก้ไข เวลาเปิด", "building", C.blue],
      ["อุปกรณ์", "จัดการ + พิมพ์ QR", "box", C.teal],
      ["ผู้ใช้และสิทธิ์", "กำหนดบทบาท", "userCog", C.purple],
      ["รายงาน", "สถิติการใช้งาน", "chart", C.orange],
      ["เชื่อมบัญชี", "เปลี่ยนบัญชี LINE", "link", C.slate],
      ["เปิดเว็บเต็ม", "หน้าหลักของระบบ", "globe", C.green],
    ],
  },
};

function fontFaces() {
  if (!FONT_DIR) return "";
  return [500, 700]
    .map((w) => {
      const data = fs.readFileSync(path.join(FONT_DIR, `prompt-${w}.ttf`)).toString("base64");
      return `@font-face{font-family:Prompt;font-weight:${w};src:url(data:font/ttf;base64,${data}) format("truetype");}`;
    })
    .join("\n");
}

function headerHtml(header) {
  if (header.kind === "banner") {
    return `<div class="banner"><div class="title">${header.title}</div><div class="subtitle">${header.subtitle}</div></div>`;
  }
  const tabs = ["งานวันนี้", "จัดการระบบ"]
    .map((t, i) => `<div class="tab ${i === header.active ? "active" : ""}">${t}</div>`)
    .join("");
  return `<div class="tabs">${tabs}</div>`;
}

function tileHtml([label, sub, icon, color]) {
  return `<div class="cell"><div class="tile" style="background:${color}">
    <svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${icons[icon]}</svg>
    <div class="label">${label}</div><div class="sub">${sub}</div></div></div>`;
}

function pageHtml(menu) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${fontFaces()}
*{box-sizing:border-box;margin:0;padding:0}
body{width:2500px;height:1686px;font-family:Prompt,Loma,sans-serif;background:#F1F3F5;overflow:hidden}
.header{height:230px}
.banner{height:230px;background:linear-gradient(90deg,#1C4FA0,#1971C2);color:#fff;display:flex;flex-direction:column;justify-content:center;padding:0 90px}
.title{font-size:92px;font-weight:700;line-height:1.1}
.subtitle{font-size:50px;font-weight:500;opacity:.9}
.tabs{height:230px;display:flex}
.tab{flex:1;display:flex;align-items:center;justify-content:center;font-size:84px;font-weight:700;background:#DEE2E6;color:#868E96}
.tab.active{background:#1C4FA0;color:#fff}
.grid{display:grid;grid-template-columns:833px 833px 834px;grid-template-rows:728px 728px}
.cell{padding:26px}
.tile{height:100%;border-radius:48px;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;box-shadow:0 10px 0 rgba(0,0,0,.18)}
.tile svg{width:230px;height:230px;margin-bottom:18px}
.label{font-size:96px;font-weight:700;line-height:1.15;text-align:center}
.sub{font-size:52px;font-weight:500;opacity:.9;text-align:center}
</style></head><body>
<div class="header">${headerHtml(menu.header)}</div>
<div class="grid">${menu.tiles.map(tileHtml).join("")}</div>
</body></html>`;
}

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 2500, height: 1686 }, deviceScaleFactor: 1 });
  for (const [name, menu] of Object.entries(menus)) {
    await page.setContent(pageHtml(menu));
    await page.evaluate(() => document.fonts.ready);
    const file = path.join(OUT_DIR, `${name}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 88 });
    console.log(`${file} ${Math.round(fs.statSync(file).size / 1024)} KB`);
  }
  await browser.close();
})();
