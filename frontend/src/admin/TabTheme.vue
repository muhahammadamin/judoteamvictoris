<script setup>
import { reactive, ref, computed } from "vue";
import { api } from "../api.js";
import { state, guard, notify } from "./state.js";
import { ACCENT_PRESETS, BACKGROUNDS, DEFAULT_THEME, themeVars, themeProblem, lighten, isHex, onAccent, applyTheme } from "../theme.js";

// computed: после сохранения state.content заменяется ответом сервера
const saved = computed(() => state.content.theme || DEFAULT_THEME);
const form = reactive({ accent: saved.value.accent, accentLight: saved.value.accentLight || "", background: saved.value.background });
const hexText = ref(saved.value.accent);
const busy = ref(false);

const accentOk = computed(() => isHex(form.accent));
const vars = computed(() => themeVars(form));
const light = computed(() => (isHex(form.accentLight) ? form.accentLight : lighten(form.accent)));
const autoLight = computed(() => !isHex(form.accentLight));
const problem = computed(() => (accentOk.value ? themeProblem(form) : "Введите цвет в формате #RRGGBB, например #d4af37"));
const activePreset = computed(() => ACCENT_PRESETS.find((p) => p.accent === form.accent.toLowerCase())?.id || "");
const dirty = computed(() => form.accent.toLowerCase() !== saved.value.accent || (form.accentLight || "") !== (saved.value.accentLight || "") || form.background !== saved.value.background);

function pickPreset(p) { form.accent = p.accent; form.accentLight = p.light; hexText.value = p.accent; }
function onPicker(e) { form.accent = e.target.value; form.accentLight = ""; hexText.value = e.target.value; }
function onHex(e) {
  let v = e.target.value.trim();
  if (v && !v.startsWith("#")) v = "#" + v;
  hexText.value = v;
  if (isHex(v)) { form.accent = v.toLowerCase(); form.accentLight = ""; }
  else form.accent = v; // невалидный ввод показывает предупреждение
}
function setAuto(e) { form.accentLight = e.target.checked ? "" : lighten(form.accent); }
function reset() { pickPreset(ACCENT_PRESETS[0]); form.background = DEFAULT_THEME.background; }

const save = () => {
  if (problem.value) return notify(problem.value, "err");
  busy.value = true;
  guard(async () => {
    state.content.theme = await api.saveTheme({ ...form });
    applyTheme(state.content.theme);
    notify("Цвета сохранены и уже на сайте");
  }).finally(() => (busy.value = false));
};
</script>

<template>
  <form class="panel" @submit.prevent="save">
    <h2>Цвета сайта</h2>
    <p class="hint">Основной цвет меняет линии, кнопки, подчёркивания, номера, рамки и все акценты на сайте и в админке. Фон задаёт общий тон страниц.</p>

    <div class="f">Основной цвет</div>
    <div class="swatches" role="radiogroup" aria-label="Готовые цвета">
      <button v-for="p in ACCENT_PRESETS" :key="p.id" type="button" class="swatch" :class="{ active: activePreset === p.id }"
              role="radio" :aria-checked="activePreset === p.id" :title="p.name" @click="pickPreset(p)">
        <span class="swatch-dot" :style="{ background: p.accent }"></span>{{ p.name }}
      </button>
    </div>

    <div class="custom-color">
      <label class="f">Свой цвет
        <span class="color-row">
          <input type="color" :value="accentOk ? form.accent : '#d6001c'" aria-label="Выбрать цвет" @input="onPicker">
          <input :value="hexText" maxlength="7" spellcheck="false" placeholder="#d4af37" aria-label="Цвет в формате HEX" @input="onHex">
        </span>
      </label>
      <label class="f">Светлый оттенок <em>(для надписей над заголовками и при наведении)</em>
        <span class="color-row">
          <input type="color" :value="isHex(light) ? light : '#ff2a44'" :disabled="autoLight" aria-label="Светлый оттенок" @input="form.accentLight = $event.target.value">
          <span class="check"><input type="checkbox" :checked="autoLight" @change="setAuto"> подобрать автоматически</span>
        </span>
      </label>
    </div>

    <p v-if="problem" class="msg err" role="alert">{{ problem }}</p>

    <div class="f">Тон фона</div>
    <div class="swatches" role="radiogroup" aria-label="Тон фона">
      <button v-for="(b, id) in BACKGROUNDS" :key="id" type="button" class="swatch" :class="{ active: form.background === id }"
              role="radio" :aria-checked="form.background === id" @click="form.background = id">
        <span class="swatch-dot bg" :style="{ background: b.bg2, borderColor: b.line }"></span>{{ b.name }}
      </button>
    </div>

    <h2>Предпросмотр</h2>
    <div class="tp" :style="vars" aria-label="Предпросмотр оформления">
      <div class="tp-head"><span class="logo-mark"></span><span class="logo-text">TEAM <b>VICTORIS</b></span><span class="tp-nav">О клубе · Тренер · Расписание</span></div>
      <p class="eyebrow">Клуб дзюдо</p>
      <div class="tp-title">TEAM <span>VICTORIS</span></div>
      <p class="tp-sub">Дисциплина. Сила. Уважение. Победа.</p>
      <div class="tp-actions"><span class="btn btn-red">Записаться на тренировку</span><span class="btn btn-ghost">Узнать больше</span></div>
      <div class="tp-grid">
        <div class="tp-card"><span class="tp-num">01</span><b>Техника дзюдо</b><small>Карточка с акцентной линией сверху</small></div>
        <div class="tp-card"><span class="tp-time">18:00 – 19:30</span><b>Понедельник</b><small>Строка расписания</small></div>
        <div class="tp-field"><label>Имя</label><div class="tp-input">Поле ввода в фокусе</div></div>
      </div>
    </div>

    <ul class="palette">
      <li><span class="chip-dot" :style="{ background: vars['--red'] }"></span>Основной <code>{{ vars["--red"] }}</code></li>
      <li><span class="chip-dot" :style="{ background: vars['--red-2'] }"></span>Светлый <code>{{ vars["--red-2"] }}</code></li>
      <li><span class="chip-dot" :style="{ background: vars['--on-accent'] }"></span>Текст на кнопках <code>{{ vars["--on-accent"] }}</code> (подбирается сам)</li>
      <li><span class="chip-dot" :style="{ background: vars['--black'] }"></span>Фон <code>{{ vars["--black"] }}</code></li>
    </ul>

    <div class="savebar">
      <button class="btn btn-red" :disabled="busy || !!problem || !dirty">{{ dirty ? "Сохранить цвета" : "Нет изменений" }}</button>
      <button type="button" class="btn btn-ghost" @click="reset">Вернуть стандартные</button>
    </div>
  </form>
</template>
