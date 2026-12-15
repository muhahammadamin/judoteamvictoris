// Постоянное хранилище в Supabase Storage (бесплатный тариф) — для хостингов без постоянного диска.
// Включается, если заданы SUPABASE_URL и SUPABASE_SERVICE_KEY. В приватном бакете лежат db.json (тексты, настройки,
// заявки) и uploads/* (фотографии). Только встроенный fetch, без зависимостей: работает и в Node, и в Cloudflare Worker.

export function createCloud({ url = "", key = "", bucket = "" } = {}) {
  const BASE = url.trim().replace(/\/+$/, "");
  const KEY = key.trim();
  const BUCKET = (bucket || "team-victoris").trim();
  const enabled = Boolean(BASE && KEY);
  const status = { enabled, ok: enabled, error: "", lastSync: "" };

  const headers = (extra = {}) => ({ apikey: KEY, Authorization: `Bearer ${KEY}`, ...extra });
  const objectUrl = (name) => `${BASE}/storage/v1/object/${BUCKET}/${name.split("/").map(encodeURIComponent).join("/")}`;
  const call = (u, opts = {}, timeoutMs = 20_000) =>
    fetch(u, { ...opts, headers: headers(opts.headers), signal: AbortSignal.timeout(timeoutMs) });
  const errText = async (res) => `${res.status} ${(await res.text().catch(() => "")).slice(0, 200)}`;
  // Supabase отвечает на отсутствующий объект 404 или 400 с "not_found" в теле.
  const isNotFound = (st, body) => st === 404 || (st === 400 && /not.?found/i.test(body));

  // Создаёт приватный бакет, если его ещё нет.
  async function ensureBucket() {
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
  async function getObject(name) {
    const res = await call(objectUrl(name), { method: "GET" }, 60_000);
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    const body = await res.text().catch(() => "");
    if (isNotFound(res.status, body)) return null;
    throw new Error(`Supabase: чтение ${name}: ${res.status} ${body.slice(0, 200)}`);
  }

  async function putObject(name, buf, contentType = "application/octet-stream") {
    const res = await call(objectUrl(name), {
      method: "POST",
      headers: { "Content-Type": contentType, "x-upsert": "true", "Cache-Control": "no-cache" },
      body: buf,
    }, 60_000);
    if (!res.ok) throw new Error(`Supabase: запись ${name}: ${await errText(res)}`);
  }

  async function deleteObject(name) {
    const res = await call(objectUrl(name), { method: "DELETE" });
    if (!res.ok && !isNotFound(res.status, await res.text().catch(() => ""))) {
      console.error(`[storage] не удалось удалить ${name}: ${res.status}`);
    }
  }

  return { enabled, status, ensureBucket, getObject, putObject, deleteObject };
}
