// Валидация и очистка входящих данных.
import crypto from "node:crypto";
import { defaultTexts, BELTS } from "./defaults.js";
import { normalizeUzPhone } from "./phone.js";
import { BACKGROUNDS, DEFAULT_THEME, isHex, themeProblem, lighten } from "./theme.js";

const str = (v, max) => String(v ?? "").trim().slice(0, max);
const arr = (a, n) => (Array.isArray(a) ? a.slice(0, n) : []);
const safeUrl = (v) => {
  const s = str(v, 300);
  return /^https?:\/\//i.test(s) ? s : "";
};
const origin = (v) => {
  try {
    const u = new URL(str(v, 200));
    return /^https?:$/.test(u.protocol) ? u.origin : "";
  } catch { return ""; }
};

const intOrNull = (v, lo = 1, hi = 99) => {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= lo && n <= hi ? n : null;
};

// Группы расписания: стабильный id (по нему форма записи находит группу), возрастной диапазон необязателен.
function sanitizeSchedule(list) {
  const seen = new Set();
  return arr(list, 30).map((r) => {
    let id = str(r?.id, 24);
    if (!/^[\w-]{2,24}$/.test(id) || seen.has(id)) id = "g" + crypto.randomBytes(4).toString("hex");
    seen.add(id);
    let min = intOrNull(r?.ageMin), max = intOrNull(r?.ageMax);
    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    return { id, day: str(r?.day, 40), time: str(r?.time, 40), group: str(r?.group, 80), ageMin: min, ageMax: max };
  });
}

function sanitizeSignup(input, current) {
  let min = intOrNull(input?.ageMin) ?? current?.ageMin ?? 4;
  let max = intOrNull(input?.ageMax) ?? current?.ageMax ?? 18;
  if (min > max) [min, max] = [max, min];
  return { ageMin: min, ageMax: max };
}

// Подпись группы для заявки, админки и Telegram: «Пн · 18:00 – 19:30 · Группа A».
export const groupLabel = (r) => [r.day, r.time, r.group].filter(Boolean).join(" · ");

// Группа по id и действующий возрастной диапазон: свой у группы или общий.
export function resolveGroup(content, groupId) {
  const base = { min: content.signup.ageMin, max: content.signup.ageMax };
  if (groupId === undefined || groupId === null || groupId === "") return { group: null, ...base };
  const row = content.schedule.find((r) => r.id === String(groupId));
  if (!row) return { error: "Такой группы нет. Обновите страницу и выберите группу заново." };
  return { group: row, min: row.ageMin ?? base.min, max: row.ageMax ?? base.max };
}

export function ageError(age, min, max, group) {
  if (age >= min && age <= max) return "";
  return group
    ? `Для группы «${group.group || groupLabel(group)}» возраст — от ${min} до ${max} лет`
    : `Принимаем с ${min} до ${max} лет`;
}

// Команда: стабильный id (к нему привязано фото), фото меняется только через /upload.
function sanitizeTeam(list, current) {
  const seen = new Set();
  const photos = new Map((current || []).map((m) => [m.id, m.photo]));
  return arr(list, 24).map((m) => {
    let id = str(m?.id, 24);
    if (!/^[\w-]{2,24}$/.test(id) || seen.has(id)) id = "t" + crypto.randomBytes(4).toString("hex");
    seen.add(id);
    return {
      id,
      name: str(m?.name, 80),
      role: str(m?.role, 80),
      belt: BELTS.includes(m?.belt) ? m.belt : "",
      text: str(m?.text, 400),
      photo: photos.get(id) || "",
    };
  }).filter((m) => m.name);
}

export function sanitizeContent(input, current) {
  const i = input || {};
  const t = i.trainer || {};
  const x = i.texts || {};
  const d = defaultTexts();
  const pairs = (list, n) =>
    arr(list, n).map((p) => ({ title: str(p?.title, 80), text: str(p?.text, 400) })).filter((p) => p.title);

  return {
    trainer: {
      name: str(t.name, 80) || current.trainer.name,
      role: str(t.role, 120),
      bio: str(t.bio, 2000),
      experience: str(t.experience, 2000),
      achievements: arr(t.achievements, 30).map((a) => str(a, 200)).filter(Boolean),
      quote: str(t.quote, 300),
      principles: pairs(t.principles, 6),
      stats: arr(t.stats, 6).map((p) => ({ value: str(p?.value, 12), label: str(p?.label, 60) })).filter((p) => p.value && p.label),
    },
    team: sanitizeTeam(i.team, current.team),
    texts: {
      heroEyebrow: str(x.heroEyebrow, 60),
      heroSubtitle: str(x.heroSubtitle, 120) || d.heroSubtitle,
      aboutTitle: str(x.aboutTitle, 120) || d.aboutTitle,
      aboutLead: str(x.aboutLead, 500),
      aboutText: str(x.aboutText, 1500),
      values: pairs(x.values, 12),
      benefitsTitle: str(x.benefitsTitle, 80) || d.benefitsTitle,
      benefits: pairs(x.benefits, 12),
      scheduleTitle: str(x.scheduleTitle, 80) || d.scheduleTitle,
      scheduleNote: str(x.scheduleNote, 200),
      locationTitle: str(x.locationTitle, 80) || d.locationTitle,
      signupTitle: str(x.signupTitle, 80) || d.signupTitle,
      signupLead: str(x.signupLead, 400),
      faqTitle: str(x.faqTitle, 80) || d.faqTitle,
      teamTitle: str(x.teamTitle, 80) || d.teamTitle,
      teamLead: str(x.teamLead, 300),
    },
    faq: arr(i.faq, 20).map((f) => ({ q: str(f?.q, 200), a: str(f?.a, 1500) })).filter((f) => f.q && f.a),
    schedule: sanitizeSchedule(i.schedule),
    signup: sanitizeSignup(i.signup, current.signup),
    hero: { spinner: Boolean(i.hero?.spinner), kimono: i.hero?.kimono !== false },
    announcement: { enabled: Boolean(i.announcement?.enabled), text: str(i.announcement?.text, 200), link: safeUrl(i.announcement?.link) },
    location: { address: str(i.location?.address, 250) },
    contacts: {
      instagram: safeUrl(i.contacts?.instagram),
      telegram: safeUrl(i.contacts?.telegram),
      phone: str(i.contacts?.phone, 30).replace(/[^\d+()\-\s]/g, ""),
    },
    images: current.images, // картинки меняются только через /upload
    theme: current.theme,   // оформление меняется только через /api/admin/theme
  };
}

