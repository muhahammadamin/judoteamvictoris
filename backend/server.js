// TEAM VICTORIS — API и раздача сайта. Только встроенные модули Node.js (>=20).
import "./env.js"; // должен импортироваться первым: подгружает .env
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { getDb, save, UPLOADS_DIR } from "./store.js";
import { cloudEnabled, cloudStatus, getObject, putObject, deleteObject } from "./cloud.js";
import { hashPassword, verifyPassword, signToken, verifyToken } from "./auth.js";
import { sanitizeContent, sanitizeSeo, sanitizeTelegram, sanitizeTheme, validateApplication, sanitizeApplicationsImport, resolveGroup, ageError, groupLabel } from "./validate.js";
import { themeCss } from "./theme.js";
import { siteUrl, buildHead, buildNoscript, renderHtml, robotsTxt, sitemapXml, computeMeta } from "./seo.js";
import { tgConfig, maskToken, getMe, discoverChats, sendTelegram, notifyApplication, failedApplications, startRetryLoop, startBot, bot } from "./telegram.js";

const PORT = Number(process.env.PORT) || 3000;
const DIST = path.resolve("frontend/dist");
const SESSION_MS = 7 * 24 * 3600 * 1000;
const db = getDb();

/* ---------- Первый запуск: секрет и администратор ---------- */
if (!db.secret) db.secret = crypto.randomBytes(32).toString("hex");
if (!db.admin) {
  const generated = !process.env.ADMIN_PASSWORD;
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(9).toString("base64url");
  db.admin = hashPassword(password);
  console.log("\n=== Создан администратор ===");
  console.log("Пароль:", password);
  if (generated) console.log("Сохраните его и смените в админ-панели (раздел «Система»).");
  console.log("============================\n");
}
// Аварийный сброс пароля при запуске (удобно для Docker и хостингов): RESET_ADMIN_PASSWORD=новыйпароль
if (process.env.RESET_ADMIN_PASSWORD) {
  const pw = process.env.RESET_ADMIN_PASSWORD;
  if (pw.length < 8) console.error("RESET_ADMIN_PASSWORD короче 8 символов — сброс пропущен.");
  else {
    db.admin = hashPassword(pw);
    db.secret = crypto.randomBytes(32).toString("hex");
    console.log("[admin] пароль администратора сброшен через RESET_ADMIN_PASSWORD. Удалите эту переменную после входа!");
  }
}
// Расписание из прежних версий: у групп должны быть id и поля возраста (по id форма записи находит группу).
db.content.schedule.forEach((r, i) => {
  r.id ||= "g" + crypto.randomBytes(4).toString("hex");
  r.ageMin ??= null; r.ageMax ??= null;
});
// Заявки из прежних версий: добавляем недостающие поля.
for (const a of db.applications) {
  a.note ??= ""; a.group ??= ""; a.groupId ??= ""; a.telegramError ??= ""; a.telegramAttempts ??= a.telegramSent ? 1 : 0;
}
await save();

const startCfg = tgConfig();
console.log(startCfg.configured
  ? `[telegram] настроен (токен: ${startCfg.tokenSource}, получателей: ${startCfg.chatIds.length}, уведомления ${startCfg.enabled ? "включены" : "ВЫКЛЮЧЕНЫ"})`
  : "[telegram] не настроен — укажите токен и chat id в админ-панели (раздел «Telegram»)");
startRetryLoop();
startBot();

/* ---------- Утилиты ---------- */
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml",
};

