// Общее состояние для Node-сервера и Cloudflare Worker: база в памяти, функция сохранения и переменные окружения.
// Платформа (store.js в Node, worker/index.js в Cloudflare) один раз вызывает setDb/setEnv при запуске.
let db = null;
let saver = async () => {};

export const getDb = () => db;
export const save = () => saver();
export function setDb(data, saveFn) { db = data; saver = saveFn; }

export const env = {};
export function setEnv(vars) {
  for (const [k, v] of Object.entries(vars || {})) if (typeof v === "string") env[k] = v;
}
