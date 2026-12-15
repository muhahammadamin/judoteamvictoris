// TEAM VICTORIS на Cloudflare Workers (бесплатный тариф).
// • Файлы сборки (frontend/dist) раздаёт Cloudflare напрямую (binding ASSETS).
// • Всё остальное (API, страницы, фото, robots/sitemap) обрабатывает один Durable Object «Site»:
//   в нём живёт база (как раньше в памяти Node-сервера), поэтому запросы видят одни и те же данные.
// • База хранится в хранилище Durable Object и после каждого изменения копируется в Supabase (db.json),
//   при самом первом запуске загружается оттуда же. Фото — в Supabase Storage (uploads/*), с кэшем Cloudflare.
// • Telegram-бот работает через webhook (/api/telegram/webhook), повтор неотправленных заявок — через alarm.
import { DurableObject } from "cloudflare:workers";
import crypto from "node:crypto";
import { defaults, merge } from "../backend/defaults.js";
import { createCloud } from "../backend/cloud.js";
import { setDb, setEnv, getDb } from "../backend/state.js";
import { handle, prepareDb, isAppPath, MIME } from "../backend/app.js";
import { tgConfig, tgCall, retryFailed, bot, BOT_COMMANDS } from "../backend/telegram.js";
import { siteUrl } from "../backend/seo.js";

const CHUNK = 512 * 1024; // значение в хранилище Durable Object ограничено, поэтому база пишется частями
const RETRY_MS = 5 * 60_000;

