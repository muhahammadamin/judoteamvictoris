<script setup>
import { ref, reactive, computed, onMounted, onBeforeUnmount, watch, nextTick } from "vue";
import { api } from "../api.js";
import { applyTheme } from "../theme.js";
import { nationalDigits, formatNational, checkNational } from "../phone.js";
import { calm, finePointer } from "../motion.js";

const content = reactive({
  trainer: { name: "George Yugay", role: "Главный тренер TEAM VICTORIS", quote: "", bio: "", experience: "", achievements: [], principles: [], stats: [] },
  team: [],
  texts: { heroEyebrow: "Клуб дзюдо", heroSubtitle: "Дисциплина. Сила. Уважение. Победа.", aboutTitle: "", aboutLead: "", aboutText: "", values: [], benefitsTitle: "", benefits: [], scheduleTitle: "", scheduleNote: "", locationTitle: "", signupTitle: "", signupLead: "", faqTitle: "", teamTitle: "Наша команда", teamLead: "" },
  faq: [],
  schedule: [],
  signup: { ageMin: 4, ageMax: 18 },
  announcement: { enabled: false, text: "", link: "" },
  hero: { spinner: false, kimono: true },
  location: { address: "" },
  contacts: { instagram: "", telegram: "", phone: "" },
  images: { hero: "", heroBg: "", coach: "" },
});

const scrolled = ref(false);
const navOpen = ref(false);
const year = new Date().getFullYear();

const progress = ref(0);
const active = ref("");
let ticking = false;
const onScroll = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    scrolled.value = window.scrollY > 40;
    const max = document.documentElement.scrollHeight - window.innerHeight;
    progress.value = max > 0 ? Math.min(1, window.scrollY / max) : 0;
    document.documentElement.style.setProperty("--scroll", String(window.scrollY));
  });
};

/* Курсор-свечение и параллакс героя (только мышь, без «Уменьшить движение») */
const glow = ref(null);
const hero = ref(null);
const onPointer = (e) => {
  if (glow.value) glow.value.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
  if (hero.value && window.scrollY < window.innerHeight) {
    hero.value.style.setProperty("--px", ((e.clientX / window.innerWidth) - 0.5).toFixed(3));
    hero.value.style.setProperty("--py", ((e.clientY / window.innerHeight) - 0.5).toFixed(3));
  }
};
const motionOn = ref(false);

/* Активный пункт меню */
let sectionIO;
const watchSections = () => {
  sectionIO?.disconnect();
  if (typeof IntersectionObserver === "undefined") return;
  sectionIO = new IntersectionObserver((entries) => {
    for (const en of entries) if (en.isIntersecting) active.value = en.target.id;
  }, { rootMargin: "-45% 0px -50% 0px" });
  document.querySelectorAll("main section[id]").forEach((s) => sectionIO.observe(s));
};
const onKey = (e) => { if (e.key === "Escape") navOpen.value = false; };
watch(navOpen, (v) => { document.body.style.overflow = v ? "hidden" : ""; });

onMounted(async () => {
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("keydown", onKey);
  motionOn.value = finePointer() && !calm();
  if (motionOn.value) window.addEventListener("pointermove", onPointer, { passive: true });
  onScroll();
  requestAnimationFrame(() => document.documentElement.classList.add("is-loaded"));
  try {
    Object.assign(content, await api.content());
    if (content.theme) applyTheme(content.theme); // сервер уже вставил цвета в страницу; это нужно для режима разработки
  } catch { /* показываем заглушки */ }
  await nextTick();
  watchSections();
});
onBeforeUnmount(() => {
  window.removeEventListener("scroll", onScroll);
  window.removeEventListener("pointermove", onPointer);
  document.removeEventListener("keydown", onKey);
  sectionIO?.disconnect();
  document.documentElement.classList.remove("is-loaded");
  document.body.style.overflow = "";
});

const showKimono = computed(() => content.hero?.kimono !== false);
const showSpinner = computed(() => Boolean(content.hero?.spinner));
const heroStyle = computed(() => (content.images.hero ? { "--hero-image": `url("${content.images.hero}")` } : {}));
const mapSrc = computed(() =>
  content.location.address
    ? "https://www.google.com/maps?q=" + encodeURIComponent(content.location.address) + "&output=embed"
    : "");
