// Сброс пароля администратора: npm run reset-password            (сгенерирует новый пароль)
//                              npm run reset-password -- мойпароль (задаст указанный)
// Сервер должен быть остановлен: иначе он перезапишет изменение своей копией базы из памяти.
import "./env.js";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import crypto from "node:crypto";
import { hashPassword } from "./auth.js";

if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY) {
  console.error("Подключено хранилище Supabase: база лежит в облаке, этот скрипт её не меняет.
Задайте переменную RESET_ADMIN_PASSWORD=новыйпароль (на Render: Environment) и перезапустите сервер, затем удалите переменную.");
  process.exit(1);
}

const dataDir = process.env.DATA_DIR || path.resolve("data");
const file = path.join(dataDir, "db.json");
const port = Number(process.env.PORT) || 3000;

const password = process.argv[2] || crypto.randomBytes(9).toString("base64url");
if (password.length < 8) { console.error("Пароль должен быть не короче 8 символов."); process.exit(1); }

// Если сервер запущен, он ответит на порту: в этом случае не трогаем базу.
const running = await new Promise((resolve) => {
  const s = net.connect({ port, host: "127.0.0.1" });
  s.setTimeout(800);
  s.on("connect", () => { s.destroy(); resolve(true); });
  s.on("error", () => resolve(false));
  s.on("timeout", () => { s.destroy(); resolve(false); });
});
if (running) {
  console.error(`Сервер сейчас запущен (порт ${port}). Остановите его (Ctrl+C) и повторите команду.`);
  process.exit(1);
}

if (!fs.existsSync(file)) {
  console.error(`База не найдена: ${file}\nПроверьте, что вы в папке проекта (рядом с package.json). Если базы ещё нет, пароль создастся при первом запуске сервера.`);
  process.exit(1);
}

const db = JSON.parse(fs.readFileSync(file, "utf8"));
db.admin = hashPassword(password);
db.secret = crypto.randomBytes(32).toString("hex"); // завершает все прежние сессии
fs.writeFileSync(file + ".tmp", JSON.stringify(db, null, 2));
fs.renameSync(file + ".tmp", file);

console.log("\n=== Пароль администратора сброшен ===");
console.log("Новый пароль:", password);
console.log("Запустите сервер (npm start) и войдите в /admin. Затем смените пароль во вкладке «Система».");
console.log("=====================================\n");
