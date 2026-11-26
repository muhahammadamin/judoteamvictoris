<script setup>
import { reactive, ref, computed } from "vue";
import { api } from "../api.js";
import { state, guard, notify, loadApps, loadSettings } from "./state.js";

const emit = defineEmits(["go"]);
const tg = computed(() => state.settings.telegram);

const form = reactive({
  token: "",
  clearToken: false,
  chatIds: state.settings.telegram.chatIds.join("\n"),
  apiBase: state.settings.telegram.apiBase,
  enabled: state.settings.telegram.enabled,
  bot: state.settings.telegram.bot,
});
const busy = ref("");
const bot = ref(null);
const chats = ref(null);
const testResult = ref(null);
const message = ref(null); // { type: ok|err, text }

const run = async (name, fn) => {
  busy.value = name; message.value = null;
  try { await guard(fn); } finally { busy.value = ""; }
};

const save = () => run("save", async () => {
  state.settings = await api.saveTelegram({ ...form });
  form.token = ""; form.clearToken = false;
  form.chatIds = state.settings.telegram.chatIds.join("\n");
  bot.value = null;
  notify("Настройки Telegram сохранены");
});

const check = () => run("check", async () => {
  const r = await api.telegramCheck();
  if (r.ok) { bot.value = r.bot; message.value = { type: "ok", text: `Токен верный. Бот: @${r.bot.username}. Теперь откройте его в Telegram и нажмите Start.` }; }
  else message.value = { type: "err", text: r.error };
});

const discover = () => run("discover", async () => {
  const r = await api.telegramDiscover();
  if (!r.ok) { chats.value = null; message.value = { type: "err", text: r.error }; return; }
  chats.value = r.chats;
  if (!r.chats.length) message.value = { type: "err", text: "Пока никто не писал боту. Откройте бота в Telegram, нажмите Start (или напишите ему любое сообщение) и повторите." };
});

const idList = computed(() => form.chatIds.split(/[\s,;]+/).filter(Boolean));
const addChat = (id) => { if (!idList.value.includes(id)) form.chatIds = [...idList.value, id].join("\n"); };

const test = () => run("test", async () => {
  testResult.value = await api.telegramTest();
  message.value = testResult.value.ok
    ? { type: "ok", text: "Тестовое сообщение отправлено. Проверьте Telegram." }
    : { type: "err", text: testResult.value.error };
});

const retry = () => run("retry", async () => {
  const r = await api.retryFailed();
  state.apps = r.applications;
  await loadSettings();
  message.value = { type: r.sent === r.total ? "ok" : "err", text: `Отправлено в Telegram: ${r.sent} из ${r.total}` };
});
</script>

