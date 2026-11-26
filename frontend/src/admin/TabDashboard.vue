<script setup>
import { computed } from "vue";
import { state, fmtDate } from "./state.js";
import { seoChecks, seoScore } from "./seoCheck.js";

const emit = defineEmits(["go"]);

const apps = computed(() => state.apps);
const countNew = computed(() => apps.value.filter((a) => a.status === "new").length);
const since = (days) => apps.value.filter((a) => Date.now() - new Date(a.createdAt) < days * 864e5).length;

// Заявки по дням за последние 14 дней
const days = computed(() => {
  const out = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - i);
    const next = new Date(d); next.setDate(next.getDate() + 1);
    out.push({
      label: d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" }),
      count: apps.value.filter((a) => { const t = new Date(a.createdAt); return t >= d && t < next; }).length,
    });
  }
  return out;
});
const maxDay = computed(() => Math.max(1, ...days.value.map((d) => d.count)));

const checks = computed(() => seoChecks(state.content, state.settings));
const score = computed(() => seoScore(checks.value));
const todo = computed(() => {
  const list = [];
  const tg = state.settings.telegram;
  if (!tg.configured) list.push({ label: "Подключите Telegram, чтобы заявки приходили вам в мессенджер", tab: "telegram" });
  else if (tg.failedCount) list.push({ label: `Не доставлено в Telegram: ${tg.failedCount}`, tab: "telegram" });
  for (const c of checks.value.filter((x) => !x.ok).slice(0, 4)) list.push({ label: c.label, tab: c.tab });
  return list;
});
</script>

<template>
  <section>
    <h2>Обзор</h2>
    <div class="stats">
      <button class="stat" @click="emit('go', 'apps')"><span>Новые заявки</span><b :class="{ hot: countNew }">{{ countNew }}</b></button>
      <div class="stat"><span>За 7 дней</span><b>{{ since(7) }}</b></div>
      <div class="stat"><span>За 30 дней</span><b>{{ since(30) }}</b></div>
      <div class="stat"><span>Всего заявок</span><b>{{ apps.length }}</b></div>
      <button class="stat" @click="emit('go', 'telegram')">
        <span>Telegram</span>
        <b class="small" :class="state.settings.telegram.configured && state.settings.telegram.enabled && !state.settings.telegram.failedCount ? 'good' : 'hot'">
          {{ !state.settings.telegram.configured ? "Не настроен" : !state.settings.telegram.enabled ? "Выключен" : state.settings.telegram.failedCount ? "Есть ошибки" : "Работает" }}
        </b>
      </button>
      <button class="stat" @click="emit('go', 'seo')"><span>SEO-готовность</span><b :class="score >= 70 ? 'good' : 'hot'">{{ score }}%</b></button>
    </div>

    <div class="panel">
      <h3>Заявки за 14 дней</h3>
      <div class="chart" role="img" :aria-label="'Заявки за 14 дней: всего ' + days.reduce((s, d) => s + d.count, 0)">
        <div v-for="d in days" :key="d.label" class="bar-col" :title="d.label + ': ' + d.count">
          <span class="bar-val">{{ d.count || "" }}</span>
          <div class="bar" :style="{ height: (d.count / maxDay) * 100 + '%' }"></div>
          <span class="bar-label">{{ d.label }}</span>
        </div>
      </div>
    </div>

    <div class="grid2 gap">
      <div class="panel">
        <h3>Что стоит сделать</h3>
        <p v-if="!todo.length" class="empty">Всё настроено. Отлично!</p>
        <ul class="todo">
          <li v-for="t in todo" :key="t.label"><button @click="emit('go', t.tab)">{{ t.label }} →</button></li>
        </ul>
      </div>
      <div class="panel">
        <h3>Последние заявки</h3>
        <p v-if="!apps.length" class="empty">Заявок пока нет.</p>
        <ul class="recent">
          <li v-for="a in apps.slice(0, 5)" :key="a.id">
            <b>{{ a.name }}</b>, {{ a.age }} · <a :href="'tel:' + a.phone.replace(/[^\d+]/g, '')">{{ a.phone }}</a>
            <time>{{ fmtDate(a.createdAt) }}</time>
          </li>
        </ul>
      </div>
    </div>
  </section>
</template>
