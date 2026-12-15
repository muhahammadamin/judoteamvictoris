// TEAM VICTORIS — запуск на Node.js (локально, Docker, Render). Только встроенные модули Node.js (>=20).
// Вся логика сайта — в app.js; здесь: база на диске/в Supabase, раздача файлов сборки, gzip и Telegram-бот (long polling).
import "./env.js"; // должен импортироваться первым: подгружает .env
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Readable } from "node:stream";
import { save, UPLOADS_DIR, cloud } from "./store.js";
import { handle, prepareDb, isAppPath, validUploadName, MIME } from "./app.js";
import { tgConfig, startRetryLoop, startBot } from "./telegram.js";

const PORT = Number(process.env.PORT) || 3000;
const DIST = path.resolve("frontend/dist");

prepareDb();
await save();

const startCfg = tgConfig();
console.log(startCfg.configured
  ? `[telegram] настроен (токен: ${startCfg.tokenSource}, получателей: ${startCfg.chatIds.length}, уведомления ${startCfg.enabled ? "включены" : "ВЫКЛЮЧЕНЫ"})`
  : "[telegram] не настроен — укажите токен и chat id в админ-панели (раздел «Telegram»)");
startRetryLoop();
startBot();

/* ---------- Фото: локальная папка + копия в Supabase ---------- */
const missing = new Set();
const uploads = {
  // Сохраняет фото локально и (если подключён Supabase) в облако, чтобы оно пережило перезапуск сервера.
  async put(name, buf, type) {
    await fs.promises.writeFile(path.join(UPLOADS_DIR, name), buf);
    if (!cloud.enabled) return;
    try { await cloud.putObject("uploads/" + name, buf, type); }
    catch (e) {
      console.error("[storage]", e.message);
      fs.promises.unlink(path.join(UPLOADS_DIR, name)).catch(() => {});
      throw Object.assign(new Error("Не удалось сохранить фото в облачное хранилище, попробуйте ещё раз"), { status: 502 });
    }
  },
  // После перезапуска локальная папка пуста: недостающее фото скачивается из облака один раз и кэшируется на диске.
  async get(name) {
    if (!validUploadName(name)) return null;
    const file = path.join(UPLOADS_DIR, name);
    if (cloud.enabled && !missing.has(name) && !fs.existsSync(file)) {
      const buf = await cloud.getObject("uploads/" + name).catch((e) => { console.error("[storage]", e.message); return null; });
      if (buf) await fs.promises.writeFile(file, buf);
      else if (missing.size < 1000) missing.add(name);
    }
    try {
      return { body: await fs.promises.readFile(file), type: MIME[path.extname(name).toLowerCase()] || "application/octet-stream" };
    } catch { return null; }
  },
  async remove(name) {
    await fs.promises.unlink(path.join(UPLOADS_DIR, name)).catch(() => {});
    if (cloud.enabled) await cloud.deleteObject("uploads/" + name).catch(() => {});
  },
};

let templateCache = { mtime: 0, text: null };
async function template() {
  const file = path.join(DIST, "index.html");
  try {
    const { mtimeMs } = await fs.promises.stat(file);
    if (mtimeMs !== templateCache.mtime) templateCache = { mtime: mtimeMs, text: await fs.promises.readFile(file, "utf8") };
    return templateCache.text;
  } catch { return null; }
}

/* ---------- Ответ с gzip ---------- */
const wantsGzip = (req) => /\bgzip\b/.test(req.headers["accept-encoding"] || "");
const gzipCache = new Map();

function writeBuffer(req, res, status, headers, buf, cacheKey) {
  const type = headers["content-type"] || headers["Content-Type"] || "";
  if (buf.length > 1024 && /^(text\/|application\/(json|xml|javascript)|image\/svg)/.test(type) && wantsGzip(req)) {
    let gz = cacheKey && gzipCache.get(cacheKey);
    if (!gz) { gz = zlib.gzipSync(buf); if (cacheKey) gzipCache.set(cacheKey, gz); }
    buf = gz; headers["Content-Encoding"] = "gzip";
  }
  headers.Vary = "Accept-Encoding";
  headers["Content-Length"] = buf.length;
  res.writeHead(status, headers);
  res.end(req.method === "HEAD" ? undefined : buf);
}

/* ---------- Файлы сборки (assets, favicon) ---------- */
async function serveDist(req, res, pathname) {
  const rel = path.normalize(decodeURIComponent(pathname)).replace(/^(\.\.[/\\])+/, "");
  const file = path.join(DIST, rel);
  if (!file.startsWith(DIST)) return writeBuffer(req, res, 403, { "Content-Type": "text/plain; charset=utf-8" }, Buffer.from("Forbidden"));
  const hashed = /^[/\\]?assets[/\\]/.test(rel);
  try {
    const st = await fs.promises.stat(file);
    if (!st.isFile()) throw new Error("not a file");
    const headers = {
      "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
      "Cache-Control": hashed ? "public, max-age=31536000, immutable" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    };
    return writeBuffer(req, res, 200, headers, await fs.promises.readFile(file), file + st.mtimeMs);
  } catch {
    return writeBuffer(req, res, 404, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }, Buffer.from("Not found"));
  }
}

/* ---------- Сервер ---------- */
const platformFor = (req) => ({
  ip: (req.headers["x-forwarded-for"]?.split(",")[0] || req.socket.remoteAddress || "").trim(),
  cloud,
  uploads,
  template,
  background: (promise) => { Promise.resolve(promise).catch((e) => console.error(e)); },
  ephemeralHost: Boolean(process.env.RENDER),
});

http.createServer(async (req, res) => {
  try {
    const proto = req.headers["x-forwarded-proto"]?.split(",")[0].trim() || "http";
    const url = new URL(req.url, `${proto}://${req.headers.host || "localhost"}`);
    if ((req.method === "GET" || req.method === "HEAD") && !isAppPath(url.pathname)) return await serveDist(req, res, url.pathname);

    const hasBody = req.method !== "GET" && req.method !== "HEAD";
    const request = new Request(url, {
      method: req.method,
      headers: Object.entries(req.headers).flatMap(([k, v]) => (Array.isArray(v) ? v.map((x) => [k, x]) : [[k, v]])),
      body: hasBody ? Readable.toWeb(req) : undefined,
      duplex: hasBody ? "half" : undefined,
    });
    const response = await handle(request, platformFor(req));
    const headers = Object.fromEntries(response.headers);
    writeBuffer(req, res, response.status, headers, Buffer.from(await response.arrayBuffer()));
  } catch (e) {
    console.error(e);
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: "Внутренняя ошибка" }));
  }
}).listen(PORT, () => console.log(`TEAM VICTORIS: http://localhost:${PORT}`));
