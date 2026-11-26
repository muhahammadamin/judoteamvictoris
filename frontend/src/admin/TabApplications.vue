<script setup>
import { ref, computed } from "vue";
import { api } from "../api.js";
import { state, guard, notify, loadApps, fmtDate } from "./state.js";

defineEmits(["go"]);
const filter = ref("all");
const query = ref("");
const order = ref("new");
const selected = ref(new Set());
const busy = ref(false);

const statusLabels = { new: "Новая", processed: "Обработана", archived: "В архиве" };
const filters = [["all", "Все"], ["new", "Новые"], ["processed", "Обработанные"], ["archived", "Архив"]];

const filtered = computed(() => {
  const q = query.value.trim().toLowerCase();
  const digits = q.replace(/\D/g, "");
  let list = state.apps.filter((a) => (filter.value === "all" || a.status === filter.value) &&
    (!q || a.name.toLowerCase().includes(q) || (digits && a.phone.replace(/\D/g, "").includes(digits)) || a.message.toLowerCase().includes(q) || (a.group || "").toLowerCase().includes(q) || (a.note || "").toLowerCase().includes(q)));
  if (order.value === "old") list = [...list].reverse();
  return list;
});
const failed = computed(() => state.apps.filter((a) => !a.telegramSent && a.status === "new").length);
const allSelected = computed(() => filtered.value.length > 0 && filtered.value.every((a) => selected.value.has(a.id)));
const toggleAll = () => {
  selected.value = allSelected.value ? new Set() : new Set(filtered.value.map((a) => a.id));
};
const toggle = (id) => {
  const s = new Set(selected.value);
  s.has(id) ? s.delete(id) : s.add(id);
  selected.value = s;
};

const setStatus = (a, status) => guard(async () => { Object.assign(a, await api.patchApplication(a.id, { status })); });
const saveNote = (a) => a.note === a._n0 ? undefined : guard(async () => { Object.assign(a, await api.patchApplication(a.id, { note: a.note })); notify("Заметка сохранена"); });
const remove = (a) => {
  if (!confirm(`Удалить заявку от «${a.name}»?`)) return;
  guard(async () => {
    await api.removeApplication(a.id);
    state.apps = state.apps.filter((x) => x.id !== a.id);
    notify("Заявка удалена");
  });
};
const bulk = (action) => {
  const ids = [...selected.value];
  if (!ids.length) return;
  if (action === "delete" && !confirm(`Удалить выбранные заявки (${ids.length})? Это нельзя отменить.`)) return;
  guard(async () => { state.apps = await api.bulkApplications(ids, action); selected.value = new Set(); notify("Готово"); });
};
const resend = (a) => guard(async () => {
  const r = await api.resendTelegram(a.id);
  Object.assign(a, r.application);
  r.ok ? notify("Отправлено в Telegram") : notify("Telegram: " + r.error, "err");
});
const retryAll = async () => {
  busy.value = true;
  await guard(async () => {
    const r = await api.retryFailed();
    state.apps = r.applications;
    notify(`Отправлено в Telegram: ${r.sent} из ${r.total}`, r.sent === r.total ? "ok" : "err");
  });
  busy.value = false;
};