export class Site extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    setEnv(env);
    this.cloud = createCloud({ url: env.SUPABASE_URL, key: env.SUPABASE_SERVICE_KEY, bucket: env.SUPABASE_BUCKET });
    this.pushing = Promise.resolve();
    this.latest = null;
    this.hookKey = "";
    ctx.blockConcurrencyWhile(() => this.load());
  }

  /* ---------- База ---------- */
  async readStored() {
    const n = await this.ctx.storage.get("db:parts");
    if (!n) return null;
    const keys = [...Array(n).keys()].map((i) => "db:" + i);
    const parts = await this.ctx.storage.get(keys);
    return JSON.parse(keys.map((k) => parts.get(k)).join(""));
  }

  async load() {
    // Продакшен без ключей Supabase: не создаём пустую базу (иначе данные из Supabase потом не перенесутся).
    if (this.env.REQUIRE_SUPABASE === "1" && !this.cloud.enabled) { this.notReady = true; return; }
    let data = await this.readStored();
    let fromCloud = false;
    if (!data && this.cloud.enabled) {
      // Первый запуск: переносим базу из Supabase (её туда сохранял сервер на Render).
      await this.cloud.ensureBucket();
      const buf = await this.cloud.getObject("db.json");
      if (buf) { data = JSON.parse(buf.toString("utf8")); fromCloud = true; }
    }
    const db = data ? merge(defaults(), data) : defaults();
    setDb(db, () => this.persist());
    prepareDb();
    await this.writeStored(JSON.stringify(db));
    if (!fromCloud && this.cloud.enabled) this.queuePush(JSON.stringify(db, null, 2));
    this.hookKey = (await this.ctx.storage.get("hookKey")) || "";
    bot.running = Boolean(this.hookKey && this.hookKey !== "off");
    bot.username = (await this.ctx.storage.get("botUsername")) || "";
  }

  async writeStored(json) {
    const parts = {};
    let n = 0;
    for (let i = 0; i < json.length; i += CHUNK) parts["db:" + n++] = json.slice(i, i + CHUNK);
    parts["db:parts"] = n;
    await this.ctx.storage.put(parts);
  }

  async persist() {
    const db = getDb();
    await this.writeStored(JSON.stringify(db));
    if (this.cloud.enabled) this.queuePush(JSON.stringify(db, null, 2));
  }

  // Копия в Supabase: всегда последняя версия, по очереди; при сбое — повтор через alarm.
  queuePush(json) {
    this.latest = json;
    this.pushing = this.pushing.then(async () => {
      if (this.latest === null) return;
      const body = this.latest; this.latest = null;
      try {
        await this.cloud.putObject("db.json", body, "application/json");
        Object.assign(this.cloud.status, { ok: true, error: "", lastSync: new Date().toISOString() });
      } catch (e) {
        Object.assign(this.cloud.status, { ok: false, error: e.message });
        console.error("[storage]", e.message);
        this.cloudDirty = true;
        await this.scheduleAlarm(30_000);
      }
    });
    this.ctx.waitUntil(this.pushing);
  }

  async scheduleAlarm(ms) {
    const at = Date.now() + ms;
    const cur = await this.ctx.storage.getAlarm();
    if (!cur || cur > at) await this.ctx.storage.setAlarm(at);
  }

  async alarm() {
    if (this.cloudDirty && this.cloud.enabled) { this.cloudDirty = false; this.queuePush(JSON.stringify(getDb(), null, 2)); }
    const left = await retryFailed().catch((e) => { console.error("[telegram]", e.message); return 0; });
    if (left > 0) await this.scheduleAlarm(RETRY_MS);
  }

  /* ---------- Фото ---------- */
  get uploads() {
    const cloud = this.cloud;
    const cacheKey = (name) => new Request(`https://uploads.internal/${name}`);
    return {
      async put(name, buf, type) {
        if (!cloud.enabled) throw Object.assign(new Error("Хранилище фото не настроено (SUPABASE_URL и SUPABASE_SERVICE_KEY)"), { status: 503 });
        try { await cloud.putObject("uploads/" + name, buf, type); }
        catch (e) {
          console.error("[storage]", e.message);
          throw Object.assign(new Error("Не удалось сохранить фото в облачное хранилище, попробуйте ещё раз"), { status: 502 });
        }
      },
      async get(name) {
        const type = MIME[(name.match(/\.[a-z0-9]+$/i)?.[0] || "").toLowerCase()] || "application/octet-stream";
        const cache = caches.default;
        const hit = await cache.match(cacheKey(name)).catch(() => null);
        if (hit) return { body: hit.body, type };
        if (!cloud.enabled) return null;
        const buf = await cloud.getObject("uploads/" + name).catch((e) => { console.error("[storage]", e.message); return null; });
        if (!buf) return null;
        await cache.put(cacheKey(name), new Response(buf, { headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800" } })).catch(() => {});
        return { body: buf, type };
      },
      async remove(name) {
        await caches.default.delete(cacheKey(name)).catch(() => {});
        if (cloud.enabled) await cloud.deleteObject("uploads/" + name);
      },
    };
  }

  /* ---------- Telegram webhook ---------- */
  webhookSecret() {
    return crypto.createHmac("sha256", getDb().secret).update("telegram-webhook").digest("hex").slice(0, 48);
  }

  // Регистрирует (или снимает) webhook, когда меняются токен, адрес сайта или секрет. force — проверить заново.
  async syncWebhook(origin, force = false) {
    const db = getDb();
    const cfg = tgConfig();
    const want = Boolean(cfg.token && cfg.enabled && db.settings.telegram.bot !== false);
    const base = siteUrl(origin, db.settings.seo);
    if (want && !base.startsWith("https://")) return; // Telegram принимает только https (локальная разработка)
    const key = want ? `${cfg.token}|${base}|${this.webhookSecret()}` : "off";
    if (!force && key === this.hookKey) return;
    if (!want) {
      if (cfg.token) await tgCall("deleteWebhook", {}, cfg);
      bot.running = false;
    } else {
      const me = await tgCall("getMe", {}, cfg);
      if (!me.ok) { bot.running = false; bot.lastError = me.error; return; }
      const r = await tgCall("setWebhook", {
        url: base + "/api/telegram/webhook",
        secret_token: this.webhookSecret(),
        allowed_updates: ["message", "callback_query"],
      }, cfg);
      if (!r.ok) { bot.running = false; bot.lastError = r.error; return; }
      await tgCall("setMyCommands", { commands: BOT_COMMANDS }, cfg);
      bot.running = true; bot.lastError = ""; bot.username = me.result.username;
      await this.ctx.storage.put("botUsername", bot.username);
    }
    this.hookKey = key;
    await this.ctx.storage.put("hookKey", key);
  }

  /* ---------- Запросы ---------- */
  async fetch(request) {
    const url = new URL(request.url);
    if (this.notReady) {
      return new Response("<!doctype html><meta charset=utf-8><title>TEAM VICTORIS</title><p style=\"font:18px sans-serif;text-align:center;margin-top:20vh\">Сайт обновляется, загляните через несколько минут.</p>",
        { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Retry-After": "300", "Cache-Control": "no-store" } });
    }
    // Первый запрос с настоящего адреса сайта подключает бота (адрес нужен Telegram для webhook).
    this.ctx.waitUntil(this.syncWebhook(url.origin).catch((e) => console.error("[bot]", e.message)));
    return handle(request, {
      ip: request.headers.get("cf-connecting-ip") || "",
      cloud: this.cloud,
      storageName: "cloudflare",
      uploads: this.uploads,
      template: async () => {
        const res = await this.env.ASSETS.fetch(new Request(new URL("/index.html", url)));
        return res.ok ? res.text() : null;
      },
      background: (p) => this.ctx.waitUntil(Promise.resolve(p).catch((e) => console.error(e))),
      onTelegramChange: (origin, force) => this.syncWebhook(origin, force),
      onNotifyFailed: () => this.scheduleAlarm(RETRY_MS),
      webhookSecret: this.webhookSecret(),
    });
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!isAppPath(url.pathname)) return env.ASSETS.fetch(request);
    const stub = env.SITE.get(env.SITE.idFromName("main"));
    return stub.fetch(request);
  },
};
