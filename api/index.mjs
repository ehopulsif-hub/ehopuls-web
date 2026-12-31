// ЕХО ПУЛЬС — Vercel Serverless API + Supabase + Telegram + Smart Reminders

// ЕХО ПУЛЬС — Netlify Serverless API + Supabase + Telegram + Захист адмінки
// Без зовнішніх npm-пакетів (використовує вбудовані Node 20+ fetch та crypto)

import crypto from "node:crypto";

const SUPABASE_URL = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const TOKEN_SECRET =
  process.env.TOKEN_SECRET ||
  crypto.createHash("sha256").update((process.env.ADMIN_PASSWORD || "") + "::" + SUPABASE_KEY).digest("hex");

const LOGIN_FREE_ATTEMPTS = 3; // 3 спроби, далі прогресивне блокування: 1 хв → 5 хв → 15 хв → 30 хв → 60 хв (макс.)
const LOGIN_LOCK_STEPS_MIN = [1, 5, 15, 30, 60];
const LOGIN_RESET_MS = 3 * 60 * 60 * 1000; // скидання лічильника після 3 год спокою
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 днів (не викидає з адмінки цілий день/тиждень)

const DEFAULT_CLINIC = {
  name: "ЕХО ПУЛЬС",
  subtitle: "Консультація кардіолога · УЗД · Кабінет лікаря",
  address: "м. Івано-Франківськ, вул. Гетьмана Мазепи, 89",
  landmark: "Навпроти міської клінічної лікарні",
  lat: 48.915357,
  lng: 24.698551,
  phone: "+380 (98) 071 96 21",
  phone_raw: "+380980719621",
  email: "ehopuls.if@gmail.com",
  work_hours: "Пн–Пт: 12:00–17:00 · Сб–Нд: вихідні",
  equipment: "Philips EPIQ 5G · 3D ЕХО, Speckle Tracking, ЧСЕХО, 12-канальний Холтер",
};

const DEFAULT_GALLERY = [
  "/static/img/cabinet-4.jpg",
  "/static/img/cabinet-3.jpg",
  "/static/img/cabinet-2.jpg",
];

const DEFAULT_DOCTORS = [
  {
    id: "marta",
    is_lead: true,
    name: "Гудзенко Марта Олегівна",
    short_name: "Марта Гудзенко",
    role: "Лікар-кардіолог, лікар УЗД-діагностики",
    photo: "/static/img/doctor-marta.jpg",
    focus: [
      "Консультації кардіолога (первинні та повторні)",
      "Ехокардіографія (ЕХО, 3D-оцінка ФВ, Speckle Tracking)",
      "Черезстравохідна ехокардіографія (ЧСЕХО)",
      "УЗД сонних артерій та щитоподібної залози",
    ],
    bio: "Закінчила Львівський національний медичний університет імені Данила Галицького. Спеціалізація з кардіології, ультразвукової діагностики та МРТ серця. Пройшла 3-річне стажування у провідному кардіохірургічному центрі Польщі — Сілезькому центрі хвороб серця (SCCS, Zabrze).",
    extra_note: "Стаж 16 років · 2-га категорія з кардіології · Стажування SCCS, Zabrze (Польща)",
  },
  {
    id: "oleksiy",
    is_lead: false,
    name: "Скакун Олексій Зеновійович",
    short_name: "Олексій Скакун",
    role: "Лікар-кардіолог · Розшифровка Холтер ЕКГ",
    photo: "/static/img/doctor-oleksiy.jpg",
    focus: ["Розшифровка 12-канального Холтер ЕКГ (1–2 доби)"],
    bio: "У 2017 році закінчив з відзнакою ІФНМУ (медичний факультет). Проводить клінічну розшифровку записів 12-канального холтерівського моніторування ЕКГ.",
    extra_note: "",
  },
  {
    id: "diana",
    is_lead: false,
    name: "Хмелівська Діана Романівна",
    short_name: "Діана Хмелівська",
    role: "Медична сестра функціональної та ультразвукової діагностики",
    photo: "/static/img/doctor-diana.jpg",
    focus: [
      "Функціональна та ультразвукова діагностика (УЗД та ФД)",
      "Адміністрування запису та супровід пацієнтів кабінету",
    ],
    bio: "Встановлення добового холтерівського моніторування ЕКГ, зняття ЕКГ, ведення ультразвукових протоколів, асистування під час черезстравохідної ехокардіографії (ЧСЕХО) та експрес-аналіз холестерину з пальця.",
    extra_note: "",
  },
];

const DEFAULT_SERVICES = [
  { id: "echo_std", category: "Ехокардіографія", name: "Ехокардіографія (ЕХО серця)", price: 1000, duration: 30, doctors: ["marta"], prep: null, desc: "УЗД серця: камери, клапани, скоротлива функція." },
  { id: "echo_3d", category: "Ехокардіографія", name: "3D Ехокардіографія (3D ЕХО)", price: 1500, duration: 30, doctors: ["marta"], prep: null, desc: "Тривимірна оцінка фракції викиду (ФВ) та клапанного апарату." },
  { id: "echo_speckle", category: "Ехокардіографія", name: "Speckle Tracking ЕХО (оцінка деформації міокарда)", price: 1500, duration: 60, doctors: ["marta"], prep: null, desc: "Оцінка деформації міокарда всіх камер серця (орієнтовно 1 год)." },
  { id: "echo_tee", category: "Ехокардіографія", name: "Черезстравохідна ехокардіографія (ЧСЕХО)", price: 2000, duration: 60, doctors: ["marta"], prep: "Строго натщесерце: не їсти за 6 годин, не пити за 2 години до процедури.", desc: "Детальне дослідження глибоких структур серця та клапанів." },
  { id: "consult_primary", category: "Консультації", name: "Консультація кардіолога", price: 1000, duration: 30, doctors: ["marta"], prep: null, desc: "Огляд, розбір скарг та призначення лікування." },
  { id: "consult_repeat", category: "Консультації", name: "Повторна консультація кардіолога", price: 500, duration: 30, doctors: ["marta"], prep: null, desc: "Контроль динаміки та корекція терапії." },
  { id: "holter_12", category: "Холтер та ЕКГ", name: "Холтерівське моніторування ЕКГ (12-канальний)", price: 1800, duration: 30, doctors: ["marta"], prep: "Бажано прийняти душ перед візитом і прийти у вільному бавовняному одязі.", desc: "Добовий моніторинг серця (1–2 доби) з подальшою розшифровкою." },
  { id: "ecg", category: "Холтер та ЕКГ", name: "Електрокардіограма (ЕКГ)", price: 300, duration: 30, doctors: ["marta"], prep: null, desc: "Запис та розшифровка ЕКГ під час візиту." },
  { id: "us_carotid", category: "УЗД та тести", name: "УЗД сонних артерій (дуплексне сканування)", price: 700, duration: 30, doctors: ["marta"], prep: null, desc: "Оцінка кровотоку судин шиї та виявлення бляшок." },
  { id: "us_thyroid", category: "УЗД та тести", name: "УЗД щитоподібної залози", price: 500, duration: 30, doctors: ["marta"], prep: null, desc: "Оцінка структури та об’єму щитоподібної залози." },
  { id: "cholesterol_fast", category: "УЗД та тести", name: "Експрес-аналіз рівня холестерину (фаст-тест)", price: 300, duration: 30, doctors: ["marta"], prep: "Бажано не вживати жирну їжу за 4–6 годин до тесту.", desc: "Швидкий тест ліпідограми під час прийому." },
];

function buildSlotsRange(startHHMM, endHHMM) {
  const [sh, sm] = String(startHHMM || "12:00").split(":").map(Number);
  const [eh, em] = String(endHHMM || "17:00").split(":").map(Number);
  if ([sh, sm, eh, em].some(Number.isNaN)) return ["12:00","12:30","13:00","13:30","14:00","14:30","15:00","15:30","16:00","16:30"];
  const startMin = sh * 60 + sm;
  const endMin = eh * 60 + em;
  const slots = [];
  for (let m = startMin; m + 30 <= endMin; m += 30) {
    slots.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
  }
  return slots;
}

async function getScheduleConfig() {
  const [wdStart, wdEnd, satOpen, satStart, satEnd, sunOpen] = await Promise.all([
    getSetting("weekday_start", "12:00").catch(() => "12:00"),
    getSetting("weekday_end", "17:00").catch(() => "17:00"),
    getSetting("saturday_open", "0").catch(() => "0"),
    getSetting("saturday_start", "09:00").catch(() => "09:00"),
    getSetting("saturday_end", "14:00").catch(() => "14:00"),
    getSetting("sunday_open", "0").catch(() => "0"),
  ]);
  return {
    weekday_start: wdStart || "12:00",
    weekday_end: wdEnd || "17:00",
    saturday_open: satOpen === "1",
    saturday_start: satStart || "09:00",
    saturday_end: satEnd || "14:00",
    sunday_open: sunOpen === "1",
  };
}