const telegramLabel = computed(() => content.contacts.telegram.replace(/^https?:\/\//, ""));
const phoneHref = computed(() => "tel:" + content.contacts.phone.replace(/[^\d+]/g, ""));
const heroAges = computed(() => (content.signup.ageMin && content.signup.ageMax ? `${content.signup.ageMin}–${content.signup.ageMax} лет` : ""));
const pad = (i) => String(i + 1).padStart(2, "0");
const letters = (word) => [...word];
const marquee = computed(() => {
  const list = content.texts.values.map((v) => v.title);
  return list.length ? list : ["Дисциплина", "Сила", "Уважение", "Победа"];
});
const bioParts = computed(() => (content.trainer.bio || "").split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean));

/* Команда */
const BELT_NAMES = { white: "Белый пояс", yellow: "Жёлтый пояс", orange: "Оранжевый пояс", green: "Зелёный пояс", blue: "Синий пояс", brown: "Коричневый пояс", black: "Чёрный пояс" };
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const isDraft = (m) => m.name === "Имя Фамилия";
const SECTION_NAMES = { coach: "Тренер", team: "Команда", schedule: "Расписание", about: "О клубе", benefits: "Тренировки", location: "Где мы", faq: "Вопросы", contacts: "Контакты" };
/* Порядок разделов на странице (скрытые разделы выпадают) */
const sectionOrder = computed(() => ["coach", ...(content.team.length ? ["team"] : []), "schedule", "about", "benefits", "location", ...(content.faq.length ? ["faq"] : []), "signup", "contacts"]);
const navLinks = computed(() => sectionOrder.value.filter((id) => id !== "signup").map((id) => [id, SECTION_NAMES[id]]));
/* Номера разделов идут подряд, даже если какой-то раздел скрыт */
const secNo = (id) => String(sectionOrder.value.indexOf(id) + 1).padStart(2, "0");
/* Фон разделов чередуется (у «Записи» свой фон) */
const isTone = (id) => sectionOrder.value.filter((x) => x !== "signup").indexOf(id) % 2 === 1;
watch(() => [content.team.length, content.faq.length], () => nextTick(watchSections));

/* ---------- Форма ---------- */
const form = reactive({ name: "", age: "", message: "", website: "" });

/* ---------- Группа и допустимый возраст ---------- */
const isPlaceholder = (r) => r.day === "День недели" && r.time === "00:00 – 00:00";
const groups = computed(() => content.schedule.filter((r) => r.id));
const groupId = ref("");
const selectedGroup = computed(() => groups.value.find((g) => g.id === groupId.value) || null);
const range = computed(() => ({
  min: selectedGroup.value?.ageMin ?? content.signup.ageMin,
  max: selectedGroup.value?.ageMax ?? content.signup.ageMax,
}));
const rowLabel = (r) => [r.day, r.time, r.group].filter(Boolean).join(" · ");
const ageText = (r) => (r.ageMin && r.ageMax ? `${r.ageMin}–${r.ageMax} лет` : r.ageMin ? `от ${r.ageMin} лет` : r.ageMax ? `до ${r.ageMax} лет` : "");
const optionLabel = (g) => rowLabel(g) + (ageText(g) ? ` (${ageText(g)})` : "");
const ageHint = computed(() =>
  selectedGroup.value
    ? `Для этой группы — от ${range.value.min} до ${range.value.max} лет`
    : `Принимаем с ${range.value.min} до ${range.value.max} лет`);
const ageProblem = () => {
  const n = Number(form.age);
  if (!/^[1-9]\d{0,2}$/.test(form.age)) return "Укажите возраст цифрами, например 9";
  return n < range.value.min || n > range.value.max ? ageHint.value : "";
};
const ageError = ref("");
// Возраст: только цифры, без нуля в начале (не «01»), не больше трёх знаков
function onAgeInput(e) {
  const v = e.target.value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 3);
  e.target.value = v; form.age = v;
  if (ageError.value) ageError.value = ageProblem();
}
watch(groupId, () => { if (form.age) ageError.value = ageProblem(); }); // при смене группы заново проверяем введённый возраст
watch(groups, (list) => { if (groupId.value && !list.some((g) => g.id === groupId.value)) groupId.value = ""; });