// Экспорт в CSV (открывается в Excel). Ячейки, начинающиеся с = + - @, экранируются от формул.
function exportCsv() {
  const cell = (v) => {
    let s = String(v ?? "");
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = [["Дата", "Имя", "Возраст", "Группа", "Телефон", "Сообщение", "Статус", "Заметка"]];
  for (const a of filtered.value) rows.push([fmtDate(a.createdAt), a.name, a.age, a.group || "", a.phone, a.message, statusLabels[a.status], a.note || ""]);
  const csv = "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: `zayavki-${new Date().toISOString().slice(0, 10)}.csv` });
  link.click();
  URL.revokeObjectURL(url);
}
</script>

<template>
  <section>
    <div class="toolbar">
      <h2>Заявки <small>({{ filtered.length }} из {{ state.apps.length }})</small></h2>
      <button class="btn btn-sm btn-ghost" @click="loadApps">Обновить</button>
      <button class="btn btn-sm btn-ghost" :disabled="!filtered.length" @click="exportCsv">Скачать CSV</button>
    </div>

    <div class="filters">
      <input v-model="query" type="search" placeholder="Поиск по имени, телефону, сообщению…" aria-label="Поиск">
      <div class="chips">
        <button v-for="f in filters" :key="f[0]" :class="{ active: filter === f[0] }" @click="filter = f[0]">{{ f[1] }}</button>
      </div>
      <select v-model="order" aria-label="Сортировка"><option value="new">Сначала новые</option><option value="old">Сначала старые</option></select>
    </div>

    <p v-if="failed" class="tg-banner">
      Не доставлено в Telegram: {{ failed }}.
      <button class="link-btn" :disabled="busy" @click="retryAll">{{ busy ? "Отправляем…" : "Отправить все снова" }}</button>
      <button class="link-btn" @click="$emit('go', 'telegram')">Настроить Telegram</button>
    </p>

    <div v-if="filtered.length" class="bulkbar">
      <label class="check"><input type="checkbox" :checked="allSelected" @change="toggleAll"> Выбрать все</label>
      <template v-if="selected.size">
        <span>Выбрано: {{ selected.size }}</span>
        <button class="btn btn-sm btn-red" @click="bulk('processed')">Обработаны</button>
        <button class="btn btn-sm btn-ghost" @click="bulk('archived')">В архив</button>
        <button class="btn btn-sm btn-ghost danger" @click="bulk('delete')">Удалить</button>
      </template>
    </div>

    <p v-if="!filtered.length" class="empty">{{ state.apps.length ? "Ничего не найдено." : "Заявок пока нет." }}</p>

    <article v-for="a in filtered" :key="a.id" class="app-card" :class="a.status">
      <div class="app-head">
        <input type="checkbox" :checked="selected.has(a.id)" :aria-label="'Выбрать ' + a.name" @change="toggle(a.id)">
        <strong>{{ a.name }}</strong>
        <span class="pill" :class="a.status">{{ statusLabels[a.status] }}</span>
        <time>{{ fmtDate(a.createdAt) }}</time>
      </div>
      <dl>
        <div><dt>Возраст</dt><dd>{{ a.age }}</dd></div>
        <div v-if="a.group"><dt>Группа</dt><dd>{{ a.group }}</dd></div>
        <div><dt>Телефон</dt><dd><a :href="'tel:' + a.phone.replace(/[^\d+]/g, '')">{{ a.phone }}</a></dd></div>
      </dl>
      <p v-if="a.message" class="app-msg">{{ a.message }}</p>
      <label class="note-field">Заметка (видна только вам)
        <textarea v-model="a.note" rows="1" maxlength="1000" placeholder="Например: перезвонить завтра после 18:00" @focus="a._n0 = a.note" @blur="saveNote(a)"></textarea>
      </label>
      <p v-if="!a.telegramSent && a.status === 'new'" class="tg-warn">
        В Telegram не отправлено<span v-if="a.telegramError">: {{ a.telegramError }}</span>
        <button class="link-btn" @click="resend(a)">Отправить снова</button>
      </p>
      <div class="app-actions">
        <button v-if="a.status !== 'processed'" class="btn btn-sm btn-red" @click="setStatus(a, 'processed')">Обработана</button>
        <button v-if="a.status !== 'new'" class="btn btn-sm btn-ghost" @click="setStatus(a, 'new')">Вернуть в новые</button>
        <button v-if="a.status !== 'archived'" class="btn btn-sm btn-ghost" @click="setStatus(a, 'archived')">В архив</button>
        <button class="btn btn-sm btn-ghost danger" @click="remove(a)">Удалить</button>
      </div>
    </article>
  </section>
</template>