function formatWorkHours(sc) {
  const parts = [`Пн–Пт: ${sc.weekday_start}–${sc.weekday_end}`];
  if (sc.saturday_open && sc.sunday_open) {
    parts.push(`Сб–Нд: ${sc.saturday_start}–${sc.saturday_end}`);
  } else if (sc.saturday_open) {
    parts.push(`Сб: ${sc.saturday_start}–${sc.saturday_end}`, "Нд: вихідний");
  } else if (sc.sunday_open) {
    parts.push("Сб: вихідний", `Нд: ${sc.saturday_start}–${sc.saturday_end}`);
  } else {
    parts.push("Сб–Нд: вихідні");
  }
  return parts.join(" · ");
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function sbAuthHeaders(extra = {}) {
  const h = { apikey: SUPABASE_KEY, ...extra };
  // Нові ключі sb_secret_ передаються через apikey, а класичні JWT (eyJ...) — також через Authorization: Bearer
  if (!SUPABASE_KEY.startsWith("sb_")) {
    h.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return h;
}

async function sb(path, opts = {}) {
  const headers = sbAuthHeaders({
    "Content-Type": "application/json",
    ...(opts.headers || {}),
  });
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { ...opts, headers });
  const text = await res.text();
  if (!res.ok) throw new Error(`Supabase ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

async function getSetting(key, def = "") {
  const rows = await sb(`settings?key=eq.${encodeURIComponent(key)}&select=value`);
  return rows?.[0]?.value ?? def;
}

async function setSetting(key, value) {
  await sb("settings?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify([{ key, value: String(value) }]),
  });
}

const DEFAULT_BOT_PREFS = {
  daily_enabled: true,
  daily_time: "11:00",
  pre1h_enabled: true,
  prep_enabled: true,
  prep_time: "16:50",
  eod_enabled: true,
  eod_time: "17:00",
  fri_audit_enabled: true,
  notify_new_login: true,
};

function normalizeHHMM(val, fallback) {
  const s = String(val || "").trim();
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : fallback;
}

function normalizeBotPrefs(raw) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    daily_enabled: src.daily_enabled !== undefined ? Boolean(src.daily_enabled) : DEFAULT_BOT_PREFS.daily_enabled,
    daily_time: normalizeHHMM(src.daily_time, DEFAULT_BOT_PREFS.daily_time),
    pre1h_enabled: src.pre1h_enabled !== undefined ? Boolean(src.pre1h_enabled) : DEFAULT_BOT_PREFS.pre1h_enabled,
    prep_enabled: src.prep_enabled !== undefined ? Boolean(src.prep_enabled) : DEFAULT_BOT_PREFS.prep_enabled,
    prep_time: normalizeHHMM(src.prep_time, DEFAULT_BOT_PREFS.prep_time),
    eod_enabled: src.eod_enabled !== undefined ? Boolean(src.eod_enabled) : DEFAULT_BOT_PREFS.eod_enabled,
    eod_time: normalizeHHMM(src.eod_time, DEFAULT_BOT_PREFS.eod_time),
    fri_audit_enabled: src.fri_audit_enabled !== undefined ? Boolean(src.fri_audit_enabled) : DEFAULT_BOT_PREFS.fri_audit_enabled,
    notify_new_login: src.notify_new_login !== undefined ? Boolean(src.notify_new_login) : DEFAULT_BOT_PREFS.notify_new_login,
  };
}

async function getBotPrefs() {
  try {
    const raw = await getSetting("bot_prefs_json", "{}");
    return normalizeBotPrefs(JSON.parse(raw || "{}"));
  } catch {
    return { ...DEFAULT_BOT_PREFS };
  }
}

async function verifyAdminPassword(pw) {
  const clean = String(pw || "");
  if (!clean) return false;
  const storedHash = await getSetting("admin_password_hash", "");
  const envPw = process.env.ADMIN_PASSWORD || "";
  return storedHash ? hashPw(clean) === storedHash : Boolean(envPw && clean === envPw);
}

function parseDeviceLabel(ua) {
  const s = String(ua || "");
  let os = "Невідомий пристрій";
  if (/iPhone/i.test(s)) os = "iPhone";
  else if (/iPad/i.test(s)) os = "iPad";
  else if (/Android/i.test(s)) os = "Android";
  else if (/Windows/i.test(s)) os = "Windows";
  else if (/Macintosh|Mac OS/i.test(s)) os = "macOS";
  else if (/Linux/i.test(s)) os = "Linux";

  let br = "";
  if (/Edg\//i.test(s)) br = "Edge";
  else if (/OPR\/|Opera/i.test(s)) br = "Opera";
  else if (/Chrome\/|CriOS\//i.test(s)) br = "Chrome";
  else if (/Firefox\/|FxiOS\//i.test(s)) br = "Firefox";
  else if (/Safari\//i.test(s)) br = "Safari";

  return br ? `${os} · ${br}` : os;
}

function hashPw(pw) {
  return crypto.pbkdf2Sync(pw, "ehopuls_v2_salt", 120000, 32, "sha256").toString("hex");
}

function signToken(ver = "1") {
  const exp = Date.now() + TOKEN_TTL_MS;
  const nonce = crypto.randomBytes(12).toString("hex");
  const payload = `${exp}.${nonce}.v${ver}`;
  const sig = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("hex");
  return `${payload}.${sig}`;
}

function verifyToken(token, currentVer = "1") {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3 && parts.length !== 4) return false;
  const expStr = parts[0];
  const nonce = parts[1];
  const verTag = parts.length === 4 ? parts[2] : "v1";
  const sig = parts[parts.length - 1];
  if (verTag !== `v${currentVer}`) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || Date.now() > exp) return false;
  const payload = parts.length === 4 ? `${expStr}.${nonce}.${verTag}` : `${expStr}.${nonce}`;
  const expected = crypto.createHmac("sha256", TOKEN_SECRET).update(payload).digest("hex");
  try {
    return crypto.timingSafeEqual(Buffer.from(sig, "hex"), Buffer.from(expected, "hex"));
  } catch {
    return false;
  }
}

async function sendTelegram(text, customToken, customChatId) {
  const enabled = customToken ? true : (await getSetting("telegram_enabled", process.env.TELEGRAM_BOT_TOKEN ? "1" : "0")) === "1";
  const token = customToken || (await getSetting("telegram_bot_token", "")) || process.env.TELEGRAM_BOT_TOKEN || "";
  const chatId = customChatId || (await getSetting("telegram_chat_id", "")) || process.env.TELEGRAM_CHAT_ID || "";
  if (!enabled || !token || !chatId) return;
  const body = new URLSearchParams({ chat_id: chatId, text, parse_mode: "HTML" });
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, { method: "POST", body });
  if (!res.ok) throw new Error(`Telegram ${res.status}`);
}

async function loadCatalog() {
  const clinic = structuredClone(DEFAULT_CLINIC);
  const doctors = structuredClone(DEFAULT_DOCTORS);
  const services = structuredClone(DEFAULT_SERVICES);
  let gallery = [...DEFAULT_GALLERY];

  const schedule = await getScheduleConfig();
  clinic.work_hours = formatWorkHours(schedule);

  let raw = "";
  try {
    raw = await getSetting("site_content_json", "");
  } catch (e) {
    console.error("loadCatalog settings read error:", e.message);
  }
  if (raw) {
    try {
      const ov = JSON.parse(raw);
      if (ov.clinic) {
        const mergedClinic = { ...ov.clinic };
        // Якщо в базі ще старий дефолтний рядок обладнання без Philips EPIQ 5G — підставляємо оновлений
        if (mergedClinic.equipment === "3D ЕХО, Speckle Tracking, ЧСЕХО, 12-канальний Холтер") {
          delete mergedClinic.equipment;
        }
        Object.assign(clinic, mergedClinic);
      }
      if (ov.doctors) {
        for (const d of doctors) {
          const ovDoc = ov.doctors[d.id];
          if (!ovDoc) continue;
          const clean = { ...ovDoc };
          if (d.id === "marta") {
            if (!clean.extra_note) delete clean.extra_note;
            if (clean.bio === "Проводить кардіологічний прийом та всі види ультразвукової діагностики серця і судин у кабінеті «ЕХО ПУЛЬС».") {
              delete clean.bio;
            }
          }
          Object.assign(d, clean);
        }
      }
      if (ov.service_prices) {
        for (const s of services) {
          if (ov.service_prices[s.id] !== undefined) s.price = Number(ov.service_prices[s.id]) || s.price;
        }
      }
      if (Array.isArray(ov.gallery) && ov.gallery.length > 0) gallery = ov.gallery;
    } catch {}
  }
  return { clinic, doctors, services, gallery, schedule };
}

function uaNowParts() {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Kyiv",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  });
  const [dateStr, timeStr] = fmt.format(new Date()).split(" ");
  return { dateStr, timeStr };
}

function hasVisitPassed(visitDate, visitTime, todayKyiv, nowKyiv) {
  if (!visitDate) return false;
  if (visitDate < todayKyiv) return true;
  if (visitDate > todayKyiv) return false;
  return String(visitTime || "00:00") <= nowKyiv;
}

function shiftIsoDate(iso, days) {
  const dt = new Date(`${iso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function calcAge(dobIso) {
  if (!dobIso || !/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return null;
  const [y, m, d] = dobIso.split("-").map(Number);
  const now = uaNowParts().dateStr.split("-").map(Number);
  let age = now[0] - y;
  if (now[1] < m || (now[1] === m && now[2] < d)) age -= 1;
  return age >= 0 && age <= 130 ? age : null;
}

function formatDobUa(dobIso) {
  if (!dobIso || !/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return "";
  const [y, m, d] = dobIso.split("-");
  return `${d}.${m}.${y}`;
}

async function getDobMap() {
  try {
    const raw = await getSetting("patient_dob_json", "{}");
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function saveDobForCode(code, dobIso) {
  if (!code || !dobIso || !/^\d{4}-\d{2}-\d{2}$/.test(dobIso)) return;
  const map = await getDobMap();
  map[code] = dobIso;
  await setSetting("patient_dob_json", JSON.stringify(map));
}

function attachDob(rows, dobMap) {
  return rows.map((r) => {
    const birth_date = dobMap[r.code] || "";
    return { ...r, birth_date, age: calcAge(birth_date) };
  });
}

function isHolterBooking(b) {
  return Boolean(b && (b.service_id === "holter_12" || String(b.service_name || "").includes("Холтер")));
}

function attachHolterFee(rows, store) {
  const byBk = (store && store.by_booking) || {};
  return (rows || []).map((r) => {
    if (!isHolterBooking(r)) return { ...r, skakun_fee: null, skakun_paid: false };
    const rec = byBk[String(r.id)] || {};
    return { ...r, skakun_fee: Number(rec.fee || 0), skakun_paid: Boolean(rec.paid) };
  });
}

async function getHolterStore() {
  try {
    const raw = await getSetting("holter_payouts_json", "{}");
    const parsed = JSON.parse(raw || "{}");
    return {
      by_booking: parsed.by_booking || {},
      manual: Array.isArray(parsed.manual) ? parsed.manual : [],
    };
  } catch {
    return { by_booking: {}, manual: [] };
  }
}

// ─── CHECKBOX ПРРО (API v1) ───
const CHECKBOX_API = "https://api.checkbox.ua/api/v1";

async function getCheckboxConfig() {
  const [enRaw, keyDb, pinDb] = await Promise.all([
    getSetting("checkbox_enabled", ""),
    getSetting("checkbox_license_key", ""),
    getSetting("checkbox_cashier_pin", ""),
  ]);
  const license_key = (keyDb || process.env.CHECKBOX_LICENSE_KEY || "").trim();
  const cashier_pin = (pinDb || process.env.CHECKBOX_CASHIER_PIN || "").trim();
  const configured = Boolean(license_key && cashier_pin);
  const enabled = enRaw === "" ? configured : enRaw === "1";
  return { enabled, configured, license_key, cashier_pin };
}

function maskSecret(s) {
  const str = String(s || "").trim();
  if (!str) return "";
  if (str.length <= 8) return "••••";
  return `${str.slice(0, 6)}…${str.slice(-4)}`;
}

async function getCheckboxReceiptsMap() {
  try {
    const raw = await getSetting("checkbox_receipts_json", "{}");
    const parsed = JSON.parse(raw || "{}");
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function saveCheckboxReceiptsMap(map) {
  await setSetting("checkbox_receipts_json", JSON.stringify(map || {}));
}

function attachReceipts(rows, receiptsMap) {
  const map = receiptsMap || {};
  return (rows || []).map((r) => ({ ...r, receipt: map[String(r.id)] || null }));
}

async function checkboxFetch(endpoint, { method = "GET", body = null, licenseKey = "", token = "", rawText = false, timeoutMs = 15000 } = {}) {
  const headers = {
    Accept: rawText ? "text/html" : "application/json",
    "Content-Type": "application/json",
    "User-Agent": "EhoPulsClinic/1.0 (https://ehopuls.if.ua)",
    "X-Client-Name": "EhoPulsClinic",
    "X-Client-Version": "1.0.0",
  };
  if (licenseKey) headers["X-License-Key"] = licenseKey;
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${CHECKBOX_API}${endpoint}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
      signal: ctrl.signal,
    });
    const text = await res.text();
    if (rawText) {
      if (!res.ok) throw new Error(`Checkbox HTML error (${res.status})`);
      return text;
    }
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      const msg =
        (data && typeof data === "object" && (data.message || data.detail || (Array.isArray(data.detail) ? data.detail[0]?.msg : ""))) ||
        (typeof data === "string" && data.slice(0, 180)) ||
        `Checkbox HTTP ${res.status}`;
      throw new Error(String(msg));
    }
    return data;
  } finally {
    clearTimeout(timer);
  }
}

async function checkboxSignIn(cfg) {
  const res = await checkboxFetch("/cashier/signinPinCode", {
    method: "POST",
    body: { pin_code: cfg.cashier_pin },
    licenseKey: cfg.license_key,
  });
  if (!res || !res.access_token) throw new Error("Не вдалося авторизувати касира в Checkbox");
  return res.access_token;
}

const sleepMs = (ms) => new Promise((r) => setTimeout(r, ms));

async function checkboxEnsureShiftOpen(cfg, token) {
  let cur = await checkboxFetch("/cashier/shift", { licenseKey: cfg.license_key, token });
  if (cur && cur.status === "OPENED") return cur;
  if (!cur || cur.status === "CLOSED") {
    await checkboxFetch("/shifts", { method: "POST", body: {}, licenseKey: cfg.license_key, token });
  }
  for (let i = 0; i < 16; i++) {
    await sleepMs(600);
    cur = await checkboxFetch("/cashier/shift", { licenseKey: cfg.license_key, token });
    if (cur && cur.status === "OPENED") return cur;
  }
  throw new Error("Касова зміна Checkbox ще відкривається — спробуйте ще раз через 2 секунди");
}

function buildCheckboxGoodsForBooking(bk, catalog) {
  const totalUah = Math.max(0, Math.round(Number(bk.price || 0)));
  const svcs = (catalog && catalog.services) || [];
  const parts = String(bk.service_name || "").split(" + ").map((x) => x.trim()).filter(Boolean);
  const matched = [];
  let sumMatched = 0;
  for (let i = 0; i < parts.length; i++) {
    const pName = parts[i];
    const found =
      svcs.find((s) => s.name === pName) ||
      (i === 0 ? svcs.find((s) => s.id === bk.service_id) : null);
    if (found && Number(found.price) > 0) {
      const pr = Math.round(Number(found.price));
      matched.push({ code: found.id, name: found.name, price_uah: pr });
      sumMatched += pr;
    }
  }
  if (matched.length > 0 && sumMatched === totalUah) {
    return matched.map((m) => ({
      good: { code: m.code, name: m.name, price: m.price_uah * 100 },
      quantity: 1000,
    }));
  }
  return [
    {
      good: {
        code: String(bk.service_id || "med_service"),
        name: String(bk.service_name || "Медична послуга"),
        price: totalUah * 100,
      },
      quantity: 1000,
    },
  ];
}

function addMinutes(hhmm, mins) {
  const [h, m] = hhmm.split(":").map(Number);
  const tot = h * 60 + m + mins;
  return `${String(Math.floor(tot / 60)).padStart(2, "0")}:${String(tot % 60).padStart(2, "0")}`;
}

async function getAvailableSlots(dateStr, duration = 30) {
  const dt = new Date(`${dateStr}T12:00:00Z`);
  if (Number.isNaN(dt.getTime())) return { date: dateStr, closed: true, slots: [] };
  const { dateStr: todayKyiv, timeStr: nowKyiv } = uaNowParts();
  if (dateStr < todayKyiv) return { date: dateStr, closed: true, past: true, slots: [] };
  const wd = dt.getUTCDay(); // 0=Sun, 6=Sat
  const sc = await getScheduleConfig();
  let allSlots = buildSlotsRange(sc.weekday_start, sc.weekday_end);
  if (wd === 0) allSlots = sc.sunday_open ? buildSlotsRange(sc.saturday_start, sc.saturday_end) : [];
  else if (wd === 6) allSlots = sc.saturday_open ? buildSlotsRange(sc.saturday_start, sc.saturday_end) : [];
  if (!allSlots.length) return { date: dateStr, closed: true, slots: [] };

  const blocks = await sb(`blocked_slots?block_date=eq.${encodeURIComponent(dateStr)}&select=block_time`);
  const blocked = new Set(blocks.map((b) => b.block_time));
  if (blocked.has("ALL")) return { date: dateStr, closed: true, slots: [] };

  const active = await sb(`bookings?visit_date=eq.${encodeURIComponent(dateStr)}&status=not.in.(cancelled,no_show)&select=visit_time,duration`);
  const busy = new Set(blocked);
  for (const r of active) {
    busy.add(r.visit_time);
    if (r.duration >= 60) {
      const idx = allSlots.indexOf(r.visit_time);
      if (idx >= 0 && idx + 1 < allSlots.length) busy.add(allSlots[idx + 1]);
    }
  }

  const isToday = dateStr === todayKyiv;
  const cutoff = addMinutes(nowKyiv, 20);

  const slots = allSlots.map((t, i) => {
    let available = true;
    let reason = null;
    if (isToday && t <= cutoff) {
      available = false;
      reason = "past";
    } else if (busy.has(t)) {
      available = false;
      reason = "booked";
    } else if (duration >= 60) {
      if (i + 1 >= allSlots.length || addMinutes(t, 30) !== allSlots[i + 1] || busy.has(allSlots[i + 1])) {
        available = false;
        reason = "need_60";
      }
    }
    return { time: t, available, reason };
  });

  return { date: dateStr, closed: false, slots };
}

async function handleWebRequest(req) {
  if (!SUPABASE_URL || !SUPABASE_KEY) {
    return json({ error: "Не налаштовано SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY у Netlify" }, 500);
  }

  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method.toUpperCase();
  const rawAdminToken = (req.headers.get("x-admin-token") || "").trim();
  let isAdmin = false;
  if (rawAdminToken && path.startsWith("/api/admin/")) {
    const curVer = await getSetting("auth_token_version", "1").catch(() => "1");
    isAdmin = verifyToken(rawAdminToken, curVer);
  }

  try {
    // ─── HEALTH CHECK & KEEPALIVE ───
    if (method === "GET" && (path === "/api/health" || path === "/api/keepalive")) {
      try {
        await sb("settings?select=key&limit=1");
        return json({ ok: true, db: "connected" });
      } catch (dbErr) {
        return json({ ok: false, error: "Database connection failed" }, 500);
      }
    }


    // ─── AUTOMATIC TELEGRAM REMINDERS & KEEPALIVE CRON ───
    if ((method === "GET" || method === "POST") && path === "/api/cron-reminders") {
      const result = await runRemindersCron();
      return json(result);
    }

    // ─── PUBLIC API ───
    if (method === "GET" && path === "/api/viber") {
      let digits = String(url.searchParams.get("p") || "").replace(/\D/g, "");
      if (digits.startsWith("0") && digits.length === 10) digits = "38" + digits;
      else if (digits.length === 9) digits = "380" + digits;
      if (digits.length < 9 || digits.length > 15) {
        return new Response("Некоректний номер телефону", { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      }
      const viberUrl = `viber://chat?number=%2B${digits}`;
      const html = `<!DOCTYPE html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Відкрити Viber · ЕХО ПУЛЬС</title><meta http-equiv="refresh" content="0;url=${viberUrl}"><style>body{font-family:system-ui,-apple-system,sans-serif;background:#f6f3ee;color:#11171b;display:flex;min-height:100svh;align-items:center;justify-content:center;margin:0;padding:20px;text-align:center}.box{background:#fff;padding:28px 24px;border-radius:16px;max-width:340px;width:100%;box-shadow:0 12px 32px rgba(0,0,0,.08)}a{display:inline-block;margin-top:16px;padding:12px 22px;border-radius:999px;background:#7360f2;color:#fff;text-decoration:none;font-weight:600}</style></head><body><div class="box"><h2 style="margin:0 0 8px;font-size:1.15rem;">Перехід у Viber…</h2><p style="margin:0;color:#5a656d;font-size:.9rem;">+${digits}</p><a href="${viberUrl}">Відкрити чат у Viber ↗</a></div><script>window.location.replace("${viberUrl}");</script></body></html>`;
      return new Response(html, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    if (method === "GET" && path === "/api/catalog") {
      return json(await loadCatalog());
    }

    if (method === "GET" && path === "/api/slots") {
      const dateStr = url.searchParams.get("date") || uaNowParts().dateStr;
      const serviceId = url.searchParams.get("service_id") || "";
      const cat = await loadCatalog();
      const svc = cat.services.find((s) => s.id === serviceId);
      return json(await getAvailableSlots(dateStr, svc?.duration || 30));
    }

    if (method === "POST" && (path === "/api/bookings" || path === "/api/admin/bookings")) {
      const allowAdmin = path === "/api/admin/bookings";
      if (allowAdmin && !isAdmin) return json({ error: "Потрібна авторизація" }, 401);
      const body = await req.json();
      const name = String(body.patient_name || "").trim().slice(0, 120);
      const phone = String(body.patient_phone || "").trim().slice(0, 32);
      const serviceId = String(body.service_id || "").trim().slice(0, 64);
      const visitDate = String(body.visit_date || "").trim().slice(0, 10);
      const visitTime = String(body.visit_time || "").trim().slice(0, 5);
      const notes = String(body.notes || "").trim().slice(0, 500);
      const birthDate = String(body.birth_date || "").trim().slice(0, 10);
      const isUnplanned = Boolean(body.unplanned);

      if (name.length < 2) return json({ error: "Вкажіть ім’я та прізвище" }, 400);
      if (phone.length < 7) return json({ error: "Вкажіть коректний номер телефону" }, 400);

      const cat = await loadCatalog();
      const svc = cat.services.find((s) => s.id === serviceId);
      if (!svc) return json({ error: "Оберіть послугу" }, 400);
      if (!visitDate || !visitTime) return json({ error: "Оберіть дату та час" }, 400);

      if (!allowAdmin || !isUnplanned) {
        if (visitDate < uaNowParts().dateStr) {
          return json({ error: "Неможливо записатись на минулу дату. Оберіть актуальний день." }, 400);
        }
        const avail = await getAvailableSlots(visitDate, svc.duration);
        const slot = avail.slots.find((s) => s.time === visitTime);
        if (!slot || !slot.available) {
          if (slot?.reason === "need_60") {
            return json(
              { error: "Ця процедура триває приблизно 1 годину (2 суміжні слоти по 30 хв). Сусідній час уже зайнятий або прийом закінчується раніше — оберіть іншу годину." },
              409
            );
          }
          return json({ error: "Обраний час вже зайнято. Виберіть інший слот." }, 409);
        }
      }

      const last = await sb("bookings?select=id&order=id.desc&limit=1");
      const code = `EP-${(last?.[0]?.id || 0) + 1001}`;
      const source = allowAdmin ? body.source || "phone" : "website";
      const status = allowAdmin ? body.status || "confirmed" : "new";
      const paymentStatus = allowAdmin ? body.payment_status || "unpaid" : "unpaid";
      const paidAmount = allowAdmin ? Math.max(0, Number(body.paid_amount ?? (paymentStatus === "unpaid" ? 0 : svc.price)) || 0) : 0;

      const created = await sb("bookings", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify([{
          code,
          patient_name: name,
          patient_phone: phone,
          service_id: svc.id,
          service_name: svc.name,
          doctor_id: "marta",
          doctor_name: "Гудзенко Марта Олегівна",
          visit_date: visitDate,
          visit_time: visitTime,
          duration: svc.duration,
          price: svc.price,
          source,
          status,
          payment_status: paymentStatus,
          paid_amount: paidAmount,
          notes,
        }]),
      });
      const booking = created[0];

      if (birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)) {
        await saveDobForCode(code, birthDate).catch(() => {});
        booking.birth_date = birthDate;
        booking.age = calcAge(birthDate);
      }

      const ageVal = calcAge(birthDate);
      const dobLine = birthDate && /^\d{4}-\d{2}-\d{2}$/.test(birthDate)
        ? `\n🎂 ДН: ${formatDobUa(birthDate)}${ageVal !== null ? ` (${ageVal} р.)` : ""}`
        : "";
      const durText = svc.duration >= 60 ? "1 год" : "30 хв";
      const prepLine = svc.prep ? `\n⚠️ <i>Підготовка: ${svc.prep}</i>` : "";
      const payLabel = paymentStatus === "cash" ? " · 💵 Готівка" : paymentStatus === "card" ? " · 💳 Карта" : "";
      const header =
        source === "website"
          ? `🫀 <b>Новий онлайн-запис ${code} — ЕХО ПУЛЬС</b>`
          : isUnplanned
          ? `⚡ <b>Позаплановий запис ${code} (адмінка)</b>`
          : `📞 <b>Новий запис ${code} (внесено в адмінці)</b>`;

      await sendTelegram(
        `${header}\n📅 <b>${escHtml(visitDate)} о ${escHtml(visitTime)}</b> (~${durText})\n🩺 ${escHtml(svc.name)} (${svc.price} грн${payLabel})\n👤 ${escHtml(name)}${dobLine}\n📱 <code>${escHtml(phone)}</code>${notes ? `\n💬 ${escHtml(notes)}` : ""}${prepLine}`
      ).catch(() => {});

      return json({ ok: true, booking, prep: svc.prep }, 201);
    }

    if (method === "POST" && path === "/api/callback") {
      const body = await req.json();
      const phone = String(body.patient_phone || "").trim().slice(0, 32);
      const name = String(body.patient_name || "").trim().slice(0, 120) || "Пацієнт (зворотний дзвінок)";
      const comment = String(body.comment || "").trim().slice(0, 500);
      if (phone.length < 7) return json({ error: "Вкажіть коректний номер телефону" }, 400);

      const created = await sb("callbacks", {
        method: "POST",
        headers: { Prefer: "return=representation" },
        body: JSON.stringify([{ patient_name: name, patient_phone: phone, comment, status: "new" }]),
      });

      await sendTelegram(
        `📞 <b>Запит на дзвінок — ЕХО ПУЛЬС</b>\n👤 ${escHtml(name)}\n📱 <code>${escHtml(phone)}</code>${comment ? `\n💬 ${escHtml(comment)}` : ""}`
      ).catch(() => {});

      return json({ ok: true, id: created[0].id }, 201);
    }

    // ─── ADMIN AUTH (with DB progressive brute-force protection: 3 спроби → 1 → 5 → 15 → 30 → 60 хв) ───
    if (method === "POST" && path === "/api/admin/login") {
      const ip = (req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
      const attRows = await sb(`login_attempts?ip=eq.${encodeURIComponent(ip)}`).catch(() => []);
      const att = attRows?.[0];
      const now = Date.now();
      let fails = 0;

      if (att && att.window_start) {
        const lastFailMs = new Date(att.window_start).getTime();
        if (Number.isFinite(lastFailMs) && now - lastFailMs < LOGIN_RESET_MS) {
          fails = Number(att.fails || 0);
          if (fails >= LOGIN_FREE_ATTEMPTS) {
            const stepIdx = Math.min(fails - LOGIN_FREE_ATTEMPTS, LOGIN_LOCK_STEPS_MIN.length - 1);
            const lockMs = LOGIN_LOCK_STEPS_MIN[stepIdx] * 60 * 1000;
            const remainMs = (lastFailMs + lockMs) - now;
            if (remainMs > 0) {
              const remainText = remainMs < 60000
                ? `${Math.ceil(remainMs / 1000)} сек.`
                : `${Math.ceil(remainMs / 60000)} хв.`;
              return json({ error: `Забагато невдалих спроб. Спробуйте через ${remainText}` }, 429);
            }
          }
        }
      }

      const body = await req.json();
      const pw = String(body.password || "");
      const ok = await verifyAdminPassword(pw);

      if (!ok) {
        const nextFails = fails + 1;
        await sb("login_attempts?on_conflict=ip", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates" },
          body: JSON.stringify([{ ip, fails: nextFails, window_start: new Date(now).toISOString() }]),
        }).catch(() => {});

        if (nextFails >= LOGIN_FREE_ATTEMPTS) {
          const stepIdx = Math.min(nextFails - LOGIN_FREE_ATTEMPTS, LOGIN_LOCK_STEPS_MIN.length - 1);
          const lockMin = LOGIN_LOCK_STEPS_MIN[stepIdx];
          return json({ error: `Невірний пароль. Вхід тимчасово обмежено на ${lockMin} хв.` }, 429);
        }
        const left = LOGIN_FREE_ATTEMPTS - nextFails;
        return json({ error: `Невірний пароль (залишилось спроб: ${left})` }, 401);
      }

      await sb(`login_attempts?ip=eq.${encodeURIComponent(ip)}`, { method: "DELETE" }).catch(() => {});
      const [curVer, botPrefs] = await Promise.all([
        getSetting("auth_token_version", "1").catch(() => "1"),
        getBotPrefs().catch(() => ({ ...DEFAULT_BOT_PREFS })),
      ]);

      if (botPrefs.notify_new_login) {
        const { dateStr, timeStr } = uaNowParts();
        const device = parseDeviceLabel(req.headers.get("user-agent") || "");
        await sendTelegram(
          `🔐 <b>Вхід в адмінку — ЕХО ПУЛЬС</b>\n📱 Пристрій: <b>${device}</b>\n🌐 IP: <code>${ip}</code>\n🕒 ${dateStr} о ${timeStr}`
        ).catch(() => {});
      }

      return json({ ok: true, token: signToken(curVer) });
    }

    // ─── PROTECTED ADMIN ENDPOINTS ───
    if (path.startsWith("/api/admin/")) {
      if (!isAdmin) return json({ error: "Потрібна авторизація" }, 401);

      if (method === "GET" && path === "/api/admin/holter") {
        const fromParam = (url.searchParams.get("from") || "").slice(0, 10);
        const toParam = (url.searchParams.get("to") || "").slice(0, 10);
        const monthPrefix = (url.searchParams.get("month") || uaNowParts().dateStr.slice(0, 7)).slice(0, 7);
        const useRange = /^\d{4}-\d{2}-\d{2}$/.test(fromParam) && /^\d{4}-\d{2}-\d{2}$/.test(toParam);
        const bkFilter = useRange
          ? `visit_date=gte.${encodeURIComponent(fromParam)}&visit_date=lte.${encodeURIComponent(toParam)}`
          : `visit_date=like.${encodeURIComponent(monthPrefix)}*`;

        const [holterBookings, rawStore] = await Promise.all([
          sb(`bookings?or=(service_id.eq.holter_12,service_name.ilike.*Холтер*)&${bkFilter}&status=not.in.(cancelled,no_show)&order=visit_date.asc,visit_time.asc&limit=2000`),
          getSetting("holter_payouts_json", "{}").catch(() => "{}"),
        ]);
        let store = { by_booking: {}, manual: [] };
        try {
          const parsed = JSON.parse(rawStore || "{}");
          store = {
            by_booking: parsed.by_booking || {},
            manual: Array.isArray(parsed.manual) ? parsed.manual : [],
          };
        } catch {}

        const items = holterBookings.map((b) => {
          const rec = store.by_booking[String(b.id)] || {};
          return {
            key: `b_${b.id}`,
            kind: "booking",
            booking_id: b.id,
            code: b.code,
            visit_date: b.visit_date,
            visit_time: b.visit_time,
            patient_name: b.patient_name,
            patient_phone: b.patient_phone,
            total_price: Number(b.price || 1800),
            fee: rec.fee !== undefined ? Number(rec.fee) : 0,
            paid: Boolean(rec.paid),
            note: rec.note || "",
          };
        });

        for (const m of store.manual) {
          const md = String(m.visit_date || "").slice(0, 10);
          const inRange = useRange ? (md >= fromParam && md <= toParam) : md.startsWith(monthPrefix);
          if (inRange) {
            items.push({
              key: m.id,
              kind: "manual",
              manual_id: m.id,
              code: "Вручну",
              visit_date: m.visit_date,
              visit_time: m.visit_time || "",
              patient_name: m.patient_name || "Пацієнт",
              patient_phone: m.patient_phone || "",
              total_price: Number(m.total_price || 1800),
              fee: Number(m.fee || 0),
              paid: Boolean(m.paid),
              note: m.note || "",
            });
          }
        }

        items.sort((a, b) => (a.visit_date + a.visit_time).localeCompare(b.visit_date + b.visit_time));

        const total_fee = items.reduce((s, x) => s + (Number(x.fee) || 0), 0);
        const paid_fee = items.filter((x) => x.paid).reduce((s, x) => s + (Number(x.fee) || 0), 0);
        const unpaid_fee = total_fee - paid_fee;
        const clinic_total = items.reduce((s, x) => s + (Number(x.total_price) || 0), 0);

        return json({
          month: monthPrefix,
          from: useRange ? fromParam : `${monthPrefix}-01`,
          to: useRange ? toParam : `${monthPrefix}-31`,
          items,
          summary: {
            count: items.length,
            clinic_total,
            total_fee,
            paid_fee,
            unpaid_fee,
          },
        });
      }

      if (method === "POST" && path === "/api/admin/holter") {
        const body = await req.json();
        let store = { by_booking: {}, manual: [] };
        try {
          const parsed = JSON.parse((await getSetting("holter_payouts_json", "{}")) || "{}");
          store = {
            by_booking: parsed.by_booking || {},
            manual: Array.isArray(parsed.manual) ? parsed.manual : [],
          };
        } catch {}

        if ((body.action === "mark_month_paid" && body.month) || (body.action === "mark_period_paid" && body.from && body.to)) {
          const useRange = body.action === "mark_period_paid";
          const fromD = String(body.from || "").slice(0, 10);
          const toD = String(body.to || "").slice(0, 10);
          const monthPrefix = String(body.month || "").slice(0, 7);
          const bkFilter = useRange
            ? `visit_date=gte.${encodeURIComponent(fromD)}&visit_date=lte.${encodeURIComponent(toD)}`
            : `visit_date=like.${encodeURIComponent(monthPrefix)}*`;
          const holterBookings = await sb(
            `bookings?or=(service_id.eq.holter_12,service_name.ilike.*Холтер*)&${bkFilter}&status=not.in.(cancelled,no_show)&select=id&limit=2000`
          );
          for (const b of holterBookings) {
            const k = String(b.id);
            const cur = store.by_booking[k] || { fee: 0, paid: false, note: "" };
            if (Number(cur.fee) > 0) store.by_booking[k] = { ...cur, paid: true };
          }
          for (const m of store.manual) {
            const md = String(m.visit_date || "").slice(0, 10);
            const inRange = useRange ? (md >= fromD && md <= toD) : md.startsWith(monthPrefix);
            if (inRange && Number(m.fee) > 0) {
              m.paid = true;
            }
          }
        } else if (body.kind === "manual_add") {
          const visit_date = String(body.visit_date || "").trim();
          const patient_name = String(body.patient_name || "").trim();
          if (!visit_date || patient_name.length < 2) {
            return json({ error: "Вкажіть дату та ПІБ пацієнта" }, 400);
          }
          store.manual.push({
            id: `m_${Date.now()}_${crypto.randomBytes(2).toString("hex")}`,
            visit_date,
            visit_time: String(body.visit_time || "").trim(),
            patient_name,
            patient_phone: String(body.patient_phone || "").trim(),
            total_price: Math.max(0, Number(body.total_price || 1800)),
            fee: Math.max(0, Number(body.fee || 0)),
            paid: Boolean(body.paid),
            note: String(body.note || "").trim(),
          });
        } else if (body.kind === "manual_update" && body.manual_id) {
          const item = store.manual.find((m) => m.id === body.manual_id);
          if (!item) return json({ error: "Запис не знайдено" }, 404);
          if (body.fee !== undefined) item.fee = Math.max(0, Number(body.fee) || 0);
          if (body.paid !== undefined) item.paid = Boolean(body.paid);
          if (body.note !== undefined) item.note = String(body.note || "").trim();
        } else if (body.booking_id !== undefined) {
          const k = String(body.booking_id);
          const cur = store.by_booking[k] || { fee: 0, paid: false, note: "" };
          store.by_booking[k] = {
            fee: body.fee !== undefined ? Math.max(0, Number(body.fee) || 0) : cur.fee,
            paid: body.paid !== undefined ? Boolean(body.paid) : cur.paid,
            note: body.note !== undefined ? String(body.note || "").trim() : cur.note,
          };
        } else {
          return json({ error: "Некоректний запит" }, 400);
        }

        await setSetting("holter_payouts_json", JSON.stringify(store));
        return json({ ok: true });
      }

      if (method === "DELETE" && path.startsWith("/api/admin/holter/")) {
        const mid = path.split("/").pop();
        let store = { by_booking: {}, manual: [] };
        try {
          const parsed = JSON.parse((await getSetting("holter_payouts_json", "{}")) || "{}");
          store = {
            by_booking: parsed.by_booking || {},
            manual: Array.isArray(parsed.manual) ? parsed.manual : [],
          };
        } catch {}
        store.manual = store.manual.filter((m) => m.id !== mid);
        await setSetting("holter_payouts_json", JSON.stringify(store));
        return json({ ok: true });
      }

      if (method === "GET" && path === "/api/admin/export-year") {
        const yearStr = (url.searchParams.get("year") || uaNowParts().dateStr.slice(0, 4)).slice(0, 4);
        const [rows, rawStore, dobMap] = await Promise.all([
          sb(`bookings?visit_date=like.${encodeURIComponent(yearStr)}-*&order=visit_date.asc,visit_time.asc&limit=5000`),
          getSetting("holter_payouts_json", "{}").catch(() => "{}"),
          getDobMap(),
        ]);
        let store = { by_booking: {}, manual: [] };
        try {
          const parsed = JSON.parse(rawStore || "{}");
          store = {
            by_booking: parsed.by_booking || {},
            manual: Array.isArray(parsed.manual) ? parsed.manual : [],
          };
        } catch {}

        const holterItems = rows
          .filter((b) => isHolterBooking(b) && b.status !== "cancelled" && b.status !== "no_show")
          .map((b) => {
            const rec = store.by_booking[String(b.id)] || {};
            return {
              visit_date: b.visit_date,
              code: b.code,
              patient_name: b.patient_name,
              total_price: Number(b.price || 1800),
              fee: rec.fee !== undefined ? Number(rec.fee) : 0,
              paid: Boolean(rec.paid),
              note: rec.note || "",
            };
          });
        for (const m of store.manual) {
          if (String(m.visit_date || "").startsWith(yearStr + "-")) {
            holterItems.push({
              visit_date: m.visit_date,
              code: "Вручну",
              patient_name: m.patient_name || "Пацієнт",
              total_price: Number(m.total_price || 1800),
              fee: Number(m.fee || 0),
              paid: Boolean(m.paid),
              note: m.note || "",
            });
          }
        }
        holterItems.sort((a, b) => a.visit_date.localeCompare(b.visit_date));
        return json({ year: yearStr, bookings: attachHolterFee(attachDob(rows, dobMap), store), holter_items: holterItems });
      }

      if (method === "GET" && path === "/api/admin/export") {
        const fromParam = (url.searchParams.get("from") || "").slice(0, 10);
        const toParam = (url.searchParams.get("to") || "").slice(0, 10);
        const monthPrefix = (url.searchParams.get("month") || uaNowParts().dateStr.slice(0, 7)).slice(0, 7);
        const useRange = /^\d{4}-\d{2}-\d{2}$/.test(fromParam) && /^\d{4}-\d{2}-\d{2}$/.test(toParam);
        const bkFilter = useRange
          ? `visit_date=gte.${encodeURIComponent(fromParam)}&visit_date=lte.${encodeURIComponent(toParam)}`
          : `visit_date=like.${encodeURIComponent(monthPrefix)}*`;

        const [rows, store, dobMap] = await Promise.all([
          sb(`bookings?${bkFilter}&order=visit_date.asc,visit_time.asc&limit=5000`),
          getHolterStore(),
          getDobMap(),
        ]);
        const holterBookingFees = rows
          .filter((b) => isHolterBooking(b) && b.status !== "cancelled" && b.status !== "no_show")
          .reduce((s, b) => s + Number(store.by_booking[String(b.id)]?.fee || 0), 0);
        const holterManualFees = store.manual
          .filter((m) => {
            const md = String(m.visit_date || "").slice(0, 10);
            return useRange ? (md >= fromParam && md <= toParam) : md.startsWith(monthPrefix);
          })
          .reduce((s, m) => s + Number(m.fee || 0), 0);
        return json({
          month: monthPrefix,
          from: useRange ? fromParam : `${monthPrefix}-01`,
          to: useRange ? toParam : `${monthPrefix}-31`,
          bookings: attachHolterFee(attachDob(rows, dobMap), store),
          skakun_total: holterBookingFees + holterManualFees,
        });
      }

      if (method === "GET" && path === "/api/admin/finance") {
        const todayStr = uaNowParts().dateStr;
        const fromDate = (url.searchParams.get("from") || todayStr.slice(0, 7) + "-01").slice(0, 10);
        const toDate = (url.searchParams.get("to") || todayStr).slice(0, 10);

        const [rows, store, dobMap] = await Promise.all([
          sb(`bookings?visit_date=gte.${encodeURIComponent(fromDate)}&visit_date=lte.${encodeURIComponent(toDate)}&order=visit_date.asc,visit_time.asc&limit=5000`),
          getHolterStore(),
          getDobMap(),
        ]);

        const enriched = attachHolterFee(attachDob(rows, dobMap), store);
        const active = enriched.filter((r) => r.status !== "cancelled" && r.status !== "no_show");

        let cash = 0, card = 0, unpaid = 0, webCount = 0, phoneCount = 0;
        const byServiceMap = {};
        const byDateMap = {};

        const ensureDay = (d) => {
          if (!byDateMap[d]) byDateMap[d] = { date: d, count: 0, cash: 0, card: 0, paid_total: 0, unpaid: 0, skakun_fee: 0, net: 0 };
          return byDateMap[d];
        };

        for (const r of active) {
          if (r.source === "phone") phoneCount += 1;
          else webCount += 1;
          const day = ensureDay(r.visit_date);
          day.count += 1;

          const paidAmt = Number(r.paid_amount || 0);
          if (r.payment_status === "cash") {
            cash += paidAmt;
            day.cash += paidAmt;
            day.paid_total += paidAmt;
          } else if (r.payment_status === "card") {
            card += paidAmt;
            day.card += paidAmt;
            day.paid_total += paidAmt;
          } else {
            const exp = Number(r.price || 0);
            unpaid += exp;
            day.unpaid += exp;
          }

          const sKey = r.service_id || r.service_name;
          if (!byServiceMap[sKey]) {
            byServiceMap[sKey] = { service_id: r.service_id, service_name: r.service_name, count: 0, paid_total: 0, unpaid_total: 0 };
          }
          byServiceMap[sKey].count += 1;
          if (r.payment_status === "cash" || r.payment_status === "card") byServiceMap[sKey].paid_total += paidAmt;
          else byServiceMap[sKey].unpaid_total += Number(r.price || 0);
        }

        // Розшифровки Холтерів (Скакун О. З.) за цей самий період
        let holterCount = 0, skakunTotal = 0, skakunPaid = 0;
        const holterItems = [];
        for (const b of active) {
          if (isHolterBooking(b)) {
            const rec = store.by_booking[String(b.id)] || {};
            const fee = Number(rec.fee || 0);
            const paid = Boolean(rec.paid);
            holterCount += 1;
            skakunTotal += fee;
            if (paid) skakunPaid += fee;
            ensureDay(b.visit_date).skakun_fee += fee;
            holterItems.push({ visit_date: b.visit_date, code: b.code, patient_name: b.patient_name, total_price: Number(b.price || 1800), fee, paid, note: rec.note || "" });
          }
        }
        for (const m of store.manual) {
          const md = String(m.visit_date || "").slice(0, 10);
          if (md >= fromDate && md <= toDate) {
            const fee = Number(m.fee || 0);
            const paid = Boolean(m.paid);
            holterCount += 1;
            skakunTotal += fee;
            if (paid) skakunPaid += fee;
            ensureDay(md).skakun_fee += fee;
            holterItems.push({ visit_date: md, code: "Вручну", patient_name: m.patient_name || "Пацієнт", total_price: Number(m.total_price || 1800), fee, paid, note: m.note || "" });
          }
        }

        const paidTotal = cash + card;
        const byDate = Object.values(byDateMap)
          .map((d) => ({ ...d, net: d.paid_total - d.skakun_fee }))
          .sort((a, b) => b.date.localeCompare(a.date));
        const byService = Object.values(byServiceMap).sort((a, b) => b.paid_total - a.paid_total || b.count - a.count);

        return json({
          from: fromDate,
          to: toDate,
          summary: {
            count: active.length,
            website_count: webCount,
            phone_count: phoneCount,
            cash,
            card,
            paid_total: paidTotal,
            unpaid_expected: unpaid,
            holter_count: holterCount,
            skakun_total: skakunTotal,
            skakun_paid: skakunPaid,
            skakun_unpaid: skakunTotal - skakunPaid,
            net_total: paidTotal - skakunTotal,
          },
          by_service: byService,
          by_date: byDate,
          bookings: enriched,
          holter_items: holterItems,
        });
      }

      if (method === "POST" && path === "/api/admin/send-reminders-digest") {
        const body = await req.json().catch(() => ({}));
        const { dateStr: todayKyiv, timeStr: nowKyiv } = uaNowParts();
        const targetDate = String(body.date || shiftIsoDate(todayKyiv, 1)).slice(0, 10);
        const [rows, holterStore] = await Promise.all([
          sb(`bookings?visit_date=eq.${encodeURIComponent(targetDate)}&status=not.in.(cancelled,no_show)&order=visit_time.asc,id.asc`),
          getHolterStore(),
        ]);
        if (!rows.length) {
          return json({ ok: true, count: 0, date: targetDate, message: `На ${targetDate} активних записів немає.` });
        }

        const buildHolterFeeAlert = (list) => {
          const missing = list.filter((b) => {
            if (!isHolterBooking(b)) return false;
            const rec = holterStore.by_booking[String(b.id)] || {};
            return !(Number(rec.fee) > 0);
          });
          if (!missing.length) return "";
          const items = missing.map((b) => `• ${escHtml(b.patient_name)} (${escHtml(b.visit_time)})`).join("\n");
          return `\n\n🫀 <b>Холтер · Скакун О. З. (не вказано суму):</b>\n${items}\n<i>Вкажіть суму за розшифровку в адмінці (вкладка «🫀 Холтер · Скакун»).</i>`;
        };

        const payIcon = (b) =>
          b.payment_status === "cash"
            ? `💵 Готівка (${b.paid_amount} грн)`
            : b.payment_status === "card"
            ? `💳 Карта (${b.paid_amount} грн)`
            : `⏳ Не закрито`;

        const formatPastLine = (b, idx) =>
          `${idx + 1}. <b>${escHtml(b.visit_time)}</b> — ${escHtml(b.patient_name)}\n   🩺 ${escHtml(b.service_name)}\n   ${payIcon(b)}`;

        const formatFutureLine = (b, idx) => {
          const prepHint =
            b.service_id === "echo_tee"
              ? " ⚠️ <i>ЧСЕХО: натщесерце (6 год їжа / 2 год вода)</i>"
              : b.service_id === "holter_12"
              ? " ℹ️ <i>Холтер: душ + вільна футболка</i>"
              : "";
          return `${idx + 1}. <b>${escHtml(b.visit_time)}</b> (${b.duration || 30} хв) — ${escHtml(b.patient_name)}\n   🩺 ${escHtml(b.service_name)}\n   📱 <code>${escHtml(b.patient_phone)}</code>${prepHint}`;
        };

        const buildCashSummary = (list) => {
          const c = list.filter((b) => b.payment_status === "cash").reduce((s, b) => s + Number(b.paid_amount || 0), 0);
          const k = list.filter((b) => b.payment_status === "card").reduce((s, b) => s + Number(b.paid_amount || 0), 0);
          const unclosed = list.filter((b) => b.payment_status === "unpaid").length;
          const unclosedLine = unclosed
            ? `\n\n⚠️ <b>Незакриті записи (${unclosed}):</b> перейдіть в адмінку та оберіть, чим оплатили пацієнти — готівкою чи картою (фільтр «Не закриті»).`
            : `\n\n✅ Усі записи за цей день закриті.`;
          return `\n\n💵 Готівка: <b>${c.toLocaleString("uk-UA")} грн</b> · 💳 Карта: <b>${k.toLocaleString("uk-UA")} грн</b>\n💰 <b>Разом каса: ${(c + k).toLocaleString("uk-UA")} грн</b>${unclosedLine}`;
        };

        let text = "";
        if (targetDate < todayKyiv) {
          text =
            `📋 <b>Підсумок записів за ${targetDate} — ${rows.length} пац.</b>\n\n` +
            rows.map(formatPastLine).join("\n\n") +
            buildCashSummary(rows) +
            buildHolterFeeAlert(rows) +
            `\n\n👉 Адмінка: https://ehopuls.if.ua/admin`;
        } else if (targetDate === todayKyiv) {
          const upcoming = rows.filter((b) => String(b.visit_time || "") > nowKyiv);
          const passed = rows.filter((b) => String(b.visit_time || "") <= nowKyiv);
          if (upcoming.length > 0) {
            const passedNote = passed.length ? `\n\n<i>(Раніше сьогодні вже пройшло візитів: ${passed.length})</i>` : "";
            text =
              `🔔 <b>Сьогодні (${targetDate}) ще попереду — ${upcoming.length} пац.</b>\n\n` +
              upcoming.map(formatFutureLine).join("\n\n") +
              passedNote +
              `\n\n👉 Адмінка: https://ehopuls.if.ua/admin`;
          } else {
            text =
              `📋 <b>Підсумок за сьогодні (${targetDate}) — усі візити вже завершились (${passed.length} пац.):</b>\n\n` +
              passed.map(formatPastLine).join("\n\n") +
              buildCashSummary(passed) +
              buildHolterFeeAlert(passed) +
              `\n\n👉 Адмінка: https://ehopuls.if.ua/admin`;
          }
        } else {
          text =
            `🔔 <b>Розклад на ${targetDate} — ${rows.length} пац.</b>\nПотрібно нагадати пацієнтам про візит:\n\n` +
            rows.map(formatFutureLine).join("\n\n") +
            `\n\n👉 Відкрийте адмінку (https://ehopuls.if.ua/admin), щоб у 1 клік надіслати нагадування у Viber / Telegram.`;
        }

        await sendTelegram(text);
        return json({ ok: true, count: rows.length, date: targetDate });
      }

      if (method === "GET" && path === "/api/admin/dashboard") {
        const { dateStr: todayStr, timeStr: nowKyiv } = uaNowParts();
        const selectedDate = url.searchParams.get("date") || todayStr;
        const range = url.searchParams.get("range") || "day";
        const searchQ = (url.searchParams.get("q") || "").trim();

        // Розрахунок календарного тижня (Пн–Нд) та повного місяця (1..останній день) для selectedDate
        const selDtBase = new Date(`${selectedDate}T12:00:00Z`);
        const selWdBase = Number.isNaN(selDtBase.getTime()) ? 1 : selDtBase.getUTCDay();
        const diffToMon = selWdBase === 0 ? -6 : 1 - selWdBase;
        const monDt = new Date(selDtBase.getTime());
        monDt.setUTCDate(monDt.getUTCDate() + diffToMon);
        const weekStart = monDt.toISOString().slice(0, 10);
        const sunDt = new Date(monDt.getTime());
        sunDt.setUTCDate(sunDt.getUTCDate() + 6);
        const weekEnd = sunDt.toISOString().slice(0, 10);

        const [selY, selM] = selectedDate.split("-").map(Number);
        const yearStart = `${selY}-01-01`;
        const yearEnd = `${selY}-12-31`;
        const monthPrefix = selectedDate.slice(0, 7);
        const monthDaysCount = new Date(Date.UTC(selY, selM, 0)).getUTCDate();
        const monthStart = `${monthPrefix}-01`;
        const monthEnd = `${monthPrefix}-${String(monthDaysCount).padStart(2, "0")}`;

        const fromCustom = (url.searchParams.get("from") || "").slice(0, 10);
        const toCustom = (url.searchParams.get("to") || "").slice(0, 10);

        let bookingsQuery = `bookings?visit_date=eq.${encodeURIComponent(selectedDate)}&order=visit_time.asc,id.asc`;
        if (searchQ) {
          const safe = searchQ.replace(/[(),*]/g, "");
          bookingsQuery = `bookings?or=(patient_name.ilike.*${encodeURIComponent(safe)}*,patient_phone.ilike.*${encodeURIComponent(safe)}*,code.ilike.*${encodeURIComponent(safe)}*)&order=visit_date.desc,visit_time.asc&limit=100`;
        } else if (range === "week") {
          bookingsQuery = `bookings?visit_date=gte.${encodeURIComponent(weekStart)}&visit_date=lte.${encodeURIComponent(weekEnd)}&order=visit_date.asc,visit_time.asc&limit=250`;
        } else if (range === "month") {
          bookingsQuery = `bookings?visit_date=gte.${encodeURIComponent(monthStart)}&visit_date=lte.${encodeURIComponent(monthEnd)}&order=visit_date.asc,visit_time.asc&limit=500`;
        } else if (range === "year") {
          bookingsQuery = `bookings?visit_date=gte.${encodeURIComponent(yearStart)}&visit_date=lte.${encodeURIComponent(yearEnd)}&order=visit_date.desc,visit_time.asc&limit=500`;
        } else if (range === "custom" && /^\d{4}-\d{2}-\d{2}$/.test(fromCustom) && /^\d{4}-\d{2}-\d{2}$/.test(toCustom)) {
          bookingsQuery = `bookings?visit_date=gte.${encodeURIComponent(fromCustom)}&visit_date=lte.${encodeURIComponent(toCustom)}&order=visit_date.asc,visit_time.asc&limit=1000`;
        } else if (range === "unpaid") {
          bookingsQuery = `bookings?visit_date=lte.${encodeURIComponent(todayStr)}&payment_status=eq.unpaid&status=not.in.(cancelled,no_show)&order=visit_date.desc,visit_time.asc&limit=150`;
        } else if (range === "all") {
          bookingsQuery = `bookings?order=visit_date.desc,visit_time.asc&limit=150`;
        }

        // Діапазон дат для візуального календаря
        const end14Dt = new Date(`${todayStr}T12:00:00Z`);
        end14Dt.setUTCDate(end14Dt.getUTCDate() + 13);
        const end14Str = end14Dt.toISOString().slice(0, 10);

        const calFetchStart = range === "year" ? yearStart : range === "month" ? monthStart : range === "week" ? weekStart : todayStr;
        const calFetchEnd = range === "year" ? yearEnd : range === "month" ? monthEnd : range === "week" ? weekEnd : end14Str;
        const blocksFetchStart = calFetchStart < todayStr ? calFetchStart : todayStr;

        const [rawBookings, callbacks, allBlocks, dayRows, monthRows, calBookings, sc, holterStore, dobMap, unpaidPastCand, allHolterCand, receiptsMap, cbCfg] = await Promise.all([
          sb(bookingsQuery),
          sb("callbacks?order=id.desc&limit=50"),
          sb(`blocked_slots?block_date=gte.${encodeURIComponent(blocksFetchStart)}&order=block_date.asc,block_time.asc`),
          sb(`bookings?visit_date=eq.${encodeURIComponent(selectedDate)}&order=visit_time.asc`),
          sb(`bookings?visit_date=like.${encodeURIComponent(monthPrefix)}*&select=id,service_id,service_name,status,payment_status,paid_amount,price,source`),
          sb(`bookings?visit_date=gte.${encodeURIComponent(calFetchStart)}&visit_date=lte.${encodeURIComponent(calFetchEnd)}&status=not.in.(cancelled,no_show)&select=visit_date,visit_time,duration,payment_status&limit=5000`),
          getScheduleConfig(),
          getHolterStore(),
          getDobMap(),
          sb(`bookings?visit_date=lte.${encodeURIComponent(todayStr)}&payment_status=eq.unpaid&status=not.in.(cancelled,no_show)&select=id,visit_date,visit_time`),
          sb(`bookings?visit_date=lte.${encodeURIComponent(todayStr)}&or=(service_id.eq.holter_12,service_name.ilike.*Холтер*)&status=not.in.(cancelled,no_show)&select=id,visit_date,visit_time`),
          getCheckboxReceiptsMap(),
          getCheckboxConfig(),
        ]);
        const blocks = allBlocks.filter((b) => b.block_date >= todayStr);
        const bookings = range === "unpaid"
          ? rawBookings.filter((b) => hasVisitPassed(b.visit_date, b.visit_time, todayStr, nowKyiv))
          : rawBookings;
        const unpaidPastRows = unpaidPastCand.filter((r) => hasVisitPassed(r.visit_date, r.visit_time, todayStr, nowKyiv));
        const holterMissingFeeCount = allHolterCand.filter(
          (h) => hasVisitPassed(h.visit_date, h.visit_time, todayStr, nowKyiv) && !(Number(holterStore.by_booking[String(h.id)]?.fee) > 0)
        ).length;

        // Побудова візуальної сітки годин обраного дня (вільно / зайнято / закрито)
        const selDt = selDtBase;
        const selWd = selWdBase;
        let dayAllSlots = buildSlotsRange(sc.weekday_start, sc.weekday_end);
        if (selWd === 0) dayAllSlots = sc.sunday_open ? buildSlotsRange(sc.saturday_start, sc.saturday_end) : [];
        else if (selWd === 6) dayAllSlots = sc.saturday_open ? buildSlotsRange(sc.saturday_start, sc.saturday_end) : [];

        const dayBlocks = allBlocks.filter((b) => b.block_date === selectedDate);
        const fullDayBlock = dayBlocks.find((b) => b.block_time === "ALL") || null;
        const activeDayBookings = dayRows.filter((r) => r.status !== "cancelled" && r.status !== "no_show");

        const daySlotsMap = dayAllSlots.map((t, i) => {
          const blk = fullDayBlock || dayBlocks.find((b) => b.block_time === t);
          // Перевірка, чи слот зайнятий записом (враховуючи 60-хв ЧСЕХО та Speckle Tracking, які займають 2 слоти)
          let bk = activeDayBookings.find((r) => r.visit_time === t);
          let isContinuation = false;
          if (!bk && i > 0) {
            const prevT = dayAllSlots[i - 1];
            bk = activeDayBookings.find((r) => r.visit_time === prevT && r.duration >= 60);
            if (bk) isContinuation = true;
          }
          if (bk) {
            return {
              time: t,
              state: "booked",
              booking_id: bk.id,
              patient_name: bk.patient_name,
              service_name: bk.service_name,
              duration: bk.duration || 30,
              is_continuation: isContinuation,
              source: bk.source,
            };
          }
          if (blk) {
            return {
              time: t,
              state: "blocked",
              block_id: blk.id,
              reason: blk.reason || (blk.block_time === "ALL" ? "Весь день закрито" : "Закрито"),
              is_full_day: blk.block_time === "ALL",
            };
          }
          return { time: t, state: "free" };
        });

        // Зведення для візуального календаря (14 днів / поточний тиждень Пн–Пт / повний місяць 1..31)
        const statsByDate = {};
        for (const r of calBookings) {
          if (!statsByDate[r.visit_date]) {
            statsByDate[r.visit_date] = { count: 0, passed: 0, upcoming: 0, unclosed: 0, paid: 0 };
          }
          const st = statsByDate[r.visit_date];
          st.count += 1;
          const isPassed = hasVisitPassed(r.visit_date, r.visit_time, todayStr, nowKyiv);
          if (isPassed) {
            st.passed += 1;
            if (r.payment_status === "unpaid") st.unclosed += 1;
          } else {
            st.upcoming += 1;
          }
          if (r.payment_status === "cash" || r.payment_status === "card") st.paid += 1;
        }
        const blocksByDate = {};
        for (const b of allBlocks) {
          if (!blocksByDate[b.block_date]) blocksByDate[b.block_date] = [];
          blocksByDate[b.block_date].push(b.block_time);
        }

        const makeCalItem = (iso, wd) => {
          const isWeekendOff = (wd === 0 && !sc.sunday_open) || (wd === 6 && !sc.saturday_open);
          const bList = blocksByDate[iso] || [];
          const isFullBlocked = bList.includes("ALL");
          const st = statsByDate[iso] || { count: 0, passed: 0, upcoming: 0, unclosed: 0, paid: 0 };
          let dayStatus = "free";
          if (st.unclosed > 0) dayStatus = "unclosed";
          else if (st.count > 0 && st.upcoming === 0) dayStatus = "done";
          else if (st.count > 0) dayStatus = "upcoming";
          else if (isFullBlocked) dayStatus = "blocked";
          else if (isWeekendOff) dayStatus = "weekend";
          else if (iso < todayStr) dayStatus = "past_empty";

          return {
            date: iso,
            wd,
            count: st.count,
            unclosed_count: st.unclosed,
            upcoming_count: st.upcoming,
            paid_count: st.paid,
            day_status: dayStatus,
            blocked_count: bList.length,
            is_full_blocked: isFullBlocked,
            is_weekend: isWeekendOff,
            is_closed: isWeekendOff || isFullBlocked,
            is_past: iso < todayStr,
            is_today: iso === todayStr,
          };
        };

        let calendarDays = [];
        let calendarMonths = [];
        let calendarMode = "days14";

        if (range === "year") {
          calendarMode = "year";
          const curMonthPrefix = todayStr.slice(0, 7);
          const byMon = {};
          for (const r of calBookings) {
            const mp = String(r.visit_date || "").slice(0, 7);
            if (!byMon[mp]) byMon[mp] = { count: 0, upcoming: 0, unclosed: 0, paid: 0 };
            const ms = byMon[mp];
            ms.count += 1;
            const isPassed = hasVisitPassed(r.visit_date, r.visit_time, todayStr, nowKyiv);
            if (isPassed) {
              if (r.payment_status === "unpaid") ms.unclosed += 1;
            } else {
              ms.upcoming += 1;
            }
            if (r.payment_status === "cash" || r.payment_status === "card") ms.paid += 1;
          }
          for (let m = 1; m <= 12; m++) {
            const mp = `${selY}-${String(m).padStart(2, "0")}`;
            const ms = byMon[mp] || { count: 0, upcoming: 0, unclosed: 0, paid: 0 };
            let mStatus = "free";
            if (ms.unclosed > 0) mStatus = "unclosed";
            else if (ms.count > 0 && ms.upcoming === 0) mStatus = "done";
            else if (ms.count > 0) mStatus = "upcoming";
            else if (mp < curMonthPrefix) mStatus = "past_empty";
            calendarMonths.push({
              month: mp,
              m,
              year: selY,
              count: ms.count,
              unclosed_count: ms.unclosed,
              upcoming_count: ms.upcoming,
              paid_count: ms.paid,
              day_status: mStatus,
              is_current: mp === curMonthPrefix,
              is_selected: mp === monthPrefix,
            });
          }
        } else if (range === "week") {
          const satIso = shiftIsoDate(weekStart, 5);
          const sunIso = shiftIsoDate(weekStart, 6);
          const showWeekends =
            sc.saturday_open || sc.sunday_open ||
            selWd === 0 || selWd === 6 ||
            (statsByDate[satIso]?.count || 0) > 0 || (statsByDate[sunIso]?.count || 0) > 0;
          const totalDays = showWeekends ? 7 : 5;
          calendarMode = showWeekends ? "week7" : "week5";
          for (let i = 0; i < totalDays; i++) {
            const d = new Date(monDt.getTime());
            d.setUTCDate(d.getUTCDate() + i);
            calendarDays.push(makeCalItem(d.toISOString().slice(0, 10), d.getUTCDay()));
          }
        } else if (range === "month") {
          calendarMode = "month";
          for (let day = 1; day <= monthDaysCount; day++) {
            const d = new Date(Date.UTC(selY, selM - 1, day, 12, 0, 0));
            calendarDays.push(makeCalItem(d.toISOString().slice(0, 10), d.getUTCDay()));
          }
        } else {
          calendarMode = "days14";
          for (let i = 0; i < 14; i++) {
            const d = new Date(`${todayStr}T12:00:00Z`);
            d.setUTCDate(d.getUTCDate() + i);
            calendarDays.push(makeCalItem(d.toISOString().slice(0, 10), d.getUTCDay()));
          }
        }

        const summarize = (rows) => {
          const active = rows.filter((r) => r.status !== "cancelled" && r.status !== "no_show");
          const cash = active.filter((r) => r.payment_status === "cash").reduce((a, b) => a + b.paid_amount, 0);
          const card = active.filter((r) => r.payment_status === "card").reduce((a, b) => a + b.paid_amount, 0);
          const unpaid = active.filter((r) => r.payment_status === "unpaid").reduce((a, b) => a + b.price, 0);
          return {
            count: active.length,
            website_count: active.filter((r) => r.source === "website").length,
            phone_count: active.filter((r) => r.source === "phone").length,
            cash, card, paid_total: cash + card, unpaid_expected: unpaid,
          };
        };

        const monthSummary = summarize(monthRows);
        const activeMonthHolters = monthRows.filter(
          (r) => isHolterBooking(r) && r.status !== "cancelled" && r.status !== "no_show"
        );
        let skakunMonthTotal = 0;
        let skakunMonthPaid = 0;
        for (const h of activeMonthHolters) {
          const rec = holterStore.by_booking[String(h.id)] || {};
          const fee = Number(rec.fee || 0);
          skakunMonthTotal += fee;
          if (rec.paid) skakunMonthPaid += fee;
        }
        for (const m of holterStore.manual) {
          if (String(m.visit_date || "").startsWith(monthPrefix)) {
            const fee = Number(m.fee || 0);
            skakunMonthTotal += fee;
            if (m.paid) skakunMonthPaid += fee;
          }
        }
        monthSummary.skakun_total = skakunMonthTotal;
        monthSummary.skakun_unpaid = skakunMonthTotal - skakunMonthPaid;
        monthSummary.net_total = monthSummary.paid_total - skakunMonthTotal;

        return json({
          selected_date: selectedDate,
          today_str: todayStr,
          range,
          bookings: attachReceipts(attachDob(bookings, dobMap), receiptsMap),
          callbacks,
          blocks,
          day_slots: daySlotsMap,
          day_is_closed: dayAllSlots.length === 0,
          full_day_block: fullDayBlock,
          calendar_14: calendarDays,
          calendar_days: calendarDays,
          calendar_months: calendarMonths,
          calendar_mode: calendarMode,
          stats_day: summarize(dayRows),
          stats_month: monthSummary,
          new_callbacks_count: callbacks.filter((c) => c.status === "new").length,
          unpaid_all_count: unpaidPastRows.length,
          holter_missing_fee_count: holterMissingFeeCount,
          checkbox_enabled: Boolean(cbCfg.enabled && cbCfg.configured),
        });
      }

      if (method === "PATCH" && path.startsWith("/api/admin/bookings/")) {
        const id = path.split("/").pop();
        const body = await req.json();
        const existing = (await sb(`bookings?id=eq.${encodeURIComponent(id)}`))?.[0];
        if (!existing) return json({ error: "Запис не знайдено" }, 404);
        const updates = {};
        for (const k of ["status", "payment_status", "paid_amount", "notes", "visit_date", "visit_time"]) {
          if (body[k] !== undefined) updates[k] = body[k];
        }

        // Зміна основної процедури та/або додавання додаткових процедур із автоперерахунком суми
        if (body.service_id !== undefined || Array.isArray(body.extra_service_ids)) {
          const cat = await loadCatalog();
          const primaryId = String(body.service_id || existing.service_id || "").trim();
          const primarySvc = cat.services.find((s) => s.id === primaryId);
          if (!primarySvc) return json({ error: "Оберіть коректну основну послугу" }, 400);

          const rawExtras = Array.isArray(body.extra_service_ids) ? body.extra_service_ids : [];
          const seen = new Set([primarySvc.id]);
          const extras = [];
          for (const eid of rawExtras) {
            const cleanId = String(eid || "").trim();
            if (!cleanId || seen.has(cleanId)) continue;
            const found = cat.services.find((s) => s.id === cleanId);
            if (found) {
              seen.add(found.id);
              extras.push(found);
            }
          }

          const allSvcs = [primarySvc, ...extras];
          const newPrice = allSvcs.reduce((sum, s) => sum + Number(s.price || 0), 0);
          const newName = allSvcs.map((s) => s.name).join(" + ");
          const newDuration = allSvcs.some((s) => Number(s.duration || 30) >= 60) ? 60 : Number(primarySvc.duration || 30);

          updates.service_id = primarySvc.id;
          updates.service_name = newName;
          updates.price = newPrice;
          updates.duration = newDuration;

          // Якщо запис уже оплачено — синхронізуємо суму оплати з новою сумою послуг
          const effectivePay = updates.payment_status !== undefined ? updates.payment_status : existing.payment_status;
          if ((effectivePay === "cash" || effectivePay === "card") && updates.paid_amount === undefined) {
            updates.paid_amount = newPrice;
          }
        }

        const effectivePrice = updates.price !== undefined ? updates.price : existing.price;
        if ((updates.payment_status === "cash" || updates.payment_status === "card") && updates.paid_amount === undefined) {
          updates.paid_amount = effectivePrice;
        } else if (updates.payment_status === "unpaid") {
          updates.paid_amount = 0;
        }
        const rescheduled =
          (updates.visit_date !== undefined && updates.visit_date !== existing.visit_date) ||
          (updates.visit_time !== undefined && updates.visit_time !== existing.visit_time);
        if (rescheduled && updates.status === undefined && existing.status === "new") {
          updates.status = "confirmed";
        }
        const updated = await sb(`bookings?id=eq.${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify(updates),
        });
        const saved = updated[0];

        if (rescheduled) {
          await sendTelegram(
            `📅 <b>Запис ${escHtml(saved.code)} перенесено — ЕХО ПУЛЬС</b>\n` +
            `👤 ${escHtml(saved.patient_name)} (<code>${escHtml(saved.patient_phone)}</code>)\n` +
            `🩺 ${escHtml(saved.service_name)}\n` +
            `↩️ Було: <s>${escHtml(existing.visit_date)} о ${escHtml(existing.visit_time)}</s>\n` +
            `➡️ Новий час: <b>${escHtml(saved.visit_date)} о ${escHtml(saved.visit_time)}</b>`
          ).catch(() => {});
        }

        // Якщо адміністратор щойно закрив оплату (або скасував) по запису за вже минулий/завершений день,
        // і тепер УСІ записи цього дня закриті — бот сам надсилає оновлений фінальний звіт «✅ День закрито»!
        const justClosedPayment =
          existing.payment_status === "unpaid" &&
          (saved.payment_status === "cash" || saved.payment_status === "card" || saved.status === "cancelled" || saved.status === "no_show");

        if (justClosedPayment) {
          const { dateStr: todayKyiv, timeStr: nowKyiv } = uaNowParts();
          const vDate = saved.visit_date;
          if (vDate <= todayKyiv) {
            const [dayActive, holterStore] = await Promise.all([
              sb(`bookings?visit_date=eq.${encodeURIComponent(vDate)}&status=not.in.(cancelled,no_show)&order=visit_time.asc`),
              getHolterStore(),
            ]);
            const allPassed = dayActive.every((b) => hasVisitPassed(b.visit_date, b.visit_time, todayKyiv, nowKyiv));
            const remainingUnpaid = dayActive.filter((b) => b.payment_status === "unpaid");
            if (dayActive.length > 0 && allPassed && remainingUnpaid.length === 0) {
              const cash = dayActive.filter((b) => b.payment_status === "cash").reduce((s, b) => s + Number(b.paid_amount || 0), 0);
              const card = dayActive.filter((b) => b.payment_status === "card").reduce((s, b) => s + Number(b.paid_amount || 0), 0);
              const total = cash + card;
              const missingHolters = dayActive.filter(
                (b) => isHolterBooking(b) && !(Number(holterStore.by_booking[String(b.id)]?.fee) > 0)
              );
              const holterNote = missingHolters.length
                ? `\n\n🫀 <i>Не забудьте вказати суму Скакуну за Холтер (${missingHolters.map((h) => escHtml(h.patient_name)).join(", ")}) у вкладці «🫀 Холтер · Скакун».</i>`
                : "";
              const lines = dayActive.map((b, i) => {
                const p = b.payment_status === "cash" ? `💵 Готівка ${b.paid_amount} грн` : `💳 Карта ${b.paid_amount} грн`;
                return `${i + 1}. ${escHtml(b.visit_time)} — ${escHtml(b.patient_name)} (${escHtml(b.service_name)}) · ${p}`;
              });
              await sendTelegram(
                `✅ <b>День ${vDate} повністю закрито — ЕХО ПУЛЬС</b>\n\n` +
                lines.join("\n") +
                `\n\n👥 Візитів: <b>${dayActive.length}</b>\n` +
                `💵 Готівка: <b>${cash.toLocaleString("uk-UA")} грн</b>\n` +
                `💳 Карта: <b>${card.toLocaleString("uk-UA")} грн</b>\n` +
                `💰 <b>Разом каса за день: ${total.toLocaleString("uk-UA")} грн</b>` +
                holterNote
              ).catch(() => {});
            }
          }
        }

        return json({ ok: true, booking: saved });
      }

      if (method === "DELETE" && path.startsWith("/api/admin/bookings/")) {
        const id = path.split("/").pop();
        await sb(`bookings?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
        return json({ ok: true });
      }

      if (method === "PATCH" && path.startsWith("/api/admin/callbacks/")) {
        const id = path.split("/").pop();
        const body = await req.json();
        await sb(`callbacks?id=eq.${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: JSON.stringify({ status: String(body.status || "called") }),
        });
        return json({ ok: true });
      }

      if (method === "POST" && path === "/api/admin/blocks") {
        const body = await req.json();
        if (!body.block_date) return json({ error: "Вкажіть дату" }, 400);
        const created = await sb("blocked_slots", {
          method: "POST",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify([{
            doctor_id: "marta",
            block_date: String(body.block_date),
            block_time: String(body.block_time || "ALL"),
            reason: String(body.reason || ""),
          }]),
        });
        return json({ ok: true, id: created[0].id }, 201);
      }

      if (method === "DELETE" && path.startsWith("/api/admin/blocks/")) {
        const id = path.split("/").pop();
        await sb(`blocked_slots?id=eq.${encodeURIComponent(id)}`, { method: "DELETE" });
        return json({ ok: true });
      }

      if (method === "GET" && path === "/api/admin/settings") {
        const [sc, botPrefs, cbCfg] = await Promise.all([getScheduleConfig(), getBotPrefs(), getCheckboxConfig()]);
        return json({
          telegram_enabled: (await getSetting("telegram_enabled", process.env.TELEGRAM_BOT_TOKEN ? "1" : "0")) === "1",
          telegram_bot_token: "",
          telegram_chat_id: await getSetting("telegram_chat_id", process.env.TELEGRAM_CHAT_ID || ""),
          bot_prefs: botPrefs,
          checkbox_enabled: cbCfg.enabled,
          checkbox_configured: cbCfg.configured,
          checkbox_license_masked: maskSecret(cbCfg.license_key),
          checkbox_has_pin: Boolean(cbCfg.cashier_pin),
          ...sc,
        });
      }

      if (method === "POST" && path === "/api/admin/settings") {
        const body = await req.json();
        const [curTgEnabled, curChatId, curBotPrefs, curCbCfg] = await Promise.all([
          getSetting("telegram_enabled", process.env.TELEGRAM_BOT_TOKEN ? "1" : "0"),
          getSetting("telegram_chat_id", process.env.TELEGRAM_CHAT_ID || ""),
          getBotPrefs(),
          getCheckboxConfig(),
        ]);

        const nextBotPrefs = body.bot_prefs ? normalizeBotPrefs({ ...curBotPrefs, ...body.bot_prefs }) : curBotPrefs;
        const botChanged =
          JSON.stringify(nextBotPrefs) !== JSON.stringify(curBotPrefs) ||
          ("telegram_enabled" in body && (body.telegram_enabled ? "1" : "0") !== curTgEnabled) ||
          Boolean(body.telegram_bot_token && String(body.telegram_bot_token).trim()) ||
          ("telegram_chat_id" in body && String(body.telegram_chat_id).trim() !== curChatId);

        const cbChanged =
          ("checkbox_enabled" in body && Boolean(body.checkbox_enabled) !== curCbCfg.enabled) ||
          Boolean(body.checkbox_license_key && String(body.checkbox_license_key).trim()) ||
          Boolean(body.checkbox_cashier_pin && String(body.checkbox_cashier_pin).trim());

        if (botChanged || cbChanged) {
          const pwOk = await verifyAdminPassword(body.confirm_password || "");
          if (!pwOk) {
            return json({ error: "Для зміни налаштувань Telegram-бота або Checkbox ПРРО введіть правильний поточний пароль адмінки." }, 403);
          }
        }

        if ("telegram_enabled" in body) await setSetting("telegram_enabled", body.telegram_enabled ? "1" : "0");
        if ("telegram_bot_token" in body && body.telegram_bot_token) await setSetting("telegram_bot_token", String(body.telegram_bot_token).trim());
        if ("telegram_chat_id" in body) await setSetting("telegram_chat_id", String(body.telegram_chat_id).trim());
        if (body.bot_prefs) await setSetting("bot_prefs_json", JSON.stringify(nextBotPrefs));
        if ("checkbox_enabled" in body) await setSetting("checkbox_enabled", body.checkbox_enabled ? "1" : "0");
        if ("checkbox_license_key" in body && String(body.checkbox_license_key).trim()) {
          await setSetting("checkbox_license_key", String(body.checkbox_license_key).trim());
        }
        if ("checkbox_cashier_pin" in body && String(body.checkbox_cashier_pin).trim()) {
          await setSetting("checkbox_cashier_pin", String(body.checkbox_cashier_pin).trim());
        }
        if ("weekday_start" in body) await setSetting("weekday_start", String(body.weekday_start).trim());
        if ("weekday_end" in body) await setSetting("weekday_end", String(body.weekday_end).trim());
        if ("saturday_open" in body) await setSetting("saturday_open", body.saturday_open ? "1" : "0");
        if ("saturday_start" in body) await setSetting("saturday_start", String(body.saturday_start).trim());
        if ("saturday_end" in body) await setSetting("saturday_end", String(body.saturday_end).trim());
        if ("sunday_open" in body) await setSetting("sunday_open", body.sunday_open ? "1" : "0");
        // Автоматично оновимо відображуваний текст графіка, якщо користувач не перекривав його вручну
        if ("weekday_start" in body || "weekday_end" in body || "saturday_open" in body || "sunday_open" in body) {
          const sc = await getScheduleConfig();
          let ov = {};
          try { ov = JSON.parse(await getSetting("site_content_json", "{}")) || {}; } catch {}
          ov.clinic = { ...(ov.clinic || {}), work_hours: formatWorkHours(sc) };
          await setSetting("site_content_json", JSON.stringify(ov));
        }
        return json({ ok: true, bot_prefs: nextBotPrefs });
      }

      if (method === "POST" && path === "/api/admin/password-code") {
        const code = String(crypto.randomInt(100000, 999999));
        const exp = Date.now() + 10 * 60 * 1000;
        await setSetting("pw_reset_code_json", JSON.stringify({ hash: hashPw(code), exp }));
        const tgToken = (await getSetting("telegram_bot_token", "")) || process.env.TELEGRAM_BOT_TOKEN || "";
        const tgChat = (await getSetting("telegram_chat_id", "")) || process.env.TELEGRAM_CHAT_ID || "";
        if (!tgToken || !tgChat) {
          return json({ error: "Telegram-бот не налаштований — неможливо надіслати код." }, 400);
        }
        await sendTelegram(
          `🔑 <b>Код для зміни пароля адмінки ЕХО ПУЛЬС:</b> <code>${code}</code>\n<i>Діє 10 хвилин. Якщо ви не запитували зміну пароля — проігноруйте це повідомлення.</i>`,
          tgToken,
          tgChat
        );
        return json({ ok: true, expires_in_min: 10 });
      }

      if (method === "POST" && path === "/api/admin/change-password") {
        const body = await req.json();
        const code = String(body.code || "").replace(/\s+/g, "");
        const newPw = String(body.new_password || "").trim();
        if (newPw.length < 6) {
          return json({ error: "Новий пароль має містити щонайменше 6 символів." }, 400);
        }
        if (!/^\d{6}$/.test(code)) {
          return json({ error: "Введіть 6-значний код підтвердження з Telegram." }, 400);
        }
        let rec = null;
        try {
          rec = JSON.parse((await getSetting("pw_reset_code_json", "")) || "null");
        } catch {}
        if (!rec || !rec.hash || Date.now() > Number(rec.exp || 0)) {
          return json({ error: "Код протерміновано або не знайдено. Запросіть новий код у Telegram." }, 400);
        }
        if (hashPw(code) !== rec.hash) {
          return json({ error: "Невірний 6-значний код із Telegram." }, 403);
        }
        await setSetting("admin_password_hash", hashPw(newPw));
        await setSetting("pw_reset_code_json", "{}");
        const curVer = Number(await getSetting("auth_token_version", "1").catch(() => "1")) || 1;
        const nextVer = String(curVer + 1);
        await setSetting("auth_token_version", nextVer);
        const { dateStr, timeStr } = uaNowParts();
        await sendTelegram(
          `✅ <b>Пароль адмін-панелі ЕХО ПУЛЬС успішно змінено</b> (${dateStr} о ${timeStr}).\n<i>Усі старі сесії на інших пристроях автоматично завершено.</i>`
        ).catch(() => {});
        return json({ ok: true, token: signToken(nextVer) });
      }

      if (method === "POST" && path === "/api/admin/logout-all") {
        const body = await req.json().catch(() => ({}));
        const pwOk = await verifyAdminPassword(body.confirm_password || "");
        if (!pwOk) {
          return json({ error: "Для виходу з усіх пристроїв введіть правильний поточний пароль адмінки." }, 403);
        }
        const curVer = Number(await getSetting("auth_token_version", "1").catch(() => "1")) || 1;
        const nextVer = String(curVer + 1);
        await setSetting("auth_token_version", nextVer);
        const { dateStr, timeStr } = uaNowParts();
        await sendTelegram(
          `🚪 <b>Сесії на всіх інших пристроях ЕХО ПУЛЬС завершено</b> (${dateStr} о ${timeStr}).`
        ).catch(() => {});
        return json({ ok: true, token: signToken(nextVer) });
      }

      if (method === "POST" && path === "/api/admin/content") {
        const body = await req.json();
        let ov = {};
        try { ov = JSON.parse(await getSetting("site_content_json", "{}")) || {}; } catch {}
        if (body.clinic) ov.clinic = { ...(ov.clinic || {}), ...body.clinic };
        if (body.doctors) {
          ov.doctors = ov.doctors || {};
          for (const [k, v] of Object.entries(body.doctors)) ov.doctors[k] = { ...(ov.doctors[k] || {}), ...v };
        }
        if (body.service_prices) ov.service_prices = { ...(ov.service_prices || {}), ...body.service_prices };
        if (Array.isArray(body.gallery)) ov.gallery = body.gallery;
        await setSetting("site_content_json", JSON.stringify(ov));
        return json({ ok: true, catalog: await loadCatalog() });
      }

      if (method === "POST" && path === "/api/admin/upload") {
        const body = await req.json();
        const m = String(body.data_url || "").match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/s);
        if (!m) return json({ error: "Підтримуються лише JPG, PNG або WebP" }, 400);
        const ext = m[1] === "jpeg" ? "jpg" : m[1];
        const mime = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
        const target = String(body.target || "gallery");
        const fname = `${target}_${Date.now()}_${crypto.randomBytes(3).toString("hex")}.${ext}`;
        const buf = Buffer.from(m[2], "base64");

        const upRes = await fetch(`${SUPABASE_URL}/storage/v1/object/uploads/${fname}`, {
          method: "POST",
          headers: sbAuthHeaders({ "Content-Type": mime }),
          body: buf,
        });
        if (!upRes.ok) return json({ error: "Не вдалося завантажити фото у сховище" }, 500);
        const publicUrl = `${SUPABASE_URL}/storage/v1/object/public/uploads/${fname}`;

        let ov = {};
        try { ov = JSON.parse(await getSetting("site_content_json", "{}")) || {}; } catch {}
        if (target === "marta" || target === "oleksiy" || target === "diana") {
          ov.doctors = ov.doctors || {};
          ov.doctors[target] = { ...(ov.doctors[target] || {}), photo: publicUrl };
        } else {
          ov.gallery = [...(ov.gallery || []), publicUrl];
        }
        await setSetting("site_content_json", JSON.stringify(ov));
        return json({ ok: true, url: publicUrl, catalog: await loadCatalog() }, 201);
      }

      if (method === "POST" && path === "/api/admin/telegram-test") {
        const body = await req.json();
        await sendTelegram(
          "✅ <b>ЕХО ПУЛЬС підключено!</b>\nСюди миттєво надходитимуть нові онлайн-записи та запити на дзвінок.",
          String(body.telegram_bot_token || "").trim() || undefined,
          String(body.telegram_chat_id || "").trim() || undefined
        );
        return json({ ok: true });
      }

      // ─── CHECKBOX ПРРО ENDPOINTS ───
      if (method === "GET" && path === "/api/admin/checkbox/status") {
        const cfg = await getCheckboxConfig();
        if (!cfg.enabled || !cfg.configured) {
          return json({ enabled: cfg.enabled, configured: cfg.configured, connected: false });
        }
        try {
          const token = await checkboxSignIn(cfg);
          const [me, reg, shift] = await Promise.all([
            checkboxFetch("/cashier/me", { licenseKey: cfg.license_key, token }),
            checkboxFetch("/cash-registers/info", { licenseKey: cfg.license_key, token }),
            checkboxFetch("/cashier/shift", { licenseKey: cfg.license_key, token }),
          ]);
          const bal = (shift && shift.balance) || {};
          return json({
            enabled: true,
            configured: true,
            connected: true,
            is_test: Boolean(reg?.is_test || me?.is_test),
            fiscal_number: reg?.fiscal_number || "",
            register_number: reg?.number || 1,
            cashier_name: me?.full_name || "Касир",
            org_title: me?.organization?.title || "",
            shift: shift && shift.status && shift.status !== "CLOSED"
              ? {
                  id: shift.id,
                  serial: shift.serial,
                  status: shift.status,
                  opened_at: shift.opened_at || shift.created_at || "",
                  cash_sales: Math.round(Number(bal.cash_sales || 0) / 100),
                  card_sales: Math.round(Number(bal.card_sales || 0) / 100),
                  cash_returns: Math.round(Number(bal.cash_returns || 0) / 100),
                  card_returns: Math.round(Number(bal.card_returns || 0) / 100),
                }
              : null,
          });
        } catch (ex) {
          return json({ enabled: true, configured: true, connected: false, error: ex.message });
        }
      }

      if (method === "POST" && path === "/api/admin/checkbox/shift/open") {
        const cfg = await getCheckboxConfig();
        if (!cfg.configured) return json({ error: "Checkbox ПРРО не налаштовано" }, 400);
        const token = await checkboxSignIn(cfg);
        const shift = await checkboxEnsureShiftOpen(cfg, token);
        return json({ ok: true, shift: { id: shift.id, serial: shift.serial, status: shift.status } });
      }

      const formatZReportObj = async (cfg, token, zr, isTest) => {
        if (!zr || !zr.id) return null;
        let text = "";
        try {
          text = await checkboxFetch(`/reports/${encodeURIComponent(zr.id)}/text`, {
            licenseKey: cfg.license_key,
            token,
            rawText: true,
          });
        } catch {}
        const pays = Array.isArray(zr.payments) ? zr.payments : [];
        let cashSales = 0, cardSales = 0, cashRet = 0, cardRet = 0;
        for (const p of pays) {
          const isCard = String(p.type || "").toUpperCase() === "CASHLESS";
          const s = Math.round(Number(p.sell_sum || 0) / 100);
          const r = Math.round(Number(p.return_sum || 0) / 100);
          if (isCard) { cardSales += s; cardRet += r; }
          else { cashSales += s; cashRet += r; }
        }
        return {
          id: zr.id,
          serial: zr.serial || 0,
          fiscal_code: zr.fiscal_code || "",
          sell_count: Number(zr.sell_receipts_count || 0),
          return_count: Number(zr.return_receipts_count || 0),
          cash_sales: cashSales,
          card_sales: cardSales,
          cash_returns: cashRet,
          card_returns: cardRet,
          is_test: Boolean(isTest),
          created_at: zr.created_at || "",
          text,
        };
      };

      if (method === "POST" && path === "/api/admin/checkbox/shift/close") {
        const cfg = await getCheckboxConfig();
        if (!cfg.configured) return json({ error: "Checkbox ПРРО не налаштовано" }, 400);
        const token = await checkboxSignIn(cfg);
        const [cur, reg] = await Promise.all([
          checkboxFetch("/cashier/shift", { licenseKey: cfg.license_key, token }),
          checkboxFetch("/cash-registers/info", { licenseKey: cfg.license_key, token }),
        ]);
        if (!cur || cur.status === "CLOSED") return json({ ok: true, already_closed: true });
        const shiftId = cur.id;
        await checkboxFetch("/shifts/close", { method: "POST", body: {}, licenseKey: cfg.license_key, token });
        for (let i = 0; i < 16; i++) {
          await sleepMs(600);
          const check = await checkboxFetch(`/shifts/${encodeURIComponent(shiftId)}`, { licenseKey: cfg.license_key, token });
          if (check && check.status === "CLOSED") {
            const zReport = await formatZReportObj(cfg, token, check.z_report, reg?.is_test);
            return json({ ok: true, closed: true, z_report: zReport });
          }
        }
        return json({ ok: true, closing: true });
      }

      const isoToKyivDate = (iso) => {
        if (!iso) return "";
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return String(iso).slice(0, 10);
        const parts = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Europe/Kyiv",
          year: "numeric",
          month: "2-digit",
          day: "2-digit",
        }).formatToParts(d);
        const map = {};
        for (const p of parts) map[p.type] = p.value;
        return `${map.year}-${map.month}-${map.day}`;
      };

      if (method === "GET" && (path === "/api/admin/checkbox/zreport" || path === "/api/admin/checkbox/zreport/latest")) {
        const cfg = await getCheckboxConfig();
        if (!cfg.configured) return json({ error: "Checkbox ПРРО не налаштовано" }, 400);
        const targetDate = String(url.searchParams.get("date") || "").slice(0, 10);
        const hasDate = /^\d{4}-\d{2}-\d{2}$/.test(targetDate);
        const token = await checkboxSignIn(cfg);
        const reg = await checkboxFetch("/cash-registers/info", { licenseKey: cfg.license_key, token });

        if (!hasDate) {
          const shiftsRes = await checkboxFetch("/shifts?limit=10&desc=true&statuses=CLOSED", { licenseKey: cfg.license_key, token });
          const list = (shiftsRes && Array.isArray(shiftsRes.results)) ? shiftsRes.results : [];
          const closedShift = list.find((s) => s.z_report && s.z_report.id);
          if (!closedShift) return json({ ok: true, date: uaNowParts().dateStr, z_report: null, z_reports: [] });
          const zReport = await formatZReportObj(cfg, token, closedShift.z_report, reg?.is_test);
          const zDate = isoToKyivDate(closedShift.closed_at || closedShift.z_report.created_at || closedShift.opened_at);
          if (zReport) zReport.date = zDate;
          return json({ ok: true, date: zDate, z_report: zReport, z_reports: zReport ? [zReport] : [] });
        }

        const matchedShifts = [];
        for (let page = 0; page < 6; page++) {
          const off = page * 100;
          const shiftsRes = await checkboxFetch(`/shifts?limit=100&offset=${off}&desc=true&statuses=CLOSED`, {
            licenseKey: cfg.license_key,
            token,
          });
          const list = (shiftsRes && Array.isArray(shiftsRes.results)) ? shiftsRes.results : [];
          if (!list.length) break;
          for (const s of list) {
            if (!s.z_report || !s.z_report.id) continue;
            const cDate = isoToKyivDate(s.closed_at || s.z_report.created_at);
            const oDate = isoToKyivDate(s.opened_at);
            if (cDate === targetDate || oDate === targetDate) {
              matchedShifts.push({ shift: s, date: cDate || oDate });
            }
          }
          const lastShift = list[list.length - 1];
          const oldestDate = isoToKyivDate(lastShift.opened_at || lastShift.closed_at);
          if (list.length < 100 || (oldestDate && oldestDate < targetDate)) break;
        }

        const zReports = [];
        for (const item of matchedShifts.slice(0, 10)) {
          const zr = await formatZReportObj(cfg, token, item.shift.z_report, reg?.is_test);
          if (zr) {
            zr.date = item.date;
            zReports.push(zr);
          }
        }
        return json({ ok: true, date: targetDate, z_report: zReports[0] || null, z_reports: zReports });
      }

      if (method === "POST" && path === "/api/admin/checkbox/receipt") {
        const cfg = await getCheckboxConfig();
        if (!cfg.enabled || !cfg.configured) {
          return json({ error: "Checkbox ПРРО вимкнено або не налаштовано" }, 400);
        }
        const body = await req.json();
        const bookingId = String(body.booking_id || "").trim();
        const payType = body.payment_status === "card" ? "card" : body.payment_status === "cash" ? "cash" : "";
        if (!bookingId || !payType) return json({ error: "Вкажіть запис і спосіб оплати (готівка або картка)" }, 400);

        const [existingArr, catalog, receiptsMap] = await Promise.all([
          sb(`bookings?id=eq.${encodeURIComponent(bookingId)}`),
          loadCatalog(),
          getCheckboxReceiptsMap(),
        ]);
        const bk = existingArr?.[0];
        if (!bk) return json({ error: "Запис не знайдено" }, 404);
        const prevRec = receiptsMap[String(bk.id)];
        if (prevRec && !prevRec.returned_receipt_id) {
          return json({ error: `По цьому запису вже видано чек (${prevRec.fiscal_code || prevRec.receipt_id}). Спочатку натисніть «Сторно».` }, 409);
        }

        const totalUah = Math.max(0, Math.round(Number(bk.price || 0)));
        if (totalUah <= 0) return json({ error: "Сума послуги має бути більшою за 0 ₴" }, 400);

        const goods = buildCheckboxGoodsForBooking(bk, catalog);
        const token = await checkboxSignIn(cfg);
        const [reg] = await Promise.all([
          checkboxFetch("/cash-registers/info", { licenseKey: cfg.license_key, token }),
          checkboxEnsureShiftOpen(cfg, token),
        ]);

        const receiptId = crypto.randomUUID();
        const sellBody = {
          id: receiptId,
          goods: goods.map((g) => ({ ...g, is_return: false })),
          payments: [
            {
              type: payType === "card" ? "CASHLESS" : "CASH",
              value: totalUah * 100,
              label: payType === "card" ? "Картка" : "Готівка",
            },
          ],
        };
        await checkboxFetch("/receipts/sell", { method: "POST", body: sellBody, licenseKey: cfg.license_key, token });

        let rInfo = null;
        for (let i = 0; i < 16; i++) {
          await sleepMs(500);
          rInfo = await checkboxFetch(`/receipts/${encodeURIComponent(receiptId)}`, { licenseKey: cfg.license_key, token });
          if (rInfo && (rInfo.status === "DONE" || rInfo.status === "ERROR")) break;
        }
        if (!rInfo || rInfo.status === "ERROR") {
          throw new Error(rInfo?.error_message || "Помилка фіскалізації чека в Checkbox");
        }

        const recObj = {
          receipt_id: receiptId,
          fiscal_code: rInfo.fiscal_code || "",
          serial: rInfo.serial || 0,
          payment_status: payType,
          amount: totalUah,
          goods,
          is_test: Boolean(reg?.is_test),
          url: `https://check.checkbox.ua/${receiptId}`,
          created_at: new Date().toISOString(),
          returned_receipt_id: null,
          returned_fiscal_code: null,
          returned_at: null,
        };
        receiptsMap[String(bk.id)] = recObj;
        await saveCheckboxReceiptsMap(receiptsMap);

        const updated = await sb(`bookings?id=eq.${encodeURIComponent(bk.id)}`, {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ payment_status: payType, paid_amount: totalUah, status: "completed" }),
        });
        const saved = updated?.[0] || bk;

        // Автозвіт «День повністю закрито», якщо всі минулі візити цього дня вже закриті
        if (bk.payment_status === "unpaid") {
          const { dateStr: todayKyiv, timeStr: nowKyiv } = uaNowParts();
          const vDate = saved.visit_date;
          if (vDate <= todayKyiv) {
            const [dayActive, holterStore] = await Promise.all([
              sb(`bookings?visit_date=eq.${encodeURIComponent(vDate)}&status=not.in.(cancelled,no_show)&order=visit_time.asc`),
              getHolterStore(),
            ]);
            const allPassed = dayActive.every((b) => hasVisitPassed(b.visit_date, b.visit_time, todayKyiv, nowKyiv));
            const remainingUnpaid = dayActive.filter((b) => b.payment_status === "unpaid");
            if (dayActive.length > 0 && allPassed && remainingUnpaid.length === 0) {
              const cash = dayActive.filter((b) => b.payment_status === "cash").reduce((s, b) => s + Number(b.paid_amount || 0), 0);
              const card = dayActive.filter((b) => b.payment_status === "card").reduce((s, b) => s + Number(b.paid_amount || 0), 0);
              const total = cash + card;
              const missingHolters = dayActive.filter((b) => isHolterBooking(b) && !(Number(holterStore.by_booking[String(b.id)]?.fee) > 0));
              const holterNote = missingHolters.length
                ? `\n\n🫀 <i>Не забудьте вказати суму Скакуну за Холтер (${missingHolters.map((h) => escHtml(h.patient_name)).join(", ")}) у вкладці «🫀 Холтер · Скакун».</i>`
                : "";
              const lines = dayActive.map((b, i) => {
                const p = b.payment_status === "cash" ? `💵 Готівка ${b.paid_amount} грн` : `💳 Карта ${b.paid_amount} грн`;
                return `${i + 1}. ${escHtml(b.visit_time)} — ${escHtml(b.patient_name)} (${escHtml(b.service_name)}) · ${p}`;
              });
              await sendTelegram(
                `✅ <b>День ${vDate} повністю закрито — ЕХО ПУЛЬС</b>\n\n` +
                lines.join("\n") +
                `\n\n👥 Візитів: <b>${dayActive.length}</b>\n` +
                `💵 Готівка: <b>${cash.toLocaleString("uk-UA")} грн</b>\n` +
                `💳 Карта: <b>${card.toLocaleString("uk-UA")} грн</b>\n` +
                `💰 <b>Разом каса за день: ${total.toLocaleString("uk-UA")} грн</b>` +
                holterNote
              ).catch(() => {});
            }
          }
        }

        return json({ ok: true, receipt: recObj, booking: { ...saved, receipt: recObj } });
      }

      if (method === "POST" && path === "/api/admin/checkbox/storno") {
        const cfg = await getCheckboxConfig();
        if (!cfg.enabled || !cfg.configured) {
          return json({ error: "Checkbox ПРРО вимкнено або не налаштовано" }, 400);
        }
        const body = await req.json();
        const bookingId = String(body.booking_id || "").trim();
        if (!bookingId) return json({ error: "Вкажіть запис для сторно" }, 400);

        const receiptsMap = await getCheckboxReceiptsMap();
        const rec = receiptsMap[bookingId];
        if (!rec || rec.returned_receipt_id) {
          return json({ error: "Активний фіскальний чек для цього запису не знайдено або вже сторновано." }, 404);
        }

        const token = await checkboxSignIn(cfg);
        await checkboxEnsureShiftOpen(cfg, token);

        const returnId = crypto.randomUUID();
        const retBody = {
          id: returnId,
          goods: (rec.goods || []).map((g) => ({ ...g, is_return: true })),
          payments: [
            {
              type: rec.payment_status === "card" ? "CASHLESS" : "CASH",
              value: Math.round(Number(rec.amount || 0)) * 100,
              label: rec.payment_status === "card" ? "Картка" : "Готівка",
            },
          ],
        };
        await checkboxFetch("/receipts/sell", { method: "POST", body: retBody, licenseKey: cfg.license_key, token });

        let rInfo = null;
        for (let i = 0; i < 16; i++) {
          await sleepMs(500);
          rInfo = await checkboxFetch(`/receipts/${encodeURIComponent(returnId)}`, { licenseKey: cfg.license_key, token });
          if (rInfo && (rInfo.status === "DONE" || rInfo.status === "ERROR")) break;
        }
        if (!rInfo || rInfo.status === "ERROR") {
          throw new Error(rInfo?.error_message || "Помилка формування чека повернення (сторно) в Checkbox");
        }

        rec.returned_receipt_id = returnId;
        rec.returned_fiscal_code = rInfo.fiscal_code || "";
        rec.returned_at = new Date().toISOString();
        receiptsMap[bookingId] = rec;
        await saveCheckboxReceiptsMap(receiptsMap);

        await sb(`bookings?id=eq.${encodeURIComponent(bookingId)}`, {
          method: "PATCH",
          body: JSON.stringify({ payment_status: "unpaid", paid_amount: 0 }),
        });

        return json({ ok: true, receipt: rec, return_fiscal_code: rec.returned_fiscal_code });
      }

      if (method === "GET" && path.startsWith("/api/admin/checkbox/receipt/") && path.endsWith("/html")) {
        const cfg = await getCheckboxConfig();
        if (!cfg.configured) return new Response("Checkbox not configured", { status: 400 });
        const parts = path.split("/");
        const receiptId = parts[parts.length - 2];
        const token = await checkboxSignIn(cfg);
        const html = await checkboxFetch(`/receipts/${encodeURIComponent(receiptId)}/html`, {
          licenseKey: cfg.license_key,
          token,
          rawText: true,
        });
        return new Response(html, {
          status: 200,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
        });
      }
    }

    return json({ error: "Not found" }, 404);
  } catch (err) {
    console.error("API error:", err);
    return json({ error: err.message || "Внутрішня помилка сервера" }, 500);
  }
}

// ─── REMINDERS ENGINE ───
// Розумні автоматичні сповіщення ЕХО ПУЛЬС у Telegram (запускається кожні 10 хв, працює за часом Києва):
// 1) Об 11:00 (Пн–Пт) — ранковий план дня (навіть якщо записів немає + одразу нагадування на 12:00)
// 2) За 1 годину до прийому — нагадування для звичайних процедур без підготовки
// 3) О 16:50 напередодні (вкл. неділю для понеділка) — нагадування для процедур із підготовкою (ЧСЕХО, Холтер, Холестерин)
// 4) У п’ятницю о 16:55 — тижнева перевірка «хвостів» (незакриті записи / невказані суми Скакуну)
// 5) О 17:00 (Пн–Пт) — автоматичний підсумок дня (навіть якщо записів не було + побажання гарного вечора / вихідних)
// Кожне індивідуальне нагадування містить готовий текст для 1-тап копіювання + кнопки Viber і Telegram.

const PREP_SERVICES = new Set(["echo_tee", "holter_12", "cholesterol_fast"]);

function kyivNow() {
  const fmt = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Kyiv",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const [dateStr, timeStr] = fmt.format(new Date()).split(" ");
  const [h, m] = timeStr.split(":").map(Number);
  return { dateStr, timeStr, minutesNow: h * 60 + m };
}

function remShiftIsoDate(iso, days) {
  const dt = new Date(`${iso}T12:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function timeToMinutes(hhmm) {
  const [h, m] = String(hhmm || "").split(":").map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return -1;
  return h * 60 + m;
}

function escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function normalizeUaDigits(phone) {
  let d = String(phone || "").replace(/\D/g, "");
  if (d.startsWith("0") && d.length === 10) d = "38" + d;
  else if (d.length === 9) d = "380" + d;
  return d;
}

function buildPrepPatientMessage(b) {
  if (b.service_id === "echo_tee") {
    return `Добрий день, ${b.patient_name}! Нагадуємо про ваш запис у кабінет «ЕХО ПУЛЬС» (вул. Гетьмана Мазепи, 89, навпроти міської лікарні) завтра, ${b.visit_date} о ${b.visit_time} — Черезстравохідна ехокардіографія (ЧСЕХО). Важлива підготовка: строго натщесерце — не їсти за 6 годин і не пити воду за 2 години до процедури. За потреби телефонуйте: +380 (98) 071 96 21.`;
  }
  if (b.service_id === "holter_12") {
    return `Добрий день, ${b.patient_name}! Нагадуємо про ваш запис у кабінет «ЕХО ПУЛЬС» (вул. Гетьмана Мазепи, 89, навпроти міської лікарні) завтра, ${b.visit_date} о ${b.visit_time} — Холтерівське моніторування ЕКГ (12-канальний). Підготовка: перед візитом бажано прийняти душ і прийти у вільній бавовняній футболці (під час носіння прилад не можна мочити). За потреби телефонуйте: +380 (98) 071 96 21.`;
  }
  return `Добрий день, ${b.patient_name}! Нагадуємо про ваш запис у кабінет «ЕХО ПУЛЬС» (вул. Гетьмана Мазепи, 89, навпроти міської лікарні) завтра, ${b.visit_date} о ${b.visit_time} — ${b.service_name}. Підготовка: для точнішого результату бажано не вживати жирну їжу за 4–6 годин до прийому. За потреби телефонуйте: +380 (98) 071 96 21.`;
}

function buildRegularPatientMessage(b) {
  return `Добрий день, ${b.patient_name}! Нагадуємо про ваш запис у кабінет «ЕХО ПУЛЬС» (вул. Гетьмана Мазепи, 89, навпроти міської лікарні) сьогодні о ${b.visit_time} — ${b.service_name}. Чекаємо на вас! За потреби телефонуйте: +380 (98) 071 96 21.`;
}

async function sendTg(token, chatId, text, buttons) {
  const payload = {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
  };
  if (buttons && buttons.length) {
    payload.reply_markup = { inline_keyboard: buttons };
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    console.error("Telegram sendMessage failed:", res.status, errText);
  }
}

function contactButtons(phone) {
  const digits = normalizeUaDigits(phone);
  const row = [];
  if (digits.length >= 10) {
    row.push({ text: "💜 Відкрити Viber", url: `https://ehopuls.if.ua/api/viber?p=${digits}` });
    row.push({ text: "✈️ Відкрити Telegram", url: `https://t.me/+${digits}` });
  }
  const rows = [];
  if (row.length) rows.push(row);
  rows.push([{ text: "⚙️ Відкрити адмінку", url: "https://ehopuls.if.ua/admin" }]);
  return rows;
}

async function runRemindersCron() {
  const url = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !key) return { ok: false, reason: "no_env" };

  const headers = { apikey: key };
  if (!key.startsWith("sb_")) headers.Authorization = `Bearer ${key}`;

  const sbGet = async (path) => {
    const r = await fetch(`${url}/rest/v1/${path}`, { headers });
    if (!r.ok) return [];
    return r.json();
  };

  try {
    const { dateStr: today, minutesNow } = kyivNow();
    // Нічний спокій: до 07:00 або після 21:30 нічого не перевіряємо
    if (minutesNow < 7 * 60 || minutesNow > 21 * 60 + 30) return { ok: true, skipped: "night_quiet_hours", kyiv_date: today, kyiv_mins: minutesNow };

    const settingsRows = await sbGet(
      "settings?key=in.(telegram_enabled,telegram_bot_token,telegram_chat_id,sent_reminders_json,holter_payouts_json,bot_prefs_json)&select=key,value"
    );
    const cfg = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
    const enabled = (cfg.telegram_enabled ?? (process.env.TELEGRAM_BOT_TOKEN ? "1" : "0")) === "1";
    const token = cfg.telegram_bot_token || process.env.TELEGRAM_BOT_TOKEN || "";
    const chatId = cfg.telegram_chat_id || process.env.TELEGRAM_CHAT_ID || "";
    if (!enabled || !token || !chatId) return { ok: true, skipped: "telegram_disabled" };

    let botPrefs = { ...DEFAULT_BOT_PREFS };
    try {
      botPrefs = normalizeBotPrefs(JSON.parse(cfg.bot_prefs_json || "{}"));
    } catch {}

    let sent = {};
    try {
      sent = JSON.parse(cfg.sent_reminders_json || "{}") || {};
    } catch {
      sent = {};
    }

    // Очищаємо записи старше 7 днів, щоб налаштування завжди залишалося легким
    const cutoffDate = remShiftIsoDate(today, -7);
    let dirty = false;
    for (const [k, d] of Object.entries(sent)) {
      if (String(d) < cutoffDate) {
        delete sent[k];
        dirty = true;
      }
    }

    const tomorrow = remShiftIsoDate(today, 1);
    const todayDow = new Date(`${today}T12:00:00Z`).getUTCDay(); // 0=Нд, 6=Сб
    const isWeekday = todayDow >= 1 && todayDow <= 5;
    const isFriday = todayDow === 5;
    const dailyMin = timeToMinutes(botPrefs.daily_time);
    const prepMin = timeToMinutes(botPrefs.prep_time);
    const eodMin = timeToMinutes(botPrefs.eod_time);

    const needDaily = botPrefs.daily_enabled && isWeekday && minutesNow >= dailyMin && minutesNow <= dailyMin + 45 && !sent[`daily_${today}`];
    const needPrep = botPrefs.prep_enabled && minutesNow >= prepMin - 5 && minutesNow <= prepMin + 55;
    const needFridayAudit = botPrefs.fri_audit_enabled && isFriday && minutesNow >= 16 * 60 + 50 && minutesNow <= 17 * 60 + 40 && !sent[`fri_audit_${today}`];
    const needEod = botPrefs.eod_enabled && isWeekday && minutesNow >= eodMin && minutesNow <= eodMin + 50 && !sent[`eod_${today}`];

    // ─── Завантажуємо записи на сьогодні (для ранкового зведення об 11:00 та нагадувань за 1 год) ───
    const todayRows = await sbGet(
      `bookings?visit_date=eq.${encodeURIComponent(today)}&status=not.in.(cancelled,no_show)&order=visit_time.asc,id.asc`
    );

    // 1) Щоденне ранкове зведення об 11:00 (Пн–Пт, приходить завжди — навіть якщо записів немає)
    if (needDaily) {
      if (todayRows.length > 0) {
        const lines = todayRows.map((b, i) => {
          const dur = (b.duration || 30) >= 60 ? "1 год" : "30 хв";
          const prepTag = b.service_id === "echo_tee"
            ? " ⚠️ <i>ЧСЕХО</i>"
            : b.service_id === "holter_12"
            ? " 🫀 <i>Холтер</i>"
            : b.service_id === "cholesterol_fast"
            ? " 🧪 <i>Холестерин</i>"
            : b.visit_time === "12:00"
            ? " ⏰ <i>нагадати зараз (через 1 год)</i>"
            : "";
          return `${i + 1}. <b>${escHtml(b.visit_time)}</b> (${dur}) — ${escHtml(b.patient_name)}\n   🩺 ${escHtml(b.service_name)}${prepTag}\n   📱 <code>${escHtml(b.patient_phone)}</code>`;
        });
        const msg =
          `📋 <b>Добрий день! План на сьогодні (${today}) — ${todayRows.length} пац.</b>\n\n` +
          lines.join("\n\n") +
          `\n\n☀️ Гарного робочого дня!`;
        await sendTg(token, chatId, msg, [[{ text: "⚙️ Відкрити адмінку", url: "https://ehopuls.if.ua/admin" }]]);
      } else {
        const msg =
          `📋 <b>Добрий день! План на сьогодні (${today}) — ЕХО ПУЛЬС</b>\n\n` +
          `На сьогодні записів у розкладі поки немає. Якщо з’являться нові — сповіщення прийдуть одразу.\n\n` +
          `☀️ Гарного робочого дня!`;
        await sendTg(token, chatId, msg, [[{ text: "⚙️ Відкрити адмінку", url: "https://ehopuls.if.ua/admin" }]]);
      }
      sent[`daily_${today}`] = today;
      dirty = true;
    }

    // 2) За 1 годину до запису — для звичайних процедур (які не потребують підготовки напередодні)
    if (botPrefs.pre1h_enabled) {
      for (const b of todayRows) {
        if (PREP_SERVICES.has(b.service_id)) continue;
        const key1h = `pre1h_${b.code}`;
        if (sent[key1h]) continue;

        const vMin = timeToMinutes(b.visit_time);
        if (vMin < 0) continue;
        const diff = vMin - minutesNow;
        if (diff >= 45 && diff <= 70) {
          const patientText = buildRegularPatientMessage(b);
          const msg =
            `⏰ <b>Нагадати пацієнту — візит через ~1 год (о ${escHtml(b.visit_time)})</b>\n` +
            `👤 <b>${escHtml(b.patient_name)}</b> · <code>${escHtml(b.patient_phone)}</code>\n` +
            `🩺 ${escHtml(b.service_name)}\n\n` +
            `📋 <i>Натисніть на текст нижче, щоб скопіювати, і відкрийте Viber / Telegram:</i>\n` +
            `<pre>${escHtml(patientText)}</pre>`;
          await sendTg(token, chatId, msg, contactButtons(b.patient_phone));
          sent[key1h] = today;
          dirty = true;
        }
      }
    }

    // 3) О 16:50 напередодні (вкл. неділю для понеділка) — процедури з підготовкою (ЧСЕХО, Холтер, Холестерин)
    if (needPrep) {
      const tomorrowRows = await sbGet(
        `bookings?visit_date=eq.${encodeURIComponent(tomorrow)}&service_id=in.(echo_tee,holter_12,cholesterol_fast)&status=not.in.(cancelled,no_show)&order=visit_time.asc,id.asc`
      );
      for (const b of tomorrowRows) {
        const keyPrep = `prep_${b.code}`;
        if (sent[keyPrep]) continue;

        const patientText = buildPrepPatientMessage(b);
        const badge =
          b.service_id === "echo_tee"
            ? "⚠️ ЧСЕХО (натщесерце: 6 год їжа / 2 год вода)"
            : b.service_id === "holter_12"
            ? "🫀 Холтер ЕКГ (душ + вільна футболка)"
            : "🧪 Холестерин (без жирної їжі 4–6 год)";

        const msg =
          `🔔 <b>Нагадати про підготовку на ЗАВТРА (${tomorrow} о ${escHtml(b.visit_time)})</b>\n` +
          `${badge}\n` +
          `👤 <b>${escHtml(b.patient_name)}</b> · <code>${escHtml(b.patient_phone)}</code>\n\n` +
          `📋 <i>Натисніть на текст нижче, щоб скопіювати, і відкрийте Viber / Telegram:</i>\n` +
          `<pre>${escHtml(patientText)}</pre>`;
        await sendTg(token, chatId, msg, contactButtons(b.patient_phone));
        sent[keyPrep] = today;
        dirty = true;
      }
    }

    // 4) О 17:00 (Пн–Пт) — автоматичний підсумок дня (приходить завжди — навіть якщо записів не було)
    if (needEod) {
      const closingLine = isFriday
        ? `\n\n🎉 Робочий тиждень завершено — гарних вихідних!`
        : `\n\n🌙 Гарного вечора!`;

      if (todayRows.length > 0) {
        let cash = 0;
        let card = 0;
        const unpaidList = [];
        for (const b of todayRows) {
          if (b.payment_status === "cash") cash += Number(b.paid_amount || 0);
          else if (b.payment_status === "card") card += Number(b.paid_amount || 0);
          else unpaidList.push(b);
        }
        const total = cash + card;
        const unpaidBlock = unpaidList.length
          ? `\n\n⚠️ <b>Незакриті записи (${unpaidList.length}):</b>\n` +
            unpaidList
              .map((b, i) => `${i + 1}. ${escHtml(b.visit_time)} — ${escHtml(b.patient_name)} (${escHtml(b.service_name)}, ${Number(b.price || 0)} грн)`)
              .join("\n") +
            `\n<i>Перейдіть в адмінку та оберіть, чим оплатили пацієнти — готівкою чи картою (фільтр «Не закриті»).</i>`
          : `\n\n✅ Усі записи за сьогодні закриті.`;

        let holterByBooking = {};
        try {
          holterByBooking = (JSON.parse(cfg.holter_payouts_json || "{}") || {}).by_booking || {};
        } catch {}

        const missingHolters = todayRows.filter((b) => {
          if (!isHolterBooking(b)) return false;
          const rec = holterByBooking[String(b.id)] || {};
          return !(Number(rec.fee) > 0);
        });
        const holterBlock = missingHolters.length
          ? `\n\n🫀 <b>Холтер · Скакун О. З. (не вказано суму):</b>\n` +
            missingHolters
              .map((b, i) => `${i + 1}. ${escHtml(b.visit_time)} — ${escHtml(b.patient_name)}`)
              .join("\n") +
            `\n<i>Перейдіть в адмінку (вкладка «🫀 Холтер · Скакун») та вкажіть суму за розшифровку.</i>`
          : "";

        let cbShiftNote = "";
        try {
          const cbCfg = await getCheckboxConfig();
          if (cbCfg.enabled && cbCfg.configured) {
            const cbTok = await checkboxSignIn(cbCfg);
            const cbSh = await checkboxFetch("/cashier/shift", { licenseKey: cbCfg.license_key, token: cbTok, timeoutMs: 4000 });
            if (cbSh && cbSh.status === "OPENED") {
              cbShiftNote = `\n\n🧾 <i>Касова зміна Checkbox (№${cbSh.serial || ""}) ще відкрита — не забудьте закрити Z-звіт в адмінці.</i>`;
            }
          }
        } catch {}

        const eodMsg =
          `📊 <b>Підсумок дня (${today}) — ЕХО ПУЛЬС</b>\n\n` +
          `👥 Візитів: <b>${todayRows.length}</b>\n` +
          `💵 Готівка: <b>${cash.toLocaleString("uk-UA")} грн</b>\n` +
          `💳 Карта: <b>${card.toLocaleString("uk-UA")} грн</b>\n` +
          `💰 <b>Разом каса: ${total.toLocaleString("uk-UA")} грн</b>` +
          unpaidBlock +
          holterBlock +
          cbShiftNote +
          closingLine;

        await sendTg(token, chatId, eodMsg, [[{ text: "⚙️ Відкрити адмінку", url: "https://ehopuls.if.ua/admin" }]]);
      } else {
        const emptyEodMsg =
          `📊 <b>Підсумок дня (${today}) — ЕХО ПУЛЬС</b>\n\n` +
          `Сьогодні записів у розкладі не було.` +
          closingLine;
        await sendTg(token, chatId, emptyEodMsg, [[{ text: "⚙️ Відкрити адмінку", url: "https://ehopuls.if.ua/admin" }]]);
      }
      sent[`eod_${today}`] = today;
      dirty = true;
    }

    // 5) У п’ятницю о 16:55 — нагадування про незакриті записи або невказані суми Скакуну за минулі дні
    if (needFridayAudit) {
      let holterByBooking = {};
      try {
        holterByBooking = (JSON.parse(cfg.holter_payouts_json || "{}") || {}).by_booking || {};
      } catch {}

      const [unclosedRows, holterRows] = await Promise.all([
        sbGet(
          `bookings?visit_date=lte.${encodeURIComponent(today)}&payment_status=eq.unpaid&status=not.in.(cancelled,no_show)&order=visit_date.asc,visit_time.asc&limit=50`
        ),
        sbGet(
          `bookings?visit_date=lte.${encodeURIComponent(today)}&or=(service_id.eq.holter_12,service_name.ilike.*Холтер*)&status=not.in.(cancelled,no_show)&order=visit_date.asc,visit_time.asc&limit=50`
        ),
      ]);

      const missingHolters = holterRows.filter((b) => !(Number((holterByBooking[String(b.id)] || {}).fee) > 0));

      if (unclosedRows.length > 0 || missingHolters.length > 0) {
        const parts = [`📌 <b>П’ятнична перевірка тижня — ЕХО ПУЛЬС</b>\nПеред вихідними залишились незакриті позиції:`];

        if (unclosedRows.length > 0) {
          parts.push(
            `\n⚠️ <b>Не закрито оплату (${unclosedRows.length}):</b>\n` +
              unclosedRows
                .map((b) => `• ${escHtml(b.visit_date)} о ${escHtml(b.visit_time)} — ${escHtml(b.patient_name)} (${escHtml(b.service_name)})`)
                .join("\n") +
              `\n<i>Оберіть готівку або карту у фільтрі «Не закриті».</i>`
          );
        }

        if (missingHolters.length > 0) {
          parts.push(
            `\n🫀 <b>Не вказано суму Скакуну за Холтер (${missingHolters.length}):</b>\n` +
              missingHolters
                .map((b) => `• ${escHtml(b.visit_date)} — ${escHtml(b.patient_name)}`)
                .join("\n") +
              `\n<i>Вкажіть суму у вкладці «🫀 Холтер · Скакун».</i>`
          );
        }

        await sendTg(token, chatId, parts.join("\n"), [[{ text: "⚙️ Відкрити адмінку", url: "https://ehopuls.if.ua/admin" }]]);
      }

      sent[`fri_audit_${today}`] = today;
      dirty = true;
    }

    if (dirty) {
      await fetch(`${url}/rest/v1/settings?on_conflict=key`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
        body: JSON.stringify([{ key: "sent_reminders_json", value: JSON.stringify(sent) }]),
      });
    }
    return { ok: true, kyiv_date: today, kyiv_mins: minutesNow, updated: dirty };
  } catch (e) {
    console.error("reminders cron error:", e?.message || e);
    return { ok: false, error: e?.message || String(e) };
  }
}

// ─── Vercel Serverless Adapter (Node 20+ req/res -> Web Request/Response) ───
async function readRawBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === "string") return req.body;
    if (Buffer.isBuffer(req.body)) return req.body.toString("utf-8");
    return JSON.stringify(req.body);
  }
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString("utf-8");
}

export default async function vercelHandler(req, res) {
  try {
    const proto = req.headers["x-forwarded-proto"] || "https";
    const host = req.headers["x-forwarded-host"] || req.headers.host || "ehopuls.if.ua";
    const parsed = new URL(req.url || "/", `${proto}://${host}`);
    const pParam = parsed.searchParams.get("__path");
    if (pParam !== null) {
      parsed.pathname = "/api/" + pParam.replace(/^\/+/, "");
      parsed.searchParams.delete("__path");
    }

    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers || {})) {
      if (v === undefined) continue;
      if (Array.isArray(v)) headers.set(k, v.join(", "));
      else headers.set(k, String(v));
    }

    const method = (req.method || "GET").toUpperCase();
    const init = { method, headers };
    if (method !== "GET" && method !== "HEAD") {
      const bodyStr = await readRawBody(req);
      if (bodyStr) init.body = bodyStr;
    }

    const webReq = new Request(parsed.toString(), init);
    const webRes = await handleWebRequest(webReq);

    res.statusCode = webRes.status;
    webRes.headers.forEach((val, key) => {
      res.setHeader(key, val);
    });
    const outBuf = Buffer.from(await webRes.arrayBuffer());
    res.end(outBuf);
  } catch (err) {
    console.error("Vercel adapter error:", err);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: err?.message || "Internal server error" }));
  }
}
