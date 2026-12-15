// Telegram: настройки хранятся в админке (токен и chat id), переменные окружения — запасной вариант.
// Поддерживает несколько получателей, диагностику, поиск chat id и автоповтор неотправленных заявок.
import { getDb, save, env } from "./state.js";

const TZ = () => env.TIMEZONE || "Asia/Tashkent";
const MAX_ATTEMPTS = 10;

export function tgConfig() {
  const s = getDb().settings.telegram;
  const token = (s.token || env.TELEGRAM_BOT_TOKEN || "").trim();
  const envIds = (env.TELEGRAM_CHAT_ID || "").split(/[\s,;]+/).filter(Boolean);
  const chatIds = s.chatIds.length ? s.chatIds : envIds;
  const apiBase = (s.apiBase || env.TELEGRAM_API_URL || "https://api.telegram.org").replace(/\/+$/, "");
  return {
    token, chatIds, apiBase,
    enabled: s.enabled !== false,
    configured: Boolean(token && chatIds.length),
    tokenSource: s.token ? "admin" : token ? "env" : "none",
    chatSource: s.chatIds.length ? "admin" : envIds.length ? "env" : "none",
  };
}

export const maskToken = (t) => (t ? t.slice(0, t.indexOf(":") + 1) + "•••" + t.slice(-4) : "");

function explain(d, status) {
  const text = d?.description || `HTTP ${status}`;
  if (status === 401 || status === 404) return "Неверный токен бота. Скопируйте токен из @BotFather целиком.";
  if (/chat not found/i.test(text)) return "Чат не найден. Проверьте chat id и нажмите Start у своего бота (для группы — добавьте бота в группу).";
  if (/can't initiate|bot was blocked|user is deactivated/i.test(text)) return "Бот не может писать в этот чат. Откройте бота в Telegram и нажмите Start.";
  if (/not enough rights|have no rights|kicked|forbidden/i.test(text)) return "У бота нет прав писать в этот чат (для группы или канала сделайте его администратором).";
  if (/Conflict.*webhook/i.test(text)) return "У бота включён webhook, поэтому нельзя прочитать список чатов. Введите chat id вручную.";
  if (/Too Many Requests/i.test(text)) return "Telegram просит подождать (слишком много запросов). Повторите через минуту.";
  return text;
}

async function call(method, payload = {}, cfg = tgConfig(), timeoutMs = 12_000) {
  if (!cfg.token) return { ok: false, error: "Не указан токен бота" };
  const url = `${cfg.apiBase}/bot${cfg.token}/${method}`;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const r = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload), signal: AbortSignal.timeout(timeoutMs),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) return { ok: false, error: explain(d, r.status), raw: d?.description || "", status: r.status };
      return { ok: true, result: d.result };
    } catch (e) {
      if (attempt === 1) {
        const code = e.cause?.code || e.name || e.message;
        return { ok: false, error: `Нет связи с Telegram (${code}). Сервер не может достучаться до ${new URL(cfg.apiBase).host} — возможно, он заблокирован у хостинга. Укажите другой «Адрес API» в настройках или смените хостинг.` };
      }
    }
  }
}

export const getMe = () => call("getMe");

export async function discoverChats() {
  if (bot.running) return { ok: true, chats: [...bot.seen.values()], viaBot: true };
  const r = await call("getUpdates", { limit: 100, timeout: 0 });
  if (!r.ok) return r;
  const chats = new Map();
  for (const u of r.result) {
    const c = u.message?.chat || u.edited_message?.chat || u.channel_post?.chat || u.my_chat_member?.chat || u.callback_query?.message?.chat;
    if (!c) continue;
    const name = c.title || [c.first_name, c.last_name].filter(Boolean).join(" ") || (c.username ? "@" + c.username : String(c.id));
    chats.set(String(c.id), { id: String(c.id), type: c.type, name, username: c.username || "" });
  }
  return { ok: true, chats: [...chats.values()] };
}

// Отправка всем получателям. Успех, если доставлено хотя бы одному.
export async function sendTelegram(text, markup) {
  const cfg = tgConfig();
  if (!cfg.token) return { ok: false, error: "Не указан токен бота", results: [] };
  if (!cfg.chatIds.length) return { ok: false, error: "Не указан chat id", results: [] };
  const results = [];
  for (const chat of cfg.chatIds) {
    const extra = markup ? { reply_markup: markup } : {};
    let r = await call("sendMessage", { chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true, ...extra }, cfg);
    if (!r.ok && /parse entities/i.test(r.raw || "")) {
      r = await call("sendMessage", { chat_id: chat, text: text.replace(/<[^>]+>/g, ""), ...extra }, cfg);
    }
    results.push({ chat, ok: r.ok, error: r.ok ? "" : r.error });
  }
  const ok = results.some((r) => r.ok);
  const errors = [...new Set(results.filter((r) => !r.ok).map((r) => r.error))];
  return { ok, results, error: ok ? "" : errors.join(" ") };
}

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));

