// Пароли (scrypt) и подписанные токены сессии (HMAC-SHA256). Без внешних зависимостей.
import crypto from "node:crypto";

export function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return { salt, hash };
}

export function verifyPassword(password, { salt, hash }) {
  const test = Buffer.from(crypto.scryptSync(password, salt, 64).toString("hex"));
  const real = Buffer.from(hash);
  return test.length === real.length && crypto.timingSafeEqual(test, real);
}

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