<template>
  <div>
    <section class="panel">
      <h2>Состояние</h2>
      <p class="status-line">
        <span class="dot" :class="tg.configured && tg.enabled ? 'on' : 'off'"></span>
        <template v-if="!tg.configured">Не настроен: укажите токен бота и chat id ниже.</template>
        <template v-else-if="!tg.enabled">Настроен, но уведомления выключены.</template>
        <template v-else>Работает. Получателей: {{ tg.chatIds.length }}. Токен: {{ tg.tokenMask }} ({{ tg.tokenSource === "env" ? "из переменных окружения" : "из админки" }}).</template>
      </p>
      <p v-if="tg.configured && tg.enabled && tg.bot" class="status-line">
        <span class="dot" :class="tg.botRunning ? 'on' : 'off'"></span>
        <template v-if="tg.botRunning">Бот отвечает на команды<template v-if="tg.botUsername"> (@{{ tg.botUsername }})</template>: /new, /stats, /id. Под заявками есть кнопки «Обработана» и «В архив».</template>
        <template v-else>Бот пока не отвечает на команды<template v-if="tg.botError">: {{ tg.botError }}</template><template v-else> (подключается, подождите минуту)</template>.</template>
      </p>
      <p v-if="tg.failedCount" class="tg-banner">
        Не доставлено заявок: {{ tg.failedCount }}. Сервер сам повторяет отправку каждые 5 минут.
        <button class="link-btn" :disabled="busy === 'retry'" @click="retry">Отправить сейчас</button>
        <button class="link-btn" @click="emit('go', 'apps'); loadApps()">Открыть заявки</button>
      </p>
      <div class="inline-btns">
        <button class="btn btn-sm btn-red" :disabled="!tg.configured || busy === 'test'" @click="test">{{ busy === "test" ? "Отправляем…" : "Отправить тестовое сообщение" }}</button>
        <button class="btn btn-sm btn-ghost" :disabled="!tg.tokenSet || busy === 'check'" @click="check">Проверить токен</button>
      </div>
      <p v-if="message" class="msg" :class="message.type" role="status">{{ message.text }}</p>
      <ul v-if="testResult && testResult.results.length > 1" class="result-list">
        <li v-for="r in testResult.results" :key="r.chat" :class="r.ok ? 'ok' : 'no'">{{ r.ok ? "✓" : "✕" }} {{ r.chat }}<span v-if="!r.ok"> — {{ r.error }}</span></li>
      </ul>
    </section>

    <section class="panel gap">
      <h2>Как подключить за 3 шага</h2>
      <ol class="steps">
        <li>В Telegram откройте <b>@BotFather</b>, отправьте <code>/newbot</code>, придумайте имя. Он пришлёт <b>токен</b> вида <code>123456789:AAH…</code>.</li>
        <li>Откройте своего бота и нажмите <b>Start</b> (для группы — добавьте бота в группу и напишите там что-нибудь).</li>
        <li>Вставьте токен ниже и сохраните. Затем отправьте боту команду <code>/id</code>: он ответит номером чата. Или нажмите <b>«Найти мой chat id»</b>, выберите чат из списка и снова сохраните.</li>
      </ol>
    </section>

    <form class="panel gap" @submit.prevent="save">
      <h2>Настройки</h2>
      <label class="check big"><input v-model="form.enabled" type="checkbox"> Присылать уведомления о новых заявках</label>

      <label class="check big"><input v-model="form.bot" type="checkbox"> Бот отвечает на команды и принимает нажатия кнопок под заявками</label>
      <p class="hint">Работает без домена и webhook: сервер сам опрашивает Telegram. Нужно только, чтобы сайт был запущен.</p>

      <label class="f">Токен бота
        <input v-model="form.token" type="password" autocomplete="off" spellcheck="false"
               :placeholder="tg.tokenSet ? `Сохранён: ${tg.tokenMask} (оставьте пустым, чтобы не менять)` : '123456789:AAH…'">
      </label>
      <label v-if="tg.tokenSource === 'admin'" class="check"><input v-model="form.clearToken" type="checkbox"> Удалить сохранённый токен</label>

      <label class="f">Chat id получателей <em>(по одному в строке; можно несколько: себе, в группу, коллеге)</em>
        <textarea v-model="form.chatIds" rows="3" placeholder="123456789&#10;-1001234567890"></textarea>
      </label>
      <div class="inline-btns">
        <button type="button" class="btn btn-sm btn-ghost" :disabled="!tg.tokenSet || busy === 'discover'" @click="discover">{{ busy === "discover" ? "Ищем…" : "Найти мой chat id" }}</button>
      </div>
      <p v-if="!tg.tokenSet" class="hint">Сначала сохраните токен, потом можно искать chat id.</p>
      <ul v-if="chats && chats.length" class="chat-list">
        <li v-for="c in chats" :key="c.id">
          <div><b>{{ c.name }}</b><small>{{ c.type === "private" ? "личный чат" : c.type === "channel" ? "канал" : "группа" }} · {{ c.id }}</small></div>
          <button type="button" class="btn btn-sm btn-red" :disabled="idList.includes(c.id)" @click="addChat(c.id)">{{ idList.includes(c.id) ? "Добавлен" : "Добавить" }}</button>
        </li>
      </ul>

      <details class="adv">
        <summary>Расширенные настройки</summary>
        <label class="f">Адрес Telegram API <em>(только если хостинг не может достучаться до api.telegram.org — укажите свой прокси или зеркало)</em>
          <input v-model="form.apiBase" type="url" placeholder="https://api.telegram.org"></label>
      </details>

      <div class="savebar"><button class="btn btn-red" :disabled="busy === 'save'">Сохранить настройки Telegram</button></div>
    </form>
  </div>
</template>
