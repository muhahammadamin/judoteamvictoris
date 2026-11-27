// Постоянное хранилище в Supabase Storage (бесплатный тариф) — для хостингов без постоянного диска (Render Free и т.п.).
// Включается, если заданы SUPABASE_URL и SUPABASE_SERVICE_KEY. Без них сайт работает как раньше, только с локальной папкой data.
// В приватном бакете лежат db.json (тексты, настройки, заявки) и uploads/* (фотографии). Только встроенный fetch, без зависимостей.

const BASE = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
const KEY = (process.env.SUPABASE_SERVICE_KEY || "").trim();
const BUCKET = (process.env.SUPABASE_BUCKET || "team-victoris").trim();

export const cloudEnabled = Boolean(BASE && KEY);
export const cloudStatus = { enabled: cloudEnabled, ok: cloudEnabled, error: "", lastSync: "" };

const headers = (extra = {}) => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra });
const objectUrl = (name) => `${BASE}/storage/v1/object/${BUCKET}/${name.split("/").map(encodeURIComponent).join("/")}`;

async function call(url, opts = {}, timeoutMs = 20_000) {
  const res = await fetch(url, { ...opts, headers: headers(opts.headers), signal: AbortSignal.timeout(timeoutMs) });
  return res;
}
const errText = async (res) => `${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`;
// Supabase отвечает на отсутствующий объект 404 или 400 с "not_found" в теле.
const isNotFound = (status, body) => status === 404 || (status === 400 && /not.?found/i.test(body));

// Создаёт приватный бакет, если его ещё нет.
export async function ensureBucket() {
  const res = await call(`${BASE}/storage/v1/bucket`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: BUCKET, name: BUCKET, public: false }),
  });
  if (res.ok) return;
  const body = await res.text().catch(() => "");
  if (res.status === 409 || /already exists|duplicate/i.test(body)) return;
  throw new Error(`Supabase: не удалось создать бакет «${BUCKET}»: ${res.status} ${body.slice(0, 200)}`);
}

// Возвращает Buffer или null, если объекта нет. Любая другая ошибка — исключение.
export async function getObject(name) {
  const res = await call(objectUrl(name), { method: "GET" }, 60_000);
  if (res.ok) return Buffer.from(await res.arrayBuffer());
  const body = await res.text().catch(() => "");
  if (isNotFound(res.status, body)) return null;
  throw new Error(`Supabase: чтение ${name}: ${res.status} ${body.slice(0, 200)}`);
}

export async function putObject(name, buf, contentType = "application/octet-stream") {
  const res = await call(objectUrl(name), {
    method: "POST",
    headers: { "Content-Type": contentType, "x-upsert": "true", "Cache-Control": "no-cache" },
    body: buf,
  }, 60_000);
  if (!res.ok) throw new Error(`Supabase: запись ${name}: ${await errText(res)}`);
}

export async function deleteObject(name) {
  const res = await call(objectUrl(name), { method: "DELETE" });
  if (!res.ok && !isNotFound(res.status, await res.text().catch(() => ""))) {
    console.error(`[storage] не удалось удалить ${name}: ${res.status}`);
  }
}
