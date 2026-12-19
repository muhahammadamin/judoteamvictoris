// TEAM VICTORIS — API и страницы сайта в формате Request → Response (Fetch API).
// Один и тот же код работает в Node.js (server.js) и в Cloudflare Worker (worker/index.js).
// Всё, что зависит от платформы (фото, шаблон страницы, фоновые задачи), передаётся в объекте platform:
//   platform.ip                 — адрес посетителя
//   platform.cloud              — { enabled, status } хранилища Supabase (для админки)
//   platform.uploads            — { put(name, buf, type), get(name) → { body, type } | null, remove(name) }
//   platform.template()         — текст frontend/dist/index.html или null
//   platform.background(promise)— выполнить задачу после ответа (Cloudflare: waitUntil)
//   platform.onTelegramChange() — настройки бота изменились (Cloudflare: перерегистрировать webhook)
//   platform.onNotifyFailed()   — заявка не ушла в Telegram (Cloudflare: запланировать повтор)
//   platform.webhookSecret      — секрет webhook Telegram (только Cloudflare)
//   platform.ephemeralHost      — данные на временном диске (Render без Supabase)
import crypto from "node:crypto";
import { getDb, save, env } from "./state.js";
import { hashPassword, verifyPassword, isLegacyHash, signToken, verifyToken } from "./auth.js";
import { sanitizeContent, sanitizeSeo, sanitizeTelegram, sanitizeTheme, validateApplication, sanitizeApplicationsImport, resolveGroup, ageError, groupLabel } from "./validate.js";
import { themeCss } from "./theme.js";
import { siteUrl, buildHead, buildNoscript, renderHtml, robotsTxt, sitemapXml, computeMeta } from "./seo.js";
import { tgConfig, maskToken, getMe, discoverChats, sendTelegram, notifyApplication, failedApplications, handleUpdate, bot } from "./telegram.js";

const SESSION_MS = 7 * 24 * 3600 * 1000;

/* ---------- Запуск: секрет, администратор, миграции старых данных ---------- */
export function prepareDb() {
  const db = getDb();
  if (!db.secret) db.secret = crypto.randomBytes(32).toString("hex");
  if (!db.admin) {
    const password = env.ADMIN_PASSWORD || crypto.randomBytes(9).toString("base64url");
    db.admin = hashPassword(password);
    console.log("\n=== Создан администратор ===");
    console.log("Пароль:", env.ADMIN_PASSWORD ? "(из ADMIN_PASSWORD)" : password);
    if (!env.ADMIN_PASSWORD) console.log("Сохраните его и смените в админ-панели (раздел «Система»).");
    console.log("============================\n");
  }
  // Аварийный сброс пароля при запуске: RESET_ADMIN_PASSWORD=новыйпароль.
  // Если пароль уже такой (переменную забыли удалить), сессии не сбрасываются при каждом перезапуске.
  if (env.RESET_ADMIN_PASSWORD) {
    const pw = env.RESET_ADMIN_PASSWORD;
    if (pw.length < 8) console.error("RESET_ADMIN_PASSWORD короче 8 символов — сброс пропущен.");
    else if (!verifySafe(pw, db.admin) || isLegacyHash(db.admin)) {
      db.admin = hashPassword(pw);
      db.secret = crypto.randomBytes(32).toString("hex");
      console.log("[admin] пароль администратора сброшен через RESET_ADMIN_PASSWORD. Удалите эту переменную после входа!");
    }
  }
  // Расписание из прежних версий: у групп должны быть id и поля возраста (по id форма записи находит группу).
  db.content.schedule.forEach((r) => {
    r.id ||= "g" + crypto.randomBytes(4).toString("hex");
    r.ageMin ??= null; r.ageMax ??= null;
  });
  // Заявки из прежних версий: добавляем недостающие поля.
  for (const a of db.applications) {
    a.note ??= ""; a.group ??= ""; a.groupId ??= ""; a.telegramError ??= ""; a.telegramAttempts ??= a.telegramSent ? 1 : 0;
  }
}

// Проверка пароля без исключений (старый хеш scrypt может быть недоступен в Cloudflare Worker).
function verifySafe(password, rec) {
  try { return verifyPassword(password, rec); } catch { return false; }
}

/* ---------- Утилиты ---------- */
const httpError = (status, message) => Object.assign(new Error(message), { status });