// Оформление: акцентный цвет, светлый оттенок (пусто = подобрать автоматически), тон фона.
export function sanitizeTheme(input) {
  const i = input || {};
  if (!isHex(i.accent)) return { error: "Укажите основной цвет в формате #RRGGBB, например #d4af37" };
  const theme = {
    accent: i.accent.toLowerCase(),
    accentLight: isHex(i.accentLight) ? i.accentLight.toLowerCase() : "",
    background: Object.hasOwn(BACKGROUNDS, i.background) ? i.background : DEFAULT_THEME.background,
  };
  const problem = themeProblem(theme);
  if (problem) return { error: problem };
  return { value: theme };
}

export function sanitizeSeo(input) {
  const i = input || {};
  const ga = str(i.gaId, 20).toUpperCase();
  const ym = str(i.ymId, 15);
  const code = (v) => { const s = str(v, 120); return /^[\w-]{10,120}$/.test(s) ? s : ""; };
  return {
    title: str(i.title, 120),
    description: str(i.description, 320),
    keywords: str(i.keywords, 300),
    siteUrl: origin(i.siteUrl),
    noindex: Boolean(i.noindex),
    googleVerification: code(i.googleVerification),
    yandexVerification: code(i.yandexVerification),
    gaId: /^G-[A-Z0-9]{4,15}$/.test(ga) ? ga : "",
    ymId: /^\d{4,12}$/.test(ym) ? ym : "",
    city: str(i.city, 80),
    country: str(i.country, 80),
  };
}

// Токен меняется только если прислан новый (непустой); пустое поле = «оставить как есть».
export function sanitizeTelegram(input, current) {
  const i = input || {};
  const ids = (Array.isArray(i.chatIds) ? i.chatIds : String(i.chatIds ?? "").split(/[\s,;]+/))
    .map((s) => String(s).trim()).filter((s) => /^-?\d{4,20}$/.test(s) || /^@[A-Za-z0-9_]{5,32}$/.test(s));
  const out = {
    enabled: i.enabled !== false,
    bot: i.bot !== false,
    token: current.token,
    chatIds: [...new Set(ids)].slice(0, 10),
    apiBase: origin(i.apiBase),
  };
  const token = str(i.token, 100);
  if (i.clearToken) out.token = "";
  else if (token) {
    if (!/^\d{5,15}:[\w-]{30,60}$/.test(token)) return { error: "Токен выглядит неверно. Он должен быть вида 123456789:AAH… (скопируйте целиком из @BotFather)" };
    out.token = token;
  }
  return { value: out };
}

// strict=true — заявка с сайта: только номера +998. strict=false — импорт старых заявок из резервной копии.
export function validateApplication(d, { strict = true } = {}) {
  const name = str(d?.name, 80);
  const rawAge = String(d?.age ?? "").trim();
  const age = Number(rawAge);
  const message = str(d?.message, 800);
  if (name.length < 2) return { error: "Укажите имя" };
  // Возраст: целое число без нуля в начале (не «01», не «7.5»); границы для группы проверяются отдельно.
  if (strict ? !/^[1-9]\d{0,2}$/.test(rawAge) : !(Number.isFinite(age) && age >= 1 && age <= 120)) return { error: "Укажите возраст цифрами, например 9" };
  let phone;
  if (strict) {
    const r = normalizeUzPhone(d?.phone);
    if (r.error) return { error: r.error };
    phone = r.value;
  } else {
    phone = str(d?.phone, 25);
    if (phone.replace(/\D/g, "").length < 7) return { error: "Некорректный телефон" };
  }
  return { value: { name, age: Math.round(age), phone, message } };
}

// Импорт заявок из резервной копии.
export function sanitizeApplicationsImport(list) {
  return arr(list, 20000).map((a) => {
    const { value } = validateApplication(a, { strict: false });
    if (!value) return null;
    const created = new Date(a.createdAt);
    return {
      id: /^[\w-]{8,64}$/.test(a.id) ? a.id : crypto.randomUUID(),
      ...value,
      status: ["new", "processed", "archived"].includes(a.status) ? a.status : "new",
      note: str(a.note, 1000),
      group: str(a.group, 150),
      groupId: str(a.groupId, 24),
      createdAt: isNaN(created) ? new Date().toISOString() : created.toISOString(),
      telegramSent: Boolean(a.telegramSent),
      telegramError: str(a.telegramError, 300),
      telegramAttempts: Number(a.telegramAttempts) || 0,
    };
  }).filter(Boolean);
}