const groupFlash = ref(false);
// Клик по строке расписания: выбираем группу, прокручиваем к форме и ставим курсор в первое пустое поле
function pickGroup(row) {
  if (groups.value.some((g) => g.id === row.id)) groupId.value = row.id;
  groupFlash.value = true; setTimeout(() => (groupFlash.value = false), 1600);
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  document.getElementById("signup")?.scrollIntoView({ behavior: calm ? "auto" : "smooth" });
  setTimeout(() => document.getElementById(form.name.trim() ? "age" : "name")?.focus({ preventScroll: true }), calm ? 0 : 700);
}

// Телефон: префикс +998 фиксирован, вводятся 9 цифр (маска XX XXX XX XX)
const national = ref("");
const phoneView = computed(() => formatNational(national.value));
const phoneError = ref("");
function setNational(value, opts, el) {
  national.value = nationalDigits(value, opts);
  if (el) el.value = formatNational(national.value);
  if (phoneError.value) phoneError.value = checkNational(national.value); // убираем ошибку по мере исправления
}
const onPhoneInput = (e) => setNational(e.target.value, {}, e.target);
const onPhonePaste = (e) => { e.preventDefault(); setNational(e.clipboardData.getData("text"), { fromPaste: true }, e.target); };
const onPhoneBlur = () => { if (national.value) phoneError.value = checkNational(national.value); };
const invalid = reactive({ name: false, age: false, phone: false });
const status = reactive({ text: "", type: "" });
const sending = ref(false);

function validate() {
  invalid.name = form.name.trim().length < 2;
  ageError.value = ageProblem();
  invalid.age = Boolean(ageError.value);
  phoneError.value = checkNational(national.value);
  invalid.phone = Boolean(phoneError.value);
  return !(invalid.name || invalid.age || invalid.phone);
}

// Цель в аналитике (если подключена в админке): заявка отправлена
function trackLead() {
  try {
    if (window.ym && window.__ymId) window.ym(window.__ymId, "reachGoal", "signup");
    if (window.gtag) window.gtag("event", "generate_lead");
  } catch { /* аналитика не должна ломать форму */ }
}

async function submit() {
  status.text = ""; status.type = "";
  if (!validate()) { status.text = "Пожалуйста, проверьте выделенные поля."; status.type = "err"; return; }
  sending.value = true;
  try {
    await api.sendApplication({ ...form, groupId: groupId.value, phone: "+998 " + formatNational(national.value) });
    Object.assign(form, { name: "", age: "", message: "", website: "" });
    national.value = ""; phoneError.value = ""; ageError.value = ""; groupId.value = "";
    status.text = "Спасибо! Заявка отправлена — мы свяжемся с вами."; status.type = "ok";
    trackLead();
  } catch (e) {
    status.text = e.status === 429 || e.status === 400
      ? e.message
      : "Не удалось отправить заявку. Попробуйте позже или свяжитесь с нами напрямую.";
    status.type = "err";
  } finally { sending.value = false; }
}
</script>

