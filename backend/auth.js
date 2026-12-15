// Пароли и подписанные токены сессии (HMAC-SHA256). Без внешних зависимостей.
// Новые пароли хешируются PBKDF2-SHA256: он укладывается в лимит процессорного времени бесплатного Cloudflare Worker.
// Старые хеши scrypt (из прежних версий) по-прежнему проверяются там, где scrypt доступен (Node.js).
import crypto from "node:crypto";

const PBKDF2_ITER = 20_000;

export function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.pbkdf2Sync(password, salt, PBKDF2_ITER, 32, "sha256").toString("hex");
  return { alg: "pbkdf2-sha256", iter: PBKDF2_ITER, salt, hash };
}

export function verifyPassword(password, rec) {
  if (!rec?.salt || !rec?.hash) return false;
  const test = Buffer.from(rec.alg === "pbkdf2-sha256"
    ? crypto.pbkdf2Sync(password, rec.salt, rec.iter || PBKDF2_ITER, 32, "sha256").toString("hex")
    : crypto.scryptSync(password, rec.salt, 64).toString("hex"));
  const real = Buffer.from(rec.hash);
  return test.length === real.length && crypto.timingSafeEqual(test, real);
}

// Старый формат (scrypt) — сервер может предложить перехешировать пароль при следующем входе.
export const isLegacyHash = (rec) => Boolean(rec) && rec.alg !== "pbkdf2-sha256";

const b64 = (s) => Buffer.from(s).toString("base64url");

export function signToken(secret, ttlMs) {
  const body = b64(JSON.stringify({ exp: Date.now() + ttlMs }));
  const sig = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${sig}`;
}

export function verifyToken(secret, token) {
  if (!token || typeof token !== "string") return false;
  const [body, sig] = token.split(".");
  if (!body || !sig) return false;
  const expected = crypto.createHmac("sha256", secret).update(body).digest("base64url");
  const a = Buffer.from(sig), b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try { return JSON.parse(Buffer.from(body, "base64url").toString()).exp > Date.now(); }
  catch { return false; }
}
