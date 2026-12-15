// JSON-хранилище: один файл data/db.json, атомарная запись, без внешних зависимостей.
import fs from "node:fs";
import path from "node:path";
import { defaults, merge } from "./defaults.js";
import { createCloud } from "./cloud.js";
import { setDb, setEnv } from "./state.js";

setEnv(process.env);
export const cloud = createCloud({ url: process.env.SUPABASE_URL, key: process.env.SUPABASE_SERVICE_KEY, bucket: process.env.SUPABASE_BUCKET });
const { enabled: cloudEnabled, status: cloudStatus, ensureBucket, getObject, putObject } = cloud;

export const DATA_DIR = process.env.DATA_DIR || path.resolve("data");
export const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const DB_FILE = path.join(DATA_DIR, "db.json");

fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export { defaultTexts, defaultTrainer, BELTS } from "./defaults.js";

const readLocal = () => {
  try { return JSON.parse(fs.readFileSync(DB_FILE, "utf8")); } catch { return null; }
};
const writeLocal = async (json) => {
  const tmp = DB_FILE + ".tmp";
  await fs.promises.writeFile(tmp, json);
  await fs.promises.rename(tmp, DB_FILE);
};

// Загрузка базы. С Supabase главная копия — в облаке: локальный диск хостинга временный и стирается при перезапуске.
// Если облако недоступно, сервер НЕ стартует с пустой базой (иначе он затёр бы облачную копию значениями по умолчанию).
async function loadFromCloud() {
  for (let attempt = 1; ; attempt++) {
    try {
      await ensureBucket();
      const buf = await getObject("db.json");
      if (buf) {
        console.log("[storage] база загружена из Supabase");
        return { data: JSON.parse(buf.toString("utf8")), fresh: false };
      }
      // В облаке пусто: первый запуск — переносим локальную базу (если есть) или начинаем с настроек по умолчанию.
      console.log("[storage] в Supabase базы ещё нет — переносим текущую и сохраняем в облако");
      return { data: readLocal(), fresh: true };
    } catch (e) {
      cloudStatus.ok = false; cloudStatus.error = e.message;
      console.error(`[storage] попытка ${attempt}: ${e.message}`);
      if (attempt >= 6) {
        console.error("[storage] Supabase недоступен. Проверьте SUPABASE_URL и SUPABASE_SERVICE_KEY и что проект не приостановлен (Restore в панели Supabase).");
        process.exit(1);
      }
      await new Promise((r) => setTimeout(r, attempt * 3000));
    }
  }
}

let db, mustPush = false;
if (cloudEnabled) {
  const { data, fresh } = await loadFromCloud();
  db = data ? merge(defaults(), data) : defaults();
  mustPush = fresh;
  cloudStatus.ok = true; cloudStatus.error = "";
} else {
  const data = readLocal();
  db = data ? merge(defaults(), data) : defaults();
}

// Отправка в облако: всегда последняя версия базы; при сбое — повтор каждые 30 секунд, пока не получится.
let retryTimer = null;
async function pushCloud(json) {
  try {
    await putObject("db.json", json, "application/json");
    cloudStatus.ok = true; cloudStatus.error = ""; cloudStatus.lastSync = new Date().toISOString();
  } catch (e) {
    cloudStatus.ok = false; cloudStatus.error = e.message;
    console.error("[storage]", e.message, "— повтор через 30 с");
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => save(), 30_000);
    retryTimer.unref?.();
  }
}

let writing = Promise.resolve();
export function save() {
  // Последовательная запись: локально атомарно (tmp-файл + rename), затем копия в Supabase.
  writing = writing.then(async () => {
    const json = JSON.stringify(db, null, 2);
    await writeLocal(json).catch((e) => console.error("DB write failed:", e));
    if (cloudEnabled) await pushCloud(json);
  });
  return writing;
}
if (mustPush) await save();
// Раз в сутки — лёгкий запрос в Supabase, чтобы бесплатный проект не считался неактивным.
if (cloudEnabled) setInterval(() => getObject("db.json").catch(() => {}), 24 * 3600_000).unref();

// Хостинг останавливает сервер сигналом SIGTERM (засыпание, новый деплой): дожидаемся незавершённой записи.
for (const sig of ["SIGTERM", "SIGINT"]) {
  process.once(sig, async () => {
    await Promise.race([writing, new Promise((r) => setTimeout(r, 8000))]);
    process.exit(0);
  });
}

setDb(db, save);
export const getDb = () => db;
