import { createRouter, createWebHistory } from "vue-router";
import HomeView from "./views/HomeView.vue";
import { api } from "./api.js";

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: "/", component: HomeView },
    { path: "/admin/login", component: () => import("./views/AdminLogin.vue"), meta: { title: "Вход" } },
    { path: "/admin", component: () => import("./views/AdminView.vue"), meta: { auth: true, title: "Админ-панель" } },
    { path: "/:pathMatch(.*)*", redirect: "/" },
  ],
  scrollBehavior(to) {
    if (to.hash) return { el: to.hash, behavior: "smooth" };
    return { top: 0 };
  },
});

router.beforeEach(async (to) => {
  if (to.path.startsWith("/admin")) document.title = "TEAM VICTORIS — " + (to.meta.title || "Админ-панель");
  else document.title = "TEAM VICTORIS — клуб дзюдо | Дисциплина. Сила. Уважение. Победа";
  if (to.meta.auth) {
    const ok = await api.me();
    if (!ok) return "/admin/login";
  }
});

export default router;
