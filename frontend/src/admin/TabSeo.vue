<script setup>
import { reactive, computed } from "vue";
import { api } from "../api.js";
import { state, guard, notify } from "./state.js";
import { seoChecks, seoScore } from "./seoCheck.js";

const emit = defineEmits(["go"]);
const form = reactive({ ...state.settings.seo });
const meta = computed(() => state.settings.seoMeta);

const title = computed(() => form.title || meta.value.autoTitle);
const desc = computed(() => form.description || meta.value.autoDescription);
const base = computed(() => form.siteUrl || meta.value.effectiveSiteUrl);
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);
const lenClass = (len, min, max) => (len >= min && len <= max ? "good" : "warn");

const checks = computed(() => seoChecks(state.content, state.settings));
const score = computed(() => seoScore(checks.value));

const save = () => guard(async () => {
  state.settings = await api.saveSeo(form);
  Object.assign(form, state.settings.seo);
  notify("SEO-настройки сохранены и уже на сайте");
});
</script>

<template>
  <div>
    <section class="panel">
      <div class="score-row">
        <div class="score" :class="score >= 70 ? 'good' : score >= 40 ? 'mid' : 'hot'"><b>{{ score }}%</b><span>SEO-готовность</span></div>
        <div class="score-bar"><div :style="{ width: score + '%' }"></div></div>
      </div>
      <ul class="checks">
        <li v-for="c in checks" :key="c.label" :class="c.ok ? 'ok' : 'no'">
          <span class="mark" aria-hidden="true">{{ c.ok ? "✓" : "!" }}</span>
          <div>
            <span>{{ c.label }}</span>
            <small v-if="!c.ok">{{ c.hint }} <button class="link-btn" @click="c.tab === 'seo' ? null : emit('go', c.tab)">{{ c.tab === "seo" ? "Ниже на этой странице" : "Перейти →" }}</button></small>
          </div>
        </li>
      </ul>
    </section>

    <form class="panel gap" @submit.prevent="save">
      <h2>Как сайт выглядит в Google</h2>
      <div class="snippet" aria-label="Предпросмотр результата поиска">
        <span class="snip-url">{{ base.replace(/^https?:\/\//, "") }}</span>
        <span class="snip-title">{{ clip(title, 60) }}</span>
        <span class="snip-desc">{{ clip(desc, 160) }}</span>
      </div>
      <div class="og-card" aria-label="Предпросмотр ссылки в соцсетях">
        <div class="og-img"><img v-if="state.content.images.hero" :src="state.content.images.hero" alt=""><span v-else>Нет картинки</span></div>
        <div class="og-text"><small>{{ base.replace(/^https?:\/\//, "") }}</small><b>{{ clip(title, 70) }}</b><span>{{ clip(desc, 100) }}</span></div>
      </div>

      <h2>Основное</h2>
      <label class="f">Заголовок страницы (title)
        <input v-model="form.title" maxlength="120" :placeholder="meta.autoTitle">
        <em :class="lenClass(title.length, 30, 65)">{{ title.length }} / 30–65 символов{{ form.title ? "" : " · сформирован автоматически" }}</em></label>
      <label class="f">Описание (description)
        <textarea v-model="form.description" rows="3" maxlength="320" :placeholder="meta.autoDescription"></textarea>
        <em :class="lenClass(desc.length, 70, 160)">{{ desc.length }} / 70–160 символов{{ form.description ? "" : " · сформировано автоматически" }}</em></label>
      <label class="f">Ключевые слова <em>(через запятую, необязательно; Google их не учитывает, Яндекс — слабо)</em>
        <input v-model="form.keywords" maxlength="300" placeholder="дзюдо, секция дзюдо, дзюдо для детей"></label>
      <label class="f">Адрес сайта
        <input v-model="form.siteUrl" type="url" maxlength="200" placeholder="https://ваш-домен.uz">
        <em v-if="!form.siteUrl && meta.fromEnv">Сейчас берётся из переменной SITE_URL: {{ meta.effectiveSiteUrl }}</em>
        <em v-else-if="!form.siteUrl" class="warn">Не указан — используется адрес из запроса ({{ meta.effectiveSiteUrl }}). Укажите свой домен с https.</em></label>
      <div class="grid2">
        <label class="f">Город<input v-model="form.city" maxlength="80" placeholder="Ташкент"></label>
        <label class="f">Страна<input v-model="form.country" maxlength="80" placeholder="UZ"></label>
      </div>
      <label class="check big"><input v-model="form.noindex" type="checkbox"> Закрыть сайт от поисковиков (noindex). Включайте только пока сайт не готов.</label>

      <h2>Подтверждение прав на сайт</h2>
      <p class="hint">Нужно, чтобы видеть статистику показов и отправить карту сайта. Вставьте только код из мета-тега (значение <code>content</code>).</p>
      <div class="grid2">
        <label class="f">Google Search Console<input v-model="form.googleVerification" maxlength="120" placeholder="код подтверждения"></label>
        <label class="f">Яндекс.Вебмастер<input v-model="form.yandexVerification" maxlength="120" placeholder="код подтверждения"></label>
      </div>

      <h2>Аналитика</h2>
      <div class="grid2">
        <label class="f">Google Analytics (ID)<input v-model="form.gaId" maxlength="20" placeholder="G-XXXXXXXXXX"></label>
        <label class="f">Яндекс Метрика (номер счётчика)<input v-model="form.ymId" maxlength="15" inputmode="numeric" placeholder="12345678"></label>
      </div>
      <p class="hint">Отправка заявки автоматически фиксируется как цель: <code>signup</code> в Метрике и <code>generate_lead</code> в Google Analytics.</p>

      <h2>Служебные файлы</h2>
      <p class="hint">
        <a href="/sitemap.xml" target="_blank" rel="noopener">sitemap.xml</a> и
        <a href="/robots.txt" target="_blank" rel="noopener">robots.txt</a> создаются автоматически.
        После публикации добавьте <code>{{ base }}/sitemap.xml</code> в Google Search Console и Яндекс.Вебмастер.
      </p>

      <div class="savebar"><button class="btn btn-red">Сохранить SEO-настройки</button></div>
    </form>
  </div>
</template>