export function formatApplication(a) {
  const when = new Date(a.createdAt).toLocaleString("ru-RU", { timeZone: TZ(), dateStyle: "medium", timeStyle: "short" });
  return `🥋 <b>Новая заявка — TEAM VICTORIS</b>\n\n<b>Имя:</b> ${esc(a.name)}\n<b>Возраст:</b> ${a.age}\n${a.group ? `<b>Группа:</b> ${esc(a.group)}\n` : ""}<b>Телефон:</b> ${esc(a.phone)}\n<b>Сообщение:</b> ${esc(a.message) || "—"}\n\n🕒 ${when}`;
}

export async function notifyApplication(a) {
  const cfg = tgConfig();
  if (!cfg.configured || !cfg.enabled) {
    a.telegramSent = false;
    a.telegramError = !cfg.enabled ? "Уведомления отключены" : "Telegram не настроен";
    await save();
    return { ok: false, error: a.telegramError };
  }
  const res = await sendTelegram(formatApplication(a), appKeyboard(a));
  a.telegramAttempts = (a.telegramAttempts || 0) + 1;
  a.telegramSent = res.ok;
  a.telegramError = res.ok ? "" : res.error;
  if (!res.ok) console.error("[telegram] не отправлено:", res.error);
  await save();
  return res;
}

export const failedApplications = () =>
  getDb().applications.filter((a) => !a.telegramSent && a.status === "new");

// Автоповтор: каждые 5 минут пробуем доставить заявки, которые не ушли (до 10 попыток).
// Возвращает число заявок, которые всё ещё ждут повторной отправки.
export async function retryFailed() {
  const cfg = tgConfig();
  if (!cfg.configured || !cfg.enabled) return 0;
  const pending = () => failedApplications().filter((x) => (x.telegramAttempts || 0) < MAX_ATTEMPTS);
  for (const a of pending().slice(0, 20)) await notifyApplication(a);
  return pending().length;
}

export function startRetryLoop() {
  const tick = () => retryFailed().catch((e) => console.error("[telegram]", e.message));
  setTimeout(tick, 15_000).unref();
  setInterval(tick, 5 * 60_000).unref();
}

/* =====================  Интерактивный бот  =====================
   Сервер сам опрашивает Telegram (long polling), поэтому домен и webhook не нужны:
   достаточно, чтобы сервер был запущен. Кнопки под заявкой меняют статус в админке,
   команды /new и /stats показывают заявки прямо в чате. */
export const bot = { running: false, username: "", lastError: "", seen: new Map(), handled: 0 };
let offset = 0, commandsFor = "";

export const appKeyboard = (a) => ({
  inline_keyboard: [[
    { text: "✅ Обработана", callback_data: "p:" + a.id },
    { text: "🗄 В архив", callback_data: "a:" + a.id },
  ]],
});

const STATUS_TXT = { new: "🆕 новая", processed: "✅ обработана", archived: "🗄 в архиве" };
const isAllowed = (cfg, chatId) => cfg.chatIds.includes(String(chatId));
const short = (a) => `• ${esc(a.name)}, ${a.age} · ${esc(a.phone)}${a.group ? " · " + esc(a.group) : ""}`;

function statsText() {
  const apps = getDb().applications, now = Date.now(), day = 864e5;
  const n = (f) => apps.filter(f).length;
  return `📊 <b>Заявки</b>\nНовые: <b>${n((a) => a.status === "new")}</b>\nОбработанные: ${n((a) => a.status === "processed")}\nВ архиве: ${n((a) => a.status === "archived")}\n\nЗа сутки: ${n((a) => now - Date.parse(a.createdAt) < day)}\nЗа неделю: ${n((a) => now - Date.parse(a.createdAt) < 7 * day)}\nВсего: ${apps.length}`;
}

async function handleMessage(msg, cfg) {
  const chat = msg.chat, text = (msg.text || "").trim();
  const name = chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(" ") || (chat.username ? "@" + chat.username : String(chat.id));
  bot.seen.set(String(chat.id), { id: String(chat.id), type: chat.type, name, username: chat.username || "" });
  if (bot.seen.size > 50) bot.seen.delete(bot.seen.keys().next().value);
  const reply = (t, extra) => call("sendMessage", { chat_id: chat.id, text: t, parse_mode: "HTML", disable_web_page_preview: true, ...extra }, cfg);
  const cmd = text.split(/[\s@]/)[0].toLowerCase();

  if (cmd === "/id" || (cmd === "/start" && !isAllowed(cfg, chat.id))) {
    return reply(`Ваш chat id: <code>${chat.id}</code>\n\n` + (isAllowed(cfg, chat.id)
      ? "Этот чат уже получает заявки."
      : "Скопируйте его в админ-панель: раздел «Telegram» → «Получатели заявок». После этого заявки начнут приходить сюда."));
  }
  if (!isAllowed(cfg, chat.id)) return reply("Этот чат не подключён к заявкам. Отправьте /id и добавьте номер чата в админ-панели.");

  if (cmd === "/start" || cmd === "/help") {
    return reply("🥋 <b>TEAM VICTORIS</b> — бот заявок.\n\n/new — новые заявки\n/stats — статистика\n/id — номер этого чата\n\nПод каждой заявкой есть кнопки «Обработана» и «В архив».");
  }
  if (cmd === "/stats") return reply(statsText());
  if (cmd === "/new") {
    const list = getDb().applications.filter((a) => a.status === "new");
    if (!list.length) return reply("Новых заявок нет 👌");
    await reply(`🆕 Новых заявок: <b>${list.length}</b>` + (list.length > 10 ? " (показаны 10 последних)" : ""));
    for (const a of list.slice(0, 10).reverse()) await call("sendMessage", { chat_id: chat.id, text: formatApplication(a), parse_mode: "HTML", reply_markup: appKeyboard(a) }, cfg);
    return;
  }
  return reply("Не понимаю. Доступно: /new, /stats, /id, /help");
}

