// Общее состояние админ-панели: данные, уведомления, обработка ошибок.
import { reactive } from "vue";
import router from "../router.js";
import { api } from "../api.js";
import { applyTheme } from "../theme.js";

export const state = reactive({ apps: [], content: null, settings: null });
export const toast = reactive({ text: "", type: "ok" });

let timer;
export function notify(text, type = "ok") {
  toast.text = text; toast.type = type;
  clearTimeout(timer);
  timer = setTimeout(() => (toast.text = ""), type === "err" ? 6000 : 3500);
}

// Выполняет действие; при 401 отправляет на страницу входа, остальные ошибки показывает во всплывающем окне.
export async function guard(fn) {
  try { return await fn(); }
  catch (e) {
    if (e.status === 401) { router.push("/admin/login"); return; }
    notify(e.message, "err");
  }
}

export const loadApps = () => guard(async () => { state.apps = await api.applications(); });
export const loadContent = () => guard(async () => {
  state.content = await api.content();
  if (state.content.theme) applyTheme(state.content.theme);
});
export const loadSettings = () => guard(async () => { state.settings = await api.settings(); });
export const loadAll = () => Promise.all([loadApps(), loadContent(), loadSettings()]);

export const saveContent = () => guard(async () => {
  state.content = await api.saveContent(state.content);
  await loadSettings(); // автоматические title/description зависят от контента
  notify("Сохранено, изменения уже на сайте");
});

export const fmtDate = (iso) => new Date(iso).toLocaleString("ru-RU", { dateStyle: "medium", timeStyle: "short" });