<template>
  <div class="site">
  <a class="skip-link" href="#main">Перейти к содержимому</a>
  <div class="progress" :style="{ transform: `scaleX(${progress})` }" aria-hidden="true"></div>
  <div v-if="motionOn" ref="glow" class="cursor-glow" aria-hidden="true"></div>

  <div v-if="content.announcement && content.announcement.enabled && content.announcement.text" class="announce">
    <div class="container">
      <a v-if="content.announcement.link" :href="content.announcement.link" target="_blank" rel="noopener noreferrer">{{ content.announcement.text }} →</a>
      <span v-else>{{ content.announcement.text }}</span>
    </div>
  </div>

  <header class="site-header" :class="{ scrolled }">
    <div class="container header-inner">
      <a href="#top" class="logo" aria-label="TEAM VICTORIS — на главную">
        <span class="logo-mark" aria-hidden="true"><i></i></span>
        <span class="logo-text">Team <b>Victoris</b></span>
      </a>
      <button class="nav-toggle" :aria-expanded="navOpen" aria-controls="nav"
              :aria-label="navOpen ? 'Закрыть меню' : 'Открыть меню'" @click="navOpen = !navOpen">
        <span></span><span></span>
      </button>
      <nav class="nav" :class="{ open: navOpen }" id="nav" aria-label="Основная навигация" @click="navOpen = false">
        <a v-for="(l, i) in navLinks" :key="l[0]" :href="'#' + l[0]" :class="{ current: active === l[0] }" :style="{ '--i': i }">{{ l[1] }}</a>
        <a href="#signup" class="btn btn-sm btn-red" :style="{ '--i': navLinks.length }">Записаться</a>
      </nav>
    </div>
  </header>

  <main id="main">
    <!-- HERO -->
    <section ref="hero" class="hero" id="top" :class="{ 'has-photo': content.images.hero, 'has-bg': content.images.heroBg }">
      <div class="hero-bg" aria-hidden="true">
        <span v-if="content.images.heroBg" class="hero-bg-photo" :style="{ backgroundImage: `url(${content.images.heroBg})` }"></span>
        <span class="blob b1"></span><span class="blob b2"></span><span class="blob b3"></span>
        <svg v-if="showKimono" class="hero-judo" viewBox="0 0 200 200">
            <path class="gi-body" d="M72 36 L40 46 L12 98 L36 112 L56 80 L56 170 L144 170 L144 80 L164 112 L188 98 L160 46 L128 36 L100 72 Z"/>
            <path class="gi-line" d="M72 36 L118 124 M128 36 L100 72 M100 72 L100 116 M56 80 L58 112 M144 80 L142 112"/>
            <path class="gi-belt" d="M56 116 L144 116 L144 130 L56 130 Z"/>
            <path class="gi-belt" d="M91 112 L109 112 L109 134 L91 134 Z"/>
            <path class="gi-belt-end" d="M95 134 L80 170 M105 134 L122 170"/>
        </svg>
        <span class="hero-grid-lines"></span>
      </div>
      <div class="container hero-inner">
        <div class="hero-text">
          <p v-if="content.texts.heroEyebrow" class="kicker hero-in" style="--d: 100ms"><span class="dot"></span>{{ content.texts.heroEyebrow }}</p>
          <h1 class="hero-title">
            <span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap">Дзюдо — клуб TEAM VICTORIS</span>
            <span class="word" aria-hidden="true"><span v-for="(ch, i) in letters('Team')" :key="'a' + i" class="ch" :style="{ '--i': i }">{{ ch }}</span></span>
            <span class="word accent" aria-hidden="true"><span v-for="(ch, i) in letters('Victoris')" :key="'b' + i" class="ch" :style="{ '--i': i + 4 }">{{ ch }}</span></span>
          </h1>
          <p class="hero-sub hero-in" style="--d: 900ms">{{ content.texts.heroSubtitle }}</p>
          <div class="hero-actions hero-in" style="--d: 1050ms">
            <a v-magnet href="#signup" class="btn btn-red btn-lg">Записаться на тренировку <span class="arr">→</span></a>
            <a href="#schedule" class="btn btn-line btn-lg">Расписание</a>
          </div>
        </div>
        <div v-if="content.images.hero || showKimono || showSpinner" class="hero-visual hero-in" style="--d: 500ms">
          <figure v-if="content.images.hero" class="hero-photo">
            <img :src="content.images.hero" alt="Тренировка в клубе дзюдо TEAM VICTORIS" fetchpriority="high">
          </figure>
          <div v-else class="hero-emblem" aria-hidden="true">
            <template v-if="showSpinner"><span class="ring r1"></span><span class="ring r2"></span><span class="ring r3"></span></template>
            <svg v-if="showKimono" class="emblem-core" viewBox="0 0 200 200">
              <path class="gi-body" d="M72 36 L40 46 L12 98 L36 112 L56 80 L56 170 L144 170 L144 80 L164 112 L188 98 L160 46 L128 36 L100 72 Z"/>
            <path class="gi-line" d="M72 36 L118 124 M128 36 L100 72 M100 72 L100 116 M56 80 L58 112 M144 80 L142 112"/>
            <path class="gi-belt" d="M56 116 L144 116 L144 130 L56 130 Z"/>
            <path class="gi-belt" d="M91 112 L109 112 L109 134 L91 134 Z"/>
            <path class="gi-belt-end" d="M95 134 L80 170 M105 134 L122 170"/>
            </svg>
          </div>
          <svg v-if="showSpinner" class="hero-badge" viewBox="0 0 200 200" aria-hidden="true">
            <defs><path id="circ" d="M100,100 m-78,0 a78,78 0 1,1 156,0 a78,78 0 1,1 -156,0" /></defs>
            <text><textPath href="#circ" textLength="486" lengthAdjust="spacing">TEAM VICTORIS • JUDO CLUB • DOJO •</textPath></text>
          </svg>
        </div>
      </div>
      <div class="container">
        <dl class="facts">
          <div class="hero-in" style="--d: 1200ms"><dt>Тренер</dt><dd>{{ content.trainer.name }}</dd></div>
          <div v-if="heroAges" class="hero-in" style="--d: 1300ms"><dt>Возраст</dt><dd>{{ heroAges }}</dd></div>
          <div v-if="content.location.address" class="hero-in" style="--d: 1400ms"><dt>Адрес</dt><dd>{{ content.location.address }}</dd></div>
          <div v-if="content.contacts.phone" class="hero-in" style="--d: 1500ms"><dt>Телефон</dt><dd><a :href="phoneHref">{{ content.contacts.phone }}</a></dd></div>
        </dl>
      </div>
      <a href="#coach" class="scroll-hint" aria-label="Прокрутить вниз"><span></span></a>
    </section>

    <!-- Бегущая строка -->
    <div class="marquee" aria-hidden="true">
      <div class="marquee-track">
        <template v-for="n in 2" :key="n">
          <span v-for="(w, i) in marquee" :key="n + '-' + i" class="mq-item">{{ w }}<i>✦</i></span>
        </template>
      </div>
      <div class="marquee-track reverse">
        <template v-for="n in 2" :key="n">
          <span v-for="(w, i) in marquee" :key="n + '-' + i" class="mq-item outline">{{ w }}<i>◆</i></span>
        </template>
      </div>
    </div>

    <!-- COACH -->
    <section class="section" :class="{ tone: isTone('coach') }" id="coach">
      <div class="container">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("coach") }}</i> Тренер</p>
        </header>
        <div class="coach-grid">
          <div class="coach-visual" v-reveal="'left'">
            <figure class="coach-photo">
              <div class="coach-frame">
                <img v-if="content.images.coach" :src="content.images.coach" :alt="'Тренер ' + content.trainer.name" loading="lazy">
                <div v-else class="coach-photo-placeholder"><span class="ph-initials">{{ initials(content.trainer.name) }}</span><span>Фото тренера</span></div>
              </div>
              <figcaption class="coach-tag"><b>{{ content.trainer.name }}</b><span v-if="content.trainer.role">{{ content.trainer.role }}</span></figcaption>
            </figure>
            <span class="coach-kanji" aria-hidden="true">師</span>
          </div>

          <div class="coach-info">
            <h2 class="section-title coach-name" v-reveal="'clip'">{{ content.trainer.name }}</h2>
            <p v-if="content.trainer.role" class="role-chip" v-reveal style="--d: 120ms">{{ content.trainer.role }}</p>

            <blockquote v-if="content.trainer.quote" class="coach-quote" v-reveal style="--d: 180ms">
              <p>{{ content.trainer.quote }}</p>
            </blockquote>

            <div class="coach-bio" v-reveal style="--d: 220ms">
              <template v-if="bioParts.length"><p v-for="(p, i) in bioParts" :key="i">{{ p }}</p></template>
              <p v-else class="editable">[Добавьте описание тренера в админ-панели]</p>
            </div>

            <dl v-if="content.trainer.stats && content.trainer.stats.length" class="coach-stats">
              <div v-for="(s, i) in content.trainer.stats" :key="i" v-reveal="'zoom'" :style="{ '--d': i * 120 + 'ms' }">
                <dt>{{ s.label }}</dt><dd v-count="s.value">{{ s.value }}</dd>
              </div>
            </dl>
          </div>
        </div>

        <ol v-if="content.trainer.principles && content.trainer.principles.length" class="coach-steps">
          <li v-for="(p, i) in content.trainer.principles" :key="i" v-reveal v-spot class="card step" :style="{ '--d': i * 140 + 'ms' }">
            <span class="step-no">{{ pad(i) }}</span>
            <h3>{{ p.title }}</h3>
            <p>{{ p.text }}</p>
          </li>
        </ol>

        <div class="coach-more">
          <div class="card coach-block" v-reveal="'left'" v-spot>
            <h3><span class="c-ico" aria-hidden="true">◎</span> Опыт</h3>
            <p class="editable" :class="{ filled: content.trainer.experience }">{{ content.trainer.experience || "[Добавьте информацию об опыте]" }}</p>
          </div>
          <div class="card coach-block" v-reveal="'right'" v-spot>
            <h3><span class="c-ico" aria-hidden="true">★</span> Достижения</h3>
            <ul class="achievements">
              <li v-for="(a, i) in content.trainer.achievements" :key="a" :style="{ '--d': i * 80 + 'ms' }">{{ a }}</li>
              <li v-if="!content.trainer.achievements.length" class="placeholder">[Добавьте достижения тренера]</li>
            </ul>
          </div>
        </div>
      </div>
    </section>

    <!-- TEAM -->
    <section v-if="content.team.length" class="section" :class="{ tone: isTone('team') }" id="team">
      <div class="container">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("team") }}</i> Команда</p>
          <h2 class="section-title" v-reveal="'clip'">{{ content.texts.teamTitle }}</h2>
          <p v-if="content.texts.teamLead" class="lead" v-reveal>{{ content.texts.teamLead }}</p>
        </header>
        <ul class="team">
          <li v-for="(m, i) in content.team" :key="m.id" v-reveal="'zoom'" :style="{ '--d': (i % 4) * 110 + 'ms' }">
            <article v-tilt class="member" :class="{ draft: isDraft(m) }">
              <div class="member-photo">
                <img v-if="m.photo" :src="m.photo" :alt="m.name" loading="lazy">
                <span v-else class="member-initials" :style="{ '--h': (i * 47) % 360 }">{{ initials(m.name) }}</span>
                <span v-if="m.belt" class="belt" :class="'belt-' + m.belt" :title="BELT_NAMES[m.belt]"><span class="sr">{{ BELT_NAMES[m.belt] }}</span></span>
              </div>
              <div class="member-body">
                <h3>{{ m.name }}</h3>
                <p v-if="m.role" class="member-role">{{ m.role }}</p>
                <p v-if="m.text" class="member-text">{{ m.text }}</p>
              </div>
            </article>
          </li>
        </ul>
      </div>
    </section>

    <!-- SCHEDULE -->
    <section class="section" :class="{ tone: isTone('schedule') }" id="schedule">
      <div class="container">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("schedule") }}</i> Расписание</p>
          <h2 class="section-title" v-reveal="'clip'">{{ content.texts.scheduleTitle }}</h2>
        </header>
        <div class="schedule" role="list">
          <div v-for="(r, i) in content.schedule" :key="r.id || i" role="listitem" v-reveal="'left'" :style="{ '--d': i * 90 + 'ms' }">
            <a class="schedule-row" :class="{ active: r.id && r.id === groupId }" href="#signup" :aria-label="'Записаться: ' + rowLabel(r)" @click.prevent="pickGroup(r)">
              <span class="schedule-day">{{ r.day }}</span>
              <span class="schedule-time">{{ r.time }}</span>
              <span class="schedule-group">{{ r.group }}<small v-if="ageText(r)" class="schedule-age">{{ ageText(r) }}</small></span>
              <span class="schedule-cta" aria-hidden="true">Записаться <span class="arr">→</span></span>
            </a>
          </div>
        </div>
        <p class="note" v-reveal>Нажмите на группу, чтобы записаться именно в неё.<template v-if="content.texts.scheduleNote"> {{ content.texts.scheduleNote }}</template></p>
      </div>
    </section>

    <div class="belt-line" aria-hidden="true"></div>

    <!-- ABOUT -->
    <section class="section" :class="{ tone: isTone('about') }" id="about">
      <div class="container">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("about") }}</i> О клубе</p>
          <h2 class="section-title" v-reveal="'clip'">{{ content.texts.aboutTitle }}</h2>
        </header>
        <div class="about-grid">
          <p v-if="content.texts.aboutLead" class="lead" v-reveal="'left'">{{ content.texts.aboutLead }}</p>
          <p v-if="content.texts.aboutText" class="about-text" v-reveal="'right'">{{ content.texts.aboutText }}</p>
        </div>
        <ul v-if="content.texts.values.length" class="cards cards-3">
          <li v-for="(v, i) in content.texts.values" :key="i" v-reveal v-spot class="card value-card" :style="{ '--d': (i % 3) * 110 + 'ms' }">
            <span class="card-no">{{ pad(i) }}</span>
            <h3>{{ v.title }}</h3>
            <p>{{ v.text }}</p>
          </li>
        </ul>
      </div>
    </section>

    <!-- BENEFITS -->
    <section class="section" :class="{ tone: isTone('benefits') }" id="benefits">
      <div class="container">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("benefits") }}</i> Тренировки</p>
          <h2 class="section-title" v-reveal="'clip'">{{ content.texts.benefitsTitle }}</h2>
        </header>
        <ol class="cards cards-3">
          <li v-for="(b, i) in content.texts.benefits" :key="i" v-reveal v-spot class="card benefit-card" :style="{ '--d': (i % 3) * 110 + 'ms' }">
            <span class="big-no" aria-hidden="true">{{ pad(i) }}</span>
            <h3>{{ b.title }}</h3>
            <p>{{ b.text }}</p>
          </li>
        </ol>
      </div>
    </section>

    <!-- LOCATION -->
    <section class="section" :class="{ tone: isTone('location') }" id="location">
      <div class="container">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("location") }}</i> Где мы</p>
          <h2 class="section-title" v-reveal="'clip'">{{ content.texts.locationTitle }}</h2>
          <p class="lead" v-reveal><span class="pin" aria-hidden="true"></span>{{ content.location.address || "Адрес будет указан здесь" }}</p>
        </header>
        <div class="map" v-reveal="'zoom'">
          <iframe v-if="mapSrc" :src="mapSrc" title="Карта: место проведения тренировок" loading="lazy"
                  referrerpolicy="no-referrer-when-downgrade" allowfullscreen></iframe>
          <div v-else class="map-placeholder"><span class="radar" aria-hidden="true"></span>Адрес не указан. Добавьте его в админ-панели — карта появится автоматически.</div>
        </div>
      </div>
    </section>

    <!-- FAQ -->
    <section v-if="content.faq.length" class="section" :class="{ tone: isTone('faq') }" id="faq">
      <div class="container narrow">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("faq") }}</i> Вопросы</p>
          <h2 class="section-title" v-reveal="'clip'">{{ content.texts.faqTitle }}</h2>
        </header>
        <div class="faq">
          <details v-for="(f, i) in content.faq" :key="i" class="faq-item" v-reveal :style="{ '--d': i * 70 + 'ms' }">
            <summary>{{ f.q }}</summary>
            <p>{{ f.a }}</p>
          </details>
        </div>
      </div>
    </section>

    <!-- SIGNUP -->
    <section class="section signup-section" id="signup">
      <div class="signup-bg" aria-hidden="true"><span class="blob b1"></span><span class="blob b2"></span></div>
      <div class="container signup-grid">
        <div class="signup-text">
          <p class="sec-kicker" v-reveal><i>{{ secNo("signup") }}</i> Запись</p>
          <h2 class="section-title" v-reveal="'clip'">{{ content.texts.signupTitle }}</h2>
          <p v-if="content.texts.signupLead" class="lead" v-reveal>{{ content.texts.signupLead }}</p>
          <ul class="signup-steps" v-reveal style="--d: 150ms">
            <li><b>1</b> Оставьте заявку</li>
            <li><b>2</b> Мы перезвоним и подберём группу</li>
            <li><b>3</b> Приходите на первую тренировку</li>
          </ul>
        </div>
        <form class="form" novalidate @submit.prevent="submit" v-reveal="'right'">
          <div v-if="groups.length" class="field" :class="{ flash: groupFlash }">
            <label for="group">Группа</label>
            <select id="group" v-model="groupId">
              <option value="">Подобрать группу вместе с тренером</option>
              <option v-for="g in groups" :key="g.id" :value="g.id">{{ optionLabel(g) }}</option>
            </select>
            <p v-if="selectedGroup" class="chosen-group" role="status">
              Вы записываетесь: <strong>{{ rowLabel(selectedGroup) }}</strong>
              <button type="button" class="link-btn" @click="groupId = ''">сбросить</button>
            </p>
          </div>
          <div class="field" :class="{ invalid: invalid.name }">
            <label for="name">Имя</label>
            <input id="name" v-model="form.name" type="text" autocomplete="name" required maxlength="80" placeholder="Как к вам обращаться" :aria-invalid="invalid.name">
          </div>
          <div class="field" :class="{ invalid: invalid.age }">
            <label for="age">Возраст</label>
            <input id="age" :value="form.age" type="text" inputmode="numeric" autocomplete="off" required maxlength="3"
                   :placeholder="`от ${range.min} до ${range.max}`" aria-describedby="ageHelp" :aria-invalid="invalid.age" @input="onAgeInput">
            <p id="ageHelp" class="field-msg" :class="{ error: ageError }" role="alert">{{ ageError || ageHint }}</p>
          </div>
          <div class="field" :class="{ invalid: invalid.phone }">
            <label for="phone">Номер телефона</label>
            <div class="phone-input">
              <span class="phone-prefix" aria-hidden="true">+998</span>
              <input id="phone" :value="phoneView" type="tel" inputmode="numeric" autocomplete="tel-national" required maxlength="12"
                     placeholder="__ ___ __ __" aria-describedby="phoneHelp" :aria-invalid="invalid.phone"
                     @input="onPhoneInput" @paste="onPhonePaste" @blur="onPhoneBlur">
            </div>
            <p id="phoneHelp" class="field-msg" :class="{ error: phoneError }" role="alert">{{ phoneError || "Узбекский номер: +998 XX XXX XX XX" }}</p>
          </div>
          <div class="field">
            <label for="message">Сообщение</label>
            <textarea id="message" v-model="form.message" rows="3" maxlength="800" placeholder="Опыт, пожелания, вопросы (необязательно)"></textarea>
          </div>
          <input v-model="form.website" type="text" class="hp" tabindex="-1" autocomplete="off" aria-hidden="true">
          <button type="submit" class="btn btn-red btn-block btn-lg" :class="{ loading: sending }" :disabled="sending">{{ sending ? "Отправляем…" : "Записаться" }}</button>
          <p class="form-status" :class="status.type" role="status" aria-live="polite">
            <svg v-if="status.type === 'ok'" class="ok-check" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12.5l5 5L20 6.5" /></svg>{{ status.text }}
          </p>
        </form>
      </div>
    </section>

    <!-- CONTACTS -->
    <section class="section" :class="{ tone: isTone('contacts') }" id="contacts">
      <div class="container">
        <header class="sec-head">
          <p class="sec-kicker" v-reveal><i>{{ secNo("contacts") }}</i> Контакты</p>
          <h2 class="section-title" v-reveal="'clip'">Свяжитесь с нами</h2>
        </header>
        <dl class="contacts">
          <div v-reveal v-spot class="card" style="--d: 0ms"><dt>Instagram</dt>
            <dd><a v-if="content.contacts.instagram" :href="content.contacts.instagram" target="_blank" rel="noopener noreferrer">Instagram клуба <span class="arr">↗</span></a>
            <span v-else class="is-empty">Будет добавлен</span></dd></div>
          <div v-reveal v-spot class="card" style="--d: 100ms"><dt>Telegram</dt>
            <dd><a v-if="content.contacts.telegram" :href="content.contacts.telegram" target="_blank" rel="noopener noreferrer">{{ telegramLabel }} <span class="arr">↗</span></a>
            <span v-else class="is-empty">Будет добавлен</span></dd></div>
          <div v-reveal v-spot class="card" style="--d: 200ms"><dt>Телефон</dt>
            <dd><a v-if="content.contacts.phone" :href="phoneHref">{{ content.contacts.phone }}</a>
            <span v-else class="is-empty">Будет добавлен</span></dd></div>
          <div v-reveal v-spot class="card" style="--d: 300ms"><dt>Адрес</dt>
            <dd><span :class="{ 'is-empty': !content.location.address }">{{ content.location.address || "Адрес будет указан" }}</span></dd></div>
        </dl>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="footer-giant" aria-hidden="true"><span>VICTORIS</span><span>VICTORIS</span></div>
    <div class="container footer-inner">
      <span class="logo-text">Team <b>Victoris</b></span>
      <span>© {{ year }} TEAM VICTORIS · JUDO CLUB</span>
      <a href="#top" class="to-top">Наверх ↑</a>
    </div>
  </footer>
  </div>
</template>
