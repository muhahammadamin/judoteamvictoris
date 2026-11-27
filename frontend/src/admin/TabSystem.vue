<script setup>
import { reactive, ref } from "vue";
import { useRouter } from "vue-router";
import { api } from "../api.js";
import { state, guard, notify, loadAll } from "./state.js";

const router = useRouter();
const pw = reactive({ current: "", next: "", repeat: "" });
const changePw = () => {
  if (pw.next !== pw.repeat) return notify("Пароли не совпадают", "err");
  guard(async () => {
    await api.changePassword(pw.current, pw.next);
    Object.assign(pw, { current: "", next: "", repeat: "" });
    notify("Пароль изменён. Остальные устройства разлогинены");
  });
};

const restoring = ref(false);
async function restore(e) {
  const file = e.target.files[0]; e.target.value = "";
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) return notify("Файл слишком большой", "err");
  if (!confirm("Восстановление ЗАМЕНИТ все тексты, настройки и заявки данными из файла. Продолжить?")) return;
  restoring.value = true;
  await guard(async () => {
    let data;
    try { data = JSON.parse(await file.text()); } catch { throw new Error("Файл повреждён: это не JSON"); }
    const r = await api.restore(data);
    await loadAll();
    notify(`Восстановлено. Заявок: ${r.applications}`);
  });
  restoring.value = false;
}

const logout = async () => { await api.logout().catch(() => {}); router.push("/admin/login"); };
</script>

<template>
  <div>
    <section v-if="state.settings?.storage" class="panel">
      <h2>Хранилище данных</h2>
      <template v-if="state.settings.storage.cloud">
        <p v-if="state.settings.storage.ok" class="hint">✅ Подключено облачное хранилище Supabase: тексты, настройки, заявки и фото сохраняются навсегда и не пропадают при перезапуске сервера.</p>
        <p v-else class="hint" style="color:#ff6b6b">⚠️ Ошибка облачного хранилища: {{ state.settings.storage.error }}. Сервер повторяет попытку каждые 30 секунд; пока ошибка не исчезнет, последние изменения могут пропасть при перезапуске.</p>
      </template>
      <p v-else-if="state.settings.storage.ephemeralHost" class="hint" style="color:#ff6b6b">⚠️ Данные хранятся на временном диске Render и стираются при каждом перезапуске сервера. Подключите бесплатное хранилище Supabase (переменные SUPABASE_URL и SUPABASE_SERVICE_KEY), см. README.</p>
      <p v-else class="hint">Данные хранятся в папке <code>data</code> на сервере.</p>
    </section>

    <section class="panel">
      <h2>Резервная копия</h2>
      <p class="hint">В копию входят тексты, настройки, FAQ и все заявки. Фотографии в неё не входят: они лежат в папке <code>data/uploads</code>, сохраняйте её отдельно. Файл содержит токен Telegram-бота, храните его в тайне.</p>
      <div class="inline-btns">
        <a class="btn btn-sm btn-red" href="/api/admin/backup" download>Скачать копию</a>
        <label class="btn btn-sm btn-ghost file-btn" :class="{ disabled: restoring }">
          {{ restoring ? "Восстанавливаем…" : "Восстановить из файла" }}
          <input type="file" accept="application/json,.json" :disabled="restoring" @change="restore">
        </label>
      </div>
    </section>

    <form class="panel gap narrow-panel" @submit.prevent="changePw">
      <h2>Смена пароля</h2>
      <label class="f">Текущий пароль<input v-model="pw.current" type="password" autocomplete="current-password" required></label>
      <label class="f">Новый пароль <em>(минимум 8 символов)</em><input v-model="pw.next" type="password" autocomplete="new-password" minlength="8" required></label>
      <label class="f">Повторите новый пароль<input v-model="pw.repeat" type="password" autocomplete="new-password" minlength="8" required></label>
      <button class="btn btn-red">Изменить пароль</button>
    </form>

    <section class="panel gap">
      <h2>Сайт</h2>
      <p class="hint">Заявок в базе: {{ state.apps.length }}. Хранилище: <code>data/db.json</code>.</p>
      <div class="inline-btns">
        <RouterLink class="btn btn-sm btn-ghost" to="/" target="_blank">Открыть сайт</RouterLink>
        <button class="btn btn-sm btn-ghost" @click="logout">Выйти из админки</button>
      </div>
    </section>
  </div>
</template>