async function handleCallback(q, cfg) {
  const chatId = q.message?.chat?.id;
  const answer = (text, alert = false) => call("answerCallbackQuery", { callback_query_id: q.id, text, show_alert: alert }, cfg);
  if (!chatId || !isAllowed(cfg, chatId)) return answer("Нет доступа", true);
  const [act, id] = String(q.data || "").split(":");
  const a = getDb().applications.find((x) => x.id === id);
  if (!a) return answer("Заявка не найдена (возможно, удалена)", true);
  const status = act === "p" ? "processed" : act === "a" ? "archived" : null;
  if (!status) return answer("Неизвестное действие");
  a.status = status;
  await save();
  const who = [q.from?.first_name, q.from?.last_name].filter(Boolean).join(" ") || q.from?.username || "";
  await answer(status === "processed" ? "Отмечено: обработана" : "Перенесено в архив");
  await call("editMessageText", {
    chat_id: chatId, message_id: q.message.message_id, parse_mode: "HTML", disable_web_page_preview: true,
    text: formatApplication(a) + `\n\n${STATUS_TXT[status]}${who ? " · " + esc(who) : ""}`,
    reply_markup: { inline_keyboard: status === "processed" ? [[{ text: "↩️ Вернуть в новые", callback_data: "n:" + a.id }]] : [] },
  }, cfg);
}

async function handleReturn(q, cfg) { /* «Вернуть в новые» */
  const chatId = q.message?.chat?.id;
  if (!chatId || !isAllowed(cfg, chatId)) return call("answerCallbackQuery", { callback_query_id: q.id, text: "Нет доступа", show_alert: true }, cfg);
  const a = getDb().applications.find((x) => x.id === String(q.data).slice(2));
  if (!a) return call("answerCallbackQuery", { callback_query_id: q.id, text: "Заявка не найдена", show_alert: true }, cfg);
  a.status = "new"; await save();
  await call("answerCallbackQuery", { callback_query_id: q.id, text: "Возвращена в новые" }, cfg);
  await call("editMessageText", { chat_id: chatId, message_id: q.message.message_id, parse_mode: "HTML", disable_web_page_preview: true, text: formatApplication(a), reply_markup: appKeyboard(a) }, cfg);
}

// Одно обновление от Telegram (из long polling в Node или из webhook в Cloudflare).
export async function handleUpdate(u, cfg = tgConfig()) {
  try {
    if (u.message) await handleMessage(u.message, cfg);
    else if (u.callback_query) await (String(u.callback_query.data).startsWith("n:") ? handleReturn : handleCallback)(u.callback_query, cfg);
    bot.handled++;
  } catch (e) { console.error("[bot] ошибка обработки:", e.message); }
}

export const BOT_COMMANDS = [
  { command: "new", description: "Новые заявки" }, { command: "stats", description: "Статистика" },
  { command: "id", description: "Номер этого чата" }, { command: "help", description: "Помощь" },
];
export { call as tgCall };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms).unref?.());

export function startBot() {
  (async function loop() {
    for (;;) {
      const cfg = tgConfig();
      if (!cfg.token || !cfg.enabled || getDb().settings.telegram.bot === false) { bot.running = false; await sleep(10_000); continue; }
      try {
        if (commandsFor !== cfg.token) {
          const me = await getMe();
          if (!me.ok) throw new Error(me.error);
          bot.username = me.result.username;
          await call("setMyCommands", { commands: BOT_COMMANDS }, cfg);
          commandsFor = cfg.token; offset = 0;
        }
        const r = await call("getUpdates", { offset, timeout: Number(env.BOT_POLL_SECONDS || 25), allowed_updates: ["message", "callback_query"] }, cfg, (Number(env.BOT_POLL_SECONDS || 25) + 15) * 1000);
        if (!r.ok) {
          if (/webhook/i.test(r.raw || "")) { await call("deleteWebhook", {}, cfg); continue; }
          throw new Error(r.error);
        }
        bot.running = true; bot.lastError = "";
        for (const u of r.result) {
          offset = u.update_id + 1;
          await handleUpdate(u, cfg);
        }
      } catch (e) {
        if (bot.lastError !== e.message) console.error("[bot] не работает:", e.message);
        bot.running = false; bot.lastError = e.message; commandsFor = "";
        await sleep(15_000);
      }
    }
  })();
}