const send = (res, status, body, headers = {}) => {
  const isObj = typeof body === "object" && !Buffer.isBuffer(body);
  res.writeHead(status, {
    "Content-Type": isObj ? "application/json" : "text/plain; charset=utf-8",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(isObj ? JSON.stringify(body) : body);
};

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error("Слишком большой запрос"), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

async function readJson(req, limit = 1_000_000) {
  const buf = await readBody(req, limit);
  try { return JSON.parse(buf.toString() || "{}"); }
  catch { throw Object.assign(new Error("Неверный JSON"), { status: 400 }); }
}

const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  hits.push(now); buckets.set(key, hits);
  return hits.length > max;
}
const ipOf = (req) => (req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress || "").trim();

const getCookie = (req, name) =>
  (req.headers.cookie || "").split(";").map((s) => s.trim().split("=")).find(([k]) => k === name)?.[1];
const isAdmin = (req) => verifyToken(db.secret, getCookie(req, "tv_session"));
const sessionCookie = (req) => {
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  return `tv_session=${signToken(db.secret, SESSION_MS)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`;
};

/* ---------- Изображения ---------- */
const IMG_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
function sniffType(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}
const removeUpload = (url) => {
  if (!url?.startsWith("/uploads/")) return;
  const name = path.basename(url);
  fs.promises.unlink(path.join(UPLOADS_DIR, name)).catch(() => {});
  if (cloudEnabled) deleteObject("uploads/" + name).catch(() => {});
};
// Сохраняет фото локально и (если подключён Supabase) в облако, чтобы оно пережило перезапуск сервера.
async function storeUpload(name, buf, type) {
  await fs.promises.writeFile(path.join(UPLOADS_DIR, name), buf);
  if (!cloudEnabled) return;
  try { await putObject("uploads/" + name, buf, type); }
  catch (e) {
    console.error("[storage]", e.message);
    fs.promises.unlink(path.join(UPLOADS_DIR, name)).catch(() => {});
    throw Object.assign(new Error("Не удалось сохранить фото в облачное хранилище, попробуйте ещё раз"), { status: 502 });
  }
}
// После перезапуска локальная папка пуста: недостающее фото скачивается из облака один раз и кэшируется на диске.
const missing = new Set();
async function fetchUpload(name) {
  const file = path.join(UPLOADS_DIR, name);
  if (!/^[\w-][\w.-]*$/.test(name)) return path.join(UPLOADS_DIR, "_");
  if (!cloudEnabled || missing.has(name) || fs.existsSync(file)) return file;
  const buf = await getObject("uploads/" + name).catch((e) => { console.error("[storage]", e.message); return null; });
  if (buf) await fs.promises.writeFile(file, buf);
  else if (missing.size < 1000) missing.add(name);
  return file;
}

/* ---------- Настройки для админки (без секретов) ---------- */
function settingsView(req) {
  const cfg = tgConfig();
  const base = siteUrl(req, db.settings.seo);
  return {
    telegram: {
      enabled: db.settings.telegram.enabled !== false,
      configured: cfg.configured,
      tokenSet: Boolean(cfg.token),
      tokenMask: maskToken(cfg.token),
      tokenSource: cfg.tokenSource,
      chatIds: cfg.chatIds,
      chatSource: cfg.chatSource,
      apiBase: db.settings.telegram.apiBase,
      bot: db.settings.telegram.bot !== false,
      botRunning: bot.running, botUsername: bot.username, botError: bot.lastError,
      failedCount: failedApplications().length,
    },
    storage: { cloud: cloudEnabled, ok: cloudStatus.ok, error: cloudStatus.error, lastSync: cloudStatus.lastSync, ephemeralHost: Boolean(process.env.RENDER) },
    seo: db.settings.seo,
    seoMeta: { ...computeMeta(db.content, db.settings.seo), effectiveSiteUrl: base, https: base.startsWith("https://"), fromEnv: Boolean(process.env.SITE_URL) },
  };
}

/* ---------- API ---------- */
async function api(req, res, url) {
  const p = url.pathname, m = req.method;

  if (p === "/api/health") return send(res, 200, { ok: true, storage: cloudEnabled ? (cloudStatus.ok ? "supabase" : "supabase-error") : "local" });
  if (p === "/api/content" && m === "GET") return send(res, 200, db.content, { "Cache-Control": "no-cache" });

  if (p === "/api/applications" && m === "POST") {
    // Мягкий лимит на любые попытки (защита от перебора), чтобы человек, ошибшийся в номере, не блокировал себя.
    if (limited("appTry:" + ipOf(req), 30, 3600_000)) return send(res, 429, { ok: false, error: "Слишком много попыток, попробуйте позже" });
    const data = await readJson(req);
    if (data.website) return send(res, 200, { ok: true }); // honeypot
    const { value, error } = validateApplication(data);
    if (error) return send(res, 400, { ok: false, error });
    // Группа (необязательно) и допустимый возраст: у группы свой диапазон, иначе общий из настроек.
    const info = resolveGroup(db.content, data.groupId);
    if (info.error) return send(res, 400, { ok: false, error: info.error });
    const ageProblem = ageError(value.age, info.min, info.max, info.group);
    if (ageProblem) return send(res, 400, { ok: false, error: ageProblem });
    if (info.group) { value.group = groupLabel(info.group); value.groupId = info.group.id; }
    else { value.group = ""; value.groupId = ""; }
    // Защита от двойного нажатия и повторов: тот же номер за последние 10 минут не создаёт вторую заявку.
    const dup = db.applications.find((a) => a.phone === value.phone && Date.now() - new Date(a.createdAt) < 600_000);
    if (dup) return send(res, 200, { ok: true });
    // Строгий лимит считается только по успешно принятым заявкам: 5 в час с одного адреса.
    if (limited("app:" + ipOf(req), 5, 3600_000)) return send(res, 429, { ok: false, error: "Слишком много заявок, попробуйте позже" });
    const app = {
      id: crypto.randomUUID(), ...value, status: "new", note: "", createdAt: new Date().toISOString(),
      telegramSent: false, telegramError: "", telegramAttempts: 0,
    };
    db.applications.unshift(app);
    await save();
    notifyApplication(app); // в фоне; результат виден в админке
    return send(res, 200, { ok: true });
  }

  if (p === "/api/auth/login" && m === "POST") {
    if (limited("login:" + ipOf(req), 10, 900_000)) return send(res, 429, { ok: false, error: "Слишком много попыток" });
    const { password } = await readJson(req);
    if (typeof password !== "string" || !verifyPassword(password, db.admin)) return send(res, 401, { ok: false, error: "Неверный пароль" });
    return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req) });
  }
  if (p === "/api/auth/logout" && m === "POST") {
    return send(res, 200, { ok: true }, { "Set-Cookie": "tv_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
  }

  /* ---- Всё ниже — только для администратора ---- */
  if (!p.startsWith("/api/admin/") && p !== "/api/auth/me") return send(res, 404, { error: "Not found" });
  if (!isAdmin(req)) return send(res, 401, { ok: false, error: "Требуется вход" });
  if (p === "/api/auth/me") return send(res, 200, { ok: true });

  /* Заявки */
  if (p === "/api/admin/applications" && m === "GET") return send(res, 200, db.applications);

  if (p === "/api/admin/applications/bulk" && m === "POST") {
    const { ids, action } = await readJson(req);
    if (!Array.isArray(ids) || !["new", "processed", "archived", "delete"].includes(action)) return send(res, 400, { error: "Неверный запрос" });
    const set = new Set(ids.map(String));
    if (action === "delete") db.applications = db.applications.filter((a) => !set.has(a.id));
    else db.applications.forEach((a) => { if (set.has(a.id)) a.status = action; });
    await save();
    return send(res, 200, db.applications);
  }

  if (p === "/api/admin/applications/retry-failed" && m === "POST") {
    const list = failedApplications();
    let sent = 0;
    for (const a of list.slice(0, 30)) if ((await notifyApplication(a)).ok) sent++;
    return send(res, 200, { ok: true, total: list.length, sent, applications: db.applications });
  }

  const tgResend = p.match(/^\/api\/admin\/applications\/([\w-]+)\/telegram$/);
  if (tgResend && m === "POST") {
    const a = db.applications.find((x) => x.id === tgResend[1]);
    if (!a) return send(res, 404, { error: "Не найдено" });
    const r = await notifyApplication(a);
    return send(res, 200, { ok: r.ok, error: r.error || "", application: a });
  }

  const appMatch = p.match(/^\/api\/admin\/applications\/([\w-]+)$/);
  if (appMatch) {
    const idx = db.applications.findIndex((a) => a.id === appMatch[1]);
    if (idx < 0) return send(res, 404, { error: "Не найдено" });
    if (m === "PATCH") {
      const { status, note } = await readJson(req);
      const a = db.applications[idx];
      if (status !== undefined) {
        if (!["new", "processed", "archived"].includes(status)) return send(res, 400, { error: "Неверный статус" });
        a.status = status;
      }
      if (note !== undefined) a.note = String(note).trim().slice(0, 1000);
      await save();
      return send(res, 200, a);
    }
    if (m === "DELETE") { db.applications.splice(idx, 1); await save(); return send(res, 200, { ok: true }); }
  }

  /* Контент */
  if (p === "/api/admin/content" && m === "PUT") {
    const next = sanitizeContent(await readJson(req), db.content);
    const kept = new Set(next.team.map((m) => m.photo));
    db.content.team.forEach((m) => { if (m.photo && !kept.has(m.photo)) removeUpload(m.photo); }); // фото удалённых участников
    db.content = next;
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    return send(res, 200, db.content);
  }

  /* Оформление (цвета) */
  if (p === "/api/admin/theme" && m === "PUT") {
    const { value, error } = sanitizeTheme(await readJson(req));
    if (error) return send(res, 400, { error });
    db.content.theme = value;
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    return send(res, 200, db.content.theme);
  }

  /* Настройки */
  if (p === "/api/admin/settings" && m === "GET") return send(res, 200, settingsView(req));

  if (p === "/api/admin/settings/seo" && m === "PUT") {
    db.settings.seo = sanitizeSeo(await readJson(req));
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    return send(res, 200, settingsView(req));
  }

  if (p === "/api/admin/settings/telegram" && m === "PUT") {
    const { value, error } = sanitizeTelegram(await readJson(req), db.settings.telegram);
    if (error) return send(res, 400, { error });
    db.settings.telegram = value;
    await save();
    return send(res, 200, settingsView(req));
  }

  if (p === "/api/admin/telegram/check" && m === "POST") {
    const r = await getMe();
    return send(res, 200, r.ok ? { ok: true, bot: { username: r.result.username, name: r.result.first_name } } : { ok: false, error: r.error });
  }
  if (p === "/api/admin/telegram/discover" && m === "POST") return send(res, 200, await discoverChats());
  if (p === "/api/admin/telegram/test" && m === "POST") {
    return send(res, 200, await sendTelegram("✅ <b>TEAM VICTORIS</b>: проверка связи.\nЕсли вы видите это сообщение, уведомления о заявках работают."));
  }

  /* Фото */
  if (p === "/api/admin/upload") {
    const kind = url.searchParams.get("kind");
    if (kind === "team") {
      const member = db.content.team.find((t) => t.id === url.searchParams.get("id"));
      if (!member) return send(res, 400, { error: "Сначала сохраните участника, затем загрузите фото" });
      if (m === "POST") {
        const buf = await readBody(req, 6 * 1024 * 1024);
        const type = sniffType(buf);
        if (!type) return send(res, 400, { error: "Допустимы JPG, PNG, WebP" });
        const name = `team-${crypto.randomBytes(6).toString("hex")}${IMG_TYPES[type]}`;
        await storeUpload(name, buf, type);
        removeUpload(member.photo);
        member.photo = "/uploads/" + name;
        db.contentUpdatedAt = new Date().toISOString();
        await save();
        return send(res, 200, db.content.team);
      }
      if (m === "DELETE") {
        removeUpload(member.photo);
        member.photo = ""; await save();
        return send(res, 200, db.content.team);
      }
    }
    if (!["hero", "coach"].includes(kind)) return send(res, 400, { error: "Неверный тип" });
    if (m === "POST") {
      const buf = await readBody(req, 6 * 1024 * 1024);
      const type = sniffType(buf);
      if (!type) return send(res, 400, { error: "Допустимы JPG, PNG, WebP" });
      const name = `${kind}-${crypto.randomBytes(6).toString("hex")}${IMG_TYPES[type]}`;
      await storeUpload(name, buf, type);
      removeUpload(db.content.images[kind]);
      db.content.images[kind] = "/uploads/" + name;
      db.contentUpdatedAt = new Date().toISOString();
      await save();
      return send(res, 200, db.content.images);
    }
    if (m === "DELETE") {
      removeUpload(db.content.images[kind]);
      db.content.images[kind] = ""; await save();
      return send(res, 200, db.content.images);
    }
  }

  /* Резервная копия */
  if (p === "/api/admin/backup" && m === "GET") {
    const stamp = new Date().toISOString().slice(0, 10);
    const body = JSON.stringify({
      app: "team-victoris", version: 2, exportedAt: new Date().toISOString(),
      content: db.content, settings: db.settings, applications: db.applications,
    }, null, 2);
    return send(res, 200, body, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="team-victoris-backup-${stamp}.json"` });
  }
  if (p === "/api/admin/restore" && m === "POST") {
    const data = await readJson(req, 10_000_000);
    if (data?.app !== "team-victoris" || !data.content) return send(res, 400, { error: "Это не файл резервной копии TEAM VICTORIS" });
    const content = sanitizeContent(data.content, db.content);
    if (data.content.theme) { const th = sanitizeTheme(data.content.theme); if (th.value) content.theme = th.value; }
    const seo = sanitizeSeo(data.settings?.seo);
    const tg = data.settings?.telegram
      ? sanitizeTelegram({ ...data.settings.telegram, chatIds: data.settings.telegram.chatIds || [] }, db.settings.telegram)
      : { value: db.settings.telegram };
    if (tg.error) return send(res, 400, { error: tg.error });
    db.content = content;
    db.settings = { seo, telegram: tg.value };
    if (Array.isArray(data.applications)) db.applications = sanitizeApplicationsImport(data.applications);
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    return send(res, 200, { ok: true, applications: db.applications.length });
  }

  /* Пароль */
  if (p === "/api/admin/password" && m === "POST") {
    const { current, next } = await readJson(req);
    if (!verifyPassword(String(current || ""), db.admin)) return send(res, 400, { error: "Текущий пароль неверен" });
    if (typeof next !== "string" || next.length < 8) return send(res, 400, { error: "Новый пароль — минимум 8 символов" });
    db.admin = hashPassword(next);
    db.secret = crypto.randomBytes(32).toString("hex"); // завершает все прежние сессии
    await save();
    return send(res, 200, { ok: true }, { "Set-Cookie": sessionCookie(req) });
  }

  return send(res, 404, { error: "Not found" });
}

/* ---------- Статика ---------- */
const COMPRESSIBLE = /\.(html|js|css|json|svg|xml|txt)$/i;
const gzipCache = new Map();
const wantsGzip = (req) => /\bgzip\b/.test(req.headers["accept-encoding"] || "");

function sendBuffer(req, res, status, type, buf, cache, extra = {}) {
  const headers = { "Content-Type": type, "Cache-Control": cache, "X-Content-Type-Options": "nosniff", Vary: "Accept-Encoding", ...extra };
  if (buf.length > 1024 && /^(text\/|application\/(json|xml|javascript))/.test(type) && wantsGzip(req)) {
    buf = zlib.gzipSync(buf); headers["Content-Encoding"] = "gzip";
  }
  headers["Content-Length"] = buf.length;
  res.writeHead(status, headers);
  res.end(req.method === "HEAD" ? undefined : buf);
}

async function serveFile(req, res, file, cache) {
  let data = await fs.promises.readFile(file);
  const type = MIME[path.extname(file).toLowerCase()] || "application/octet-stream";
  const headers = { "Content-Type": type, "Cache-Control": cache, "X-Content-Type-Options": "nosniff", Vary: "Accept-Encoding" };
  if (COMPRESSIBLE.test(file) && wantsGzip(req) && data.length > 1024) {
    const key = file + (await fs.promises.stat(file)).mtimeMs;
    let gz = gzipCache.get(key);
    if (!gz) { gz = zlib.gzipSync(data); gzipCache.set(key, gz); }
    data = gz; headers["Content-Encoding"] = "gzip";
  }
  headers["Content-Length"] = data.length;
  res.writeHead(200, headers);
  res.end(req.method === "HEAD" ? undefined : data);
}

async function servePage(req, res, pathname) {
  let template;
  try { template = await fs.promises.readFile(path.join(DIST, "index.html"), "utf8"); }
  catch { return send(res, 503, "Фронтенд не собран. Выполните: npm run install:all && npm run build"); }

  const seo = db.settings.seo;
  // Цвета вставляются прямо в страницу, поэтому при загрузке нет «мигания» красного перед нужным цветом.
  const themeTag = `<style id="tv-theme">${themeCss(db.content.theme)}</style>`;
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const isHome = pathname === "/";
  let html, extra = {};
  if (isHome) {
    html = renderHtml(template, { head: themeTag + "\n  " + buildHead(db.content, seo, siteUrl(req, seo)), noscript: buildNoscript(db.content) });
    if (seo.noindex) extra["X-Robots-Tag"] = "noindex, nofollow";
  } else {
    // Админка и несуществующие адреса не должны попадать в поисковую выдачу.
    html = renderHtml(template, { head: themeTag + '\n  <title>TEAM VICTORIS</title>\n  <meta name="robots" content="noindex,nofollow">' });
    extra["X-Robots-Tag"] = "noindex, nofollow";
  }
  // Неизвестный адрес: отдаём 404 (клиентский роутер вернёт посетителя на главную).
  sendBuffer(req, res, isHome || isAdminPage ? 200 : 404, "text/html; charset=utf-8", Buffer.from(html), "no-cache", extra);
}

async function serveStatic(req, res, pathname) {
  const seo = db.settings.seo;
  if (pathname === "/robots.txt") return sendBuffer(req, res, 200, "text/plain; charset=utf-8", Buffer.from(robotsTxt(siteUrl(req, seo), seo.noindex)), "public, max-age=3600");
  if (pathname === "/sitemap.xml") {
    if (seo.noindex) return send(res, 404, "Not found");
    return sendBuffer(req, res, 200, "application/xml; charset=utf-8", Buffer.from(sitemapXml(siteUrl(req, seo), db.contentUpdatedAt)), "public, max-age=3600");
  }

  if (pathname.startsWith("/uploads/")) {
    const file = await fetchUpload(path.basename(pathname));
    return serveFile(req, res, file, "public, max-age=86400").catch(() => send(res, 404, "Not found"));
  }
  const rel = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = path.join(DIST, rel);
  if (!file.startsWith(DIST)) return send(res, 403, "Forbidden");
  const hashed = rel.startsWith(path.sep + "assets" + path.sep) || rel.startsWith("assets" + path.sep);
  if (path.extname(rel) && rel !== path.sep + "index.html" && rel !== "index.html") {
    try {
      if ((await fs.promises.stat(file)).isFile()) return await serveFile(req, res, file, hashed ? "public, max-age=31536000, immutable" : "public, max-age=3600");
    } catch { /* ниже 404 */ }
    return send(res, 404, "Not found");
  }
  return servePage(req, res, pathname.replace(/\/+$/, "") || "/");
}

/* ---------- Сервер ---------- */
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/api/")) return await api(req, res, url);
    if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, "Method not allowed");
    return await serveStatic(req, res, url.pathname);
  } catch (e) {
    if (e.status) return send(res, e.status, { ok: false, error: e.message });
    console.error(e);
    send(res, 500, { ok: false, error: "Внутренняя ошибка" });
  }
}).listen(PORT, () => console.log(`TEAM VICTORIS: http://localhost:${PORT}`));

/* ---------- Не засыпать на Render Free ----------
   Render усыпляет сервис после 15 мин без входящих запросов. Пингуем себя
   через внешний адрес (идёт через прокси Render и считается трафиком). */
const KEEP_AWAKE_URL = process.env.KEEP_AWAKE_URL || process.env.RENDER_EXTERNAL_URL;
if (KEEP_AWAKE_URL) {
  const ping = () => fetch(new URL("/api/health", KEEP_AWAKE_URL), { signal: AbortSignal.timeout(30000) })
    .catch((e) => console.warn("keep-awake ping failed:", e.message));
  setInterval(ping, 5 * 60 * 1000).unref();
  console.log(`keep-awake: ${KEEP_AWAKE_URL} каждые 5 мин`);
}