const send = (status, body, headers = {}) => {
  const isObj = typeof body === "object" && !(body instanceof Uint8Array);
  return new Response(isObj ? JSON.stringify(body) : body, {
    status,
    headers: {
      "Content-Type": isObj ? "application/json" : "text/plain; charset=utf-8",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
};

async function readBody(req, limit) {
  if (Number(req.headers.get("content-length") || 0) > limit) throw httpError(413, "Слишком большой запрос");
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.length > limit) throw httpError(413, "Слишком большой запрос");
  return buf;
}

async function readJson(req, limit = 1_000_000) {
  const buf = await readBody(req, limit);
  try { return JSON.parse(buf.toString() || "{}"); }
  catch { throw httpError(400, "Неверный JSON"); }
}

const buckets = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  if (buckets.size > 5000) for (const [k, v] of buckets) if (!v.some((t) => now - t < 3600_000)) buckets.delete(k);
  const hits = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  hits.push(now); buckets.set(key, hits);
  return hits.length > max;
}

const getCookie = (req, name) =>
  (req.headers.get("cookie") || "").split(";").map((s) => s.trim().split("=")).find(([k]) => k === name)?.[1];
const isAdmin = (req) => verifyToken(getDb().secret, getCookie(req, "tv_session"));
const sessionCookie = (url) => {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `tv_session=${signToken(getDb().secret, SESSION_MS)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}${secure}`;
};

/* ---------- Изображения ---------- */
const IMG_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp" };
const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
function sniffType(b) {
  if (b[0] === 0xff && b[1] === 0xd8) return "image/jpeg";
  if (b.subarray(0, 8).equals(PNG_SIG)) return "image/png";
  if (b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}
const uploadName = (u) => (u?.startsWith("/uploads/") ? u.slice("/uploads/".length) : "");
export const validUploadName = (name) => /^[\w-][\w.-]*$/.test(name);

/* ---------- Настройки для админки (без секретов) ---------- */
function settingsView(url, platform) {
  const db = getDb();
  const cfg = tgConfig();
  const base = siteUrl(url.origin, db.settings.seo);
  const cloud = platform.cloud || { enabled: false, status: {} };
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
    storage: { cloud: cloud.enabled, ok: cloud.status.ok, error: cloud.status.error, lastSync: cloud.status.lastSync, ephemeralHost: Boolean(platform.ephemeralHost) },
    seo: db.settings.seo,
    seoMeta: { ...computeMeta(db.content, db.settings.seo), effectiveSiteUrl: base, https: base.startsWith("https://"), fromEnv: Boolean(env.SITE_URL) },
  };
}

/* ---------- API ---------- */
async function api(req, url, platform) {
  const db = getDb();
  const p = url.pathname, m = req.method;
  const ip = platform.ip || "";
  const removeUpload = (u) => {
    const name = uploadName(u);
    if (name && validUploadName(name)) platform.background(Promise.resolve().then(() => platform.uploads.remove(name)).catch(() => {}));
  };
  const notify = (a) => platform.background(notifyApplication(a)
    .then((r) => { if (!r.ok) platform.onNotifyFailed?.(); })
    .catch((e) => console.error("[telegram]", e.message)));
  const telegramChanged = async (force = false) => {
    if (platform.onTelegramChange) await platform.onTelegramChange(url.origin, force).catch((e) => console.error("[bot]", e.message));
  };

  if (p === "/api/health") {
    const cloud = platform.cloud || { enabled: false, status: {} };
    return send(200, { ok: true, storage: cloud.enabled ? (cloud.status.ok ? "supabase" : "supabase-error") : (platform.storageName || "local") });
  }
  if (p === "/api/content" && m === "GET") return send(200, db.content, { "Cache-Control": "no-cache" });

  // Webhook Telegram (только в Cloudflare: в Node бот сам опрашивает Telegram).
  if (p === "/api/telegram/webhook" && m === "POST") {
    const given = Buffer.from(req.headers.get("x-telegram-bot-api-secret-token") || "");
    const expected = Buffer.from(platform.webhookSecret || "");
    if (!expected.length || given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return send(401, { ok: false });
    const update = await readJson(req);
    bot.running = true; bot.lastError = "";
    await handleUpdate(update);
    return send(200, { ok: true });
  }

  if (p === "/api/applications" && m === "POST") {
    // Мягкий лимит на любые попытки (защита от перебора), чтобы человек, ошибшийся в номере, не блокировал себя.
    if (limited("appTry:" + ip, 30, 3600_000)) return send(429, { ok: false, error: "Слишком много попыток, попробуйте позже" });
    const data = await readJson(req);
    if (data.website) return send(200, { ok: true }); // honeypot
    const { value, error } = validateApplication(data);
    if (error) return send(400, { ok: false, error });
    // Группа (необязательно) и допустимый возраст: у группы свой диапазон, иначе общий из настроек.
    const info = resolveGroup(db.content, data.groupId);
    if (info.error) return send(400, { ok: false, error: info.error });
    const ageProblem = ageError(value.age, info.min, info.max, info.group);
    if (ageProblem) return send(400, { ok: false, error: ageProblem });
    if (info.group) { value.group = groupLabel(info.group); value.groupId = info.group.id; }
    else { value.group = ""; value.groupId = ""; }
    // Защита от двойного нажатия и повторов: тот же номер за последние 10 минут не создаёт вторую заявку.
    const dup = db.applications.find((a) => a.phone === value.phone && Date.now() - new Date(a.createdAt) < 600_000);
    if (dup) return send(200, { ok: true });
    // Строгий лимит считается только по успешно принятым заявкам: 5 в час с одного адреса.
    if (limited("app:" + ip, 5, 3600_000)) return send(429, { ok: false, error: "Слишком много заявок, попробуйте позже" });
    const app = {
      id: crypto.randomUUID(), ...value, status: "new", note: "", createdAt: new Date().toISOString(),
      telegramSent: false, telegramError: "", telegramAttempts: 0,
    };
    db.applications.unshift(app);
    await save();
    notify(app); // в фоне; результат виден в админке
    return send(200, { ok: true });
  }

  if (p === "/api/auth/login" && m === "POST") {
    if (limited("login:" + ip, 10, 900_000)) return send(429, { ok: false, error: "Слишком много попыток" });
    const { password } = await readJson(req);
    if (typeof password !== "string") return send(401, { ok: false, error: "Неверный пароль" });
    let ok;
    try { ok = verifyPassword(password, db.admin); }
    catch {
      return send(401, { ok: false, error: "Пароль сохранён в старом формате, который этот сервер не проверяет. Задайте переменную RESET_ADMIN_PASSWORD и перезапустите сервер." });
    }
    if (!ok) return send(401, { ok: false, error: "Неверный пароль" });
    if (isLegacyHash(db.admin)) { db.admin = hashPassword(password); await save(); } // переход на новый формат хеша
    return send(200, { ok: true }, { "Set-Cookie": sessionCookie(url) });
  }
  if (p === "/api/auth/logout" && m === "POST") {
    return send(200, { ok: true }, { "Set-Cookie": "tv_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0" });
  }

  /* ---- Всё ниже — только для администратора ---- */
  if (!p.startsWith("/api/admin/") && p !== "/api/auth/me") return send(404, { error: "Not found" });
  if (!isAdmin(req)) return send(401, { ok: false, error: "Требуется вход" });
  if (p === "/api/auth/me") return send(200, { ok: true });

  /* Заявки */
  if (p === "/api/admin/applications" && m === "GET") return send(200, db.applications);

  if (p === "/api/admin/applications/bulk" && m === "POST") {
    const { ids, action } = await readJson(req);
    if (!Array.isArray(ids) || !["new", "processed", "archived", "delete"].includes(action)) return send(400, { error: "Неверный запрос" });
    const set = new Set(ids.map(String));
    if (action === "delete") db.applications = db.applications.filter((a) => !set.has(a.id));
    else db.applications.forEach((a) => { if (set.has(a.id)) a.status = action; });
    await save();
    return send(200, db.applications);
  }

  if (p === "/api/admin/applications/retry-failed" && m === "POST") {
    const list = failedApplications();
    let sent = 0;
    for (const a of list.slice(0, 30)) if ((await notifyApplication(a)).ok) sent++;
    return send(200, { ok: true, total: list.length, sent, applications: db.applications });
  }

  const tgResend = p.match(/^\/api\/admin\/applications\/([\w-]+)\/telegram$/);
  if (tgResend && m === "POST") {
    const a = db.applications.find((x) => x.id === tgResend[1]);
    if (!a) return send(404, { error: "Не найдено" });
    const r = await notifyApplication(a);
    return send(200, { ok: r.ok, error: r.error || "", application: a });
  }

  const appMatch = p.match(/^\/api\/admin\/applications\/([\w-]+)$/);
  if (appMatch) {
    const idx = db.applications.findIndex((a) => a.id === appMatch[1]);
    if (idx < 0) return send(404, { error: "Не найдено" });
    if (m === "PATCH") {
      const { status, note } = await readJson(req);
      const a = db.applications[idx];
      if (status !== undefined) {
        if (!["new", "processed", "archived"].includes(status)) return send(400, { error: "Неверный статус" });
        a.status = status;
      }
      if (note !== undefined) a.note = String(note).trim().slice(0, 1000);
      await save();
      return send(200, a);
    }
    if (m === "DELETE") { db.applications.splice(idx, 1); await save(); return send(200, { ok: true }); }
  }

  /* Контент */
  if (p === "/api/admin/content" && m === "PUT") {
    const next = sanitizeContent(await readJson(req), db.content);
    const kept = new Set(next.team.map((t) => t.photo));
    db.content.team.forEach((t) => { if (t.photo && !kept.has(t.photo)) removeUpload(t.photo); }); // фото удалённых участников
    db.content = next;
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    return send(200, db.content);
  }

  /* Оформление (цвета) */
  if (p === "/api/admin/theme" && m === "PUT") {
    const { value, error } = sanitizeTheme(await readJson(req));
    if (error) return send(400, { error });
    db.content.theme = value;
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    return send(200, db.content.theme);
  }

  /* Настройки */
  if (p === "/api/admin/settings" && m === "GET") return send(200, settingsView(url, platform));

  if (p === "/api/admin/settings/seo" && m === "PUT") {
    db.settings.seo = sanitizeSeo(await readJson(req));
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    await telegramChanged(); // адрес сайта для webhook мог измениться
    return send(200, settingsView(url, platform));
  }

  if (p === "/api/admin/settings/telegram" && m === "PUT") {
    const { value, error } = sanitizeTelegram(await readJson(req), db.settings.telegram);
    if (error) return send(400, { error });
    db.settings.telegram = value;
    await save();
    await telegramChanged();
    return send(200, settingsView(url, platform));
  }

  if (p === "/api/admin/telegram/check" && m === "POST") {
    const r = await getMe();
    if (r.ok) await telegramChanged(true);
    return send(200, r.ok ? { ok: true, bot: { username: r.result.username, name: r.result.first_name } } : { ok: false, error: r.error });
  }
  if (p === "/api/admin/telegram/discover" && m === "POST") return send(200, await discoverChats());
  if (p === "/api/admin/telegram/test" && m === "POST") {
    return send(200, await sendTelegram("✅ <b>TEAM VICTORIS</b>: проверка связи.\nЕсли вы видите это сообщение, уведомления о заявках работают."));
  }

  /* Фото */
  if (p === "/api/admin/upload") {
    const kind = url.searchParams.get("kind");
    const receive = async (prefix) => {
      const buf = await readBody(req, 6 * 1024 * 1024);
      const type = sniffType(buf);
      if (!type) throw httpError(400, "Допустимы JPG, PNG, WebP");
      const name = `${prefix}-${crypto.randomBytes(6).toString("hex")}${IMG_TYPES[type]}`;
      await platform.uploads.put(name, buf, type);
      return "/uploads/" + name;
    };
    if (kind === "team") {
      const member = db.content.team.find((t) => t.id === url.searchParams.get("id"));
      if (!member) return send(400, { error: "Сначала сохраните участника, затем загрузите фото" });
      if (m === "POST") {
        const photo = await receive("team");
        removeUpload(member.photo);
        member.photo = photo;
        db.contentUpdatedAt = new Date().toISOString();
        await save();
        return send(200, db.content.team);
      }
      if (m === "DELETE") {
        removeUpload(member.photo);
        member.photo = ""; await save();
        return send(200, db.content.team);
      }
    }
    if (!["hero", "heroBg", "coach"].includes(kind)) return send(400, { error: "Неверный тип" });
    if (m === "POST") {
      const photo = await receive(kind);
      removeUpload(db.content.images[kind]);
      db.content.images[kind] = photo;
      db.contentUpdatedAt = new Date().toISOString();
      await save();
      return send(200, db.content.images);
    }
    if (m === "DELETE") {
      removeUpload(db.content.images[kind]);
      db.content.images[kind] = ""; await save();
      return send(200, db.content.images);
    }
  }

  /* Резервная копия */
  if (p === "/api/admin/backup" && m === "GET") {
    const stamp = new Date().toISOString().slice(0, 10);
    const body = JSON.stringify({
      app: "team-victoris", version: 2, exportedAt: new Date().toISOString(),
      content: db.content, settings: db.settings, applications: db.applications,
    }, null, 2);
    return send(200, body, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="team-victoris-backup-${stamp}.json"` });
  }
  if (p === "/api/admin/restore" && m === "POST") {
    const data = await readJson(req, 10_000_000);
    if (data?.app !== "team-victoris" || !data.content) return send(400, { error: "Это не файл резервной копии TEAM VICTORIS" });
    const content = sanitizeContent(data.content, db.content);
    if (data.content.theme) { const th = sanitizeTheme(data.content.theme); if (th.value) content.theme = th.value; }
    const seo = sanitizeSeo(data.settings?.seo);
    const tg = data.settings?.telegram
      ? sanitizeTelegram({ ...data.settings.telegram, chatIds: data.settings.telegram.chatIds || [] }, db.settings.telegram)
      : { value: db.settings.telegram };
    if (tg.error) return send(400, { error: tg.error });
    db.content = content;
    db.settings = { seo, telegram: tg.value };
    if (Array.isArray(data.applications)) db.applications = sanitizeApplicationsImport(data.applications);
    db.contentUpdatedAt = new Date().toISOString();
    await save();
    await telegramChanged();
    return send(200, { ok: true, applications: db.applications.length });
  }

  /* Пароль */
  if (p === "/api/admin/password" && m === "POST") {
    const { current, next } = await readJson(req);
    if (!verifySafe(String(current || ""), db.admin)) return send(400, { error: "Текущий пароль неверен" });
    if (typeof next !== "string" || next.length < 8) return send(400, { error: "Новый пароль — минимум 8 символов" });
    db.admin = hashPassword(next);
    db.secret = crypto.randomBytes(32).toString("hex"); // завершает все прежние сессии
    await save();
    await telegramChanged(); // секрет webhook зависит от db.secret
    return send(200, { ok: true }, { "Set-Cookie": sessionCookie(url) });
  }

  return send(404, { error: "Not found" });
}

/* ---------- Страницы ---------- */
async function servePage(url, platform) {
  const db = getDb();
  const template = await platform.template();
  if (!template) return send(503, "Фронтенд не собран. Выполните: npm run install:all && npm run build");

  const pathname = url.pathname.replace(/\/+$/, "") || "/";
  const seo = db.settings.seo;
  // Цвета вставляются прямо в страницу, поэтому при загрузке нет «мигания» красного перед нужным цветом.
  const themeTag = `<style id="tv-theme">${themeCss(db.content.theme)}</style>`;
  const isAdminPage = pathname === "/admin" || pathname.startsWith("/admin/");
  const isHome = pathname === "/";
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" };
  let html;
  if (isHome) {
    html = renderHtml(template, { head: themeTag + "\n  " + buildHead(db.content, seo, siteUrl(url.origin, seo)), noscript: buildNoscript(db.content) });
    if (seo.noindex) headers["X-Robots-Tag"] = "noindex, nofollow";
  } else {
    // Админка и несуществующие адреса не должны попадать в поисковую выдачу.
    html = renderHtml(template, { head: themeTag + '\n  <title>TEAM VICTORIS</title>\n  <meta name="robots" content="noindex,nofollow">' });
    headers["X-Robots-Tag"] = "noindex, nofollow";
  }
  // Неизвестный адрес: отдаём 404 (клиентский роутер вернёт посетителя на главную).
  return new Response(html, { status: isHome || isAdminPage ? 200 : 404, headers });
}

/* ---------- Точка входа ---------- */
// Обрабатывает /api/*, /robots.txt, /sitemap.xml, /uploads/* и страницы (адреса без расширения).
// Файлы сборки (assets, favicon) раздаёт сама платформа.
export async function handle(req, platform) {
  const url = new URL(req.url);
  try {
    if (url.pathname.startsWith("/api/")) return await api(req, url, platform);
    if (req.method !== "GET" && req.method !== "HEAD") return send(405, "Method not allowed");

    const seo = getDb().settings.seo;
    if (url.pathname === "/robots.txt") {
      return new Response(robotsTxt(siteUrl(url.origin, seo), seo.noindex), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    if (url.pathname === "/sitemap.xml") {
      if (seo.noindex) return send(404, "Not found");
      return new Response(sitemapXml(siteUrl(url.origin, seo), getDb().contentUpdatedAt), { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    }
    if (url.pathname.startsWith("/uploads/")) {
      const name = decodeURIComponent(url.pathname.slice("/uploads/".length));
      const file = validUploadName(name) ? await platform.uploads.get(name) : null;
      if (!file) return send(404, "Not found");
      return new Response(file.body, { headers: { "Content-Type": file.type, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
    }
    return await servePage(url, platform);
  } catch (e) {
    if (e.status) return send(e.status, { ok: false, error: e.message });
    console.error(e);
    return send(500, { ok: false, error: "Внутренняя ошибка" });
  }
}

// Отдаётся ли адрес приложением (а не файлом сборки): API, служебные файлы, фото и страницы без расширения.
export const isAppPath = (pathname) =>
  pathname.startsWith("/api/") || pathname.startsWith("/uploads/") ||
  pathname === "/robots.txt" || pathname === "/sitemap.xml" ||
  pathname === "/index.html" || !/\.[a-z0-9]+$/i.test(pathname);

export const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain", ".xml": "application/xml",
};
