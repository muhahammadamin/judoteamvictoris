<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch } from "vue";
import { useRouter } from "vue-router";
import { api } from "../api.js";
import { state, toast, loadAll } from "../admin/state.js";
import TabDashboard from "../admin/TabDashboard.vue";
import TabApplications from "../admin/TabApplications.vue";
import TabContent from "../admin/TabContent.vue";
import TabTexts from "../admin/TabTexts.vue";
import TabPhotos from "../admin/TabPhotos.vue";
import TabTeam from "../admin/TabTeam.vue";
import TabTheme from "../admin/TabTheme.vue";
import TabSeo from "../admin/TabSeo.vue";
import TabTelegram from "../admin/TabTelegram.vue";
import TabSystem from "../admin/TabSystem.vue";

const router = useRouter();
const tabs = [
  ["dash", "Обзор", TabDashboard, "M3 11l9-8 9 8M5 10v10h14V10", "Главное: новые заявки и состояние сайта"],
  ["apps", "Заявки", TabApplications, "M4 4h16v10h-5l-1 3h-4l-1-3H4zM4 14v6h16v-6", "Кто записался, статусы, заметки, CSV"],
  ["content", "Тренер и контакты", TabContent, "M12 3l3 3-3 3-3-3zM6 21v-6a6 6 0 0112 0v6", "Тренер, расписание, возраст, адрес, соцсети"],
  ["team", "Команда", TabTeam, "M9 11a3 3 0 100-6 3 3 0 000 6zM3 20v-1a6 6 0 0112 0v1M16 11a3 3 0 100-6M21 20v-1a6 6 0 00-4-5.6", "Тренеры и спортсмены клуба, пояса, фото"],
  ["texts", "Тексты и FAQ", TabTexts, "M4 20h4L19 9l-4-4L4 16zM14 6l4 4", "Заголовки, описания, вопросы и ответы"],
  ["photos", "Фото", TabPhotos, "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6", "Фото на главной и фото тренера"],
  ["theme", "Оформление", TabTheme, "M12 3a9 9 0 100 18c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 003-3c0-6-4-11-8-11zM8 10h.01M12 7h.01M16 10h.01", "Цвет сайта (красный, золотой и др.)"],
  ["seo", "SEO", TabSeo, "M11 4a7 7 0 100 14 7 7 0 000-14zM21 21l-5-5", "Как сайт выглядит в Google и Яндексе"],
  ["telegram", "Telegram", TabTelegram, "M21 3L3 11l7 3 3 7zM10 14l11-11", "Бот и получатели заявок"],
  ["system", "Система", TabSystem, "M12 9a3 3 0 100 6 3 3 0 000-6zM19 12l2-1-1-3-2 .5-1.5-1.5.5-2-3-1-1 2h-2l-1-2-3 1 .5 2L6 8.5 4 8l-1 3 2 1v0l-2 1 1 3 2-.5 1.5 1.5-.5 2 3 1 1-2h2l1 2 3-1-.5-2 1.5-1.5 2 .5 1-3z", "Пароль, резервная копия, восстановление"],
];
const menuOpen = ref(false);
const closeMenu = () => (menuOpen.value = false);
const onKey = (e) => { if (e.key === "Escape") closeMenu(); };
watch(menuOpen, (v) => { try { document.body.style.overflow = v ? "hidden" : ""; } catch {} });
onMounted(() => window.addEventListener("keydown", onKey));
onBeforeUnmount(() => { window.removeEventListener("keydown", onKey); try { document.body.style.overflow = ""; } catch {} });
const tab = ref(sessionStorageGet() || "dash");
function sessionStorageGet() { try { return sessionStorage.getItem("tv_tab"); } catch { return null; } }
const go = (id) => {
  if (!tabs.some((t) => t[0] === id)) return;
  tab.value = id;
  menuOpen.value = false;
  try { sessionStorage.setItem("tv_tab", id); } catch { /* не критично */ }
  window.scrollTo({ top: 0 });
};
const current = computed(() => tabs.find((t) => t[0] === tab.value) || tabs[0]);
const ready = computed(() => state.content && state.settings);
const countNew = computed(() => state.apps.filter((a) => a.status === "new").length);
const tgAlert = computed(() => state.settings && (!state.settings.telegram.configured || state.settings.telegram.failedCount > 0));

const logout = async () => { await api.logout().catch(() => {}); router.push("/admin/login"); };
onMounted(loadAll);
</script>

<template>
  <div class="admin">
    <header class="admin-bar">
      <button class="burger" type="button" :aria-expanded="menuOpen" aria-controls="admin-menu" aria-label="Открыть меню" @click="menuOpen = !menuOpen">
        <span></span><span></span><span></span>
        <i v-if="countNew || tgAlert" class="burger-dot" aria-hidden="true"></i>
      </button>
      <div class="admin-title">
        <svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path :d="current[3]"/></svg>
        <span>{{ current[1] }}</span>
      </div>
      <div class="admin-actions">
        <RouterLink to="/" class="btn btn-sm btn-ghost" target="_blank">Открыть сайт</RouterLink>
        <button class="btn btn-sm btn-ghost" @click="logout">Выйти</button>
      </div>
    </header>

    <div class="drawer-backdrop" :class="{ open: menuOpen }" @click="closeMenu"></div>
    <nav id="admin-menu" class="drawer" :class="{ open: menuOpen }" aria-label="Разделы админ-панели" :aria-hidden="!menuOpen" :inert="!menuOpen">
      <div class="drawer-head">
        <div class="logo"><span class="logo-mark" aria-hidden="true"></span><span class="logo-text">TEAM <b>VICTORIS</b></span><span class="admin-tag">Админ</span></div>
        <button type="button" class="drawer-close" aria-label="Закрыть меню" @click="closeMenu">✕</button>
      </div>
      <button v-for="t in tabs" :key="t[0]" type="button" class="drawer-item" :class="{ active: tab === t[0] }" :aria-current="tab === t[0] ? 'page' : null" @click="go(t[0])">
        <span class="di-ico" aria-hidden="true"><svg class="ico" viewBox="0 0 24 24"><path :d="t[3]"/></svg></span>
        <span class="di-text"><b>{{ t[1] }}</b><small>{{ t[4] }}</small></span>
        <span v-if="t[0] === 'apps' && countNew" class="badge">{{ countNew }}</span>
        <span v-if="t[0] === 'telegram' && tgAlert" class="badge warn-badge">!</span>
      </button>
    </nav>

    <main class="admin-main">
      <p v-if="!ready" class="empty">Загрузка…</p>
      <KeepAlive v-else>
        <component :is="current[2]" :key="current[0]" @go="go" />
      </KeepAlive>
    </main>

    <div v-if="toast.text" class="toast" :class="toast.type" role="status">{{ toast.text }}</div>
  </div>
</template>
