import { createApp } from "vue";
import App from "./App.vue";
import router from "./router.js";
import { motion } from "./motion.js";
import "./styles/site.css";
import "./styles/admin.css";

// Анимации: v-reveal, v-count, v-tilt, v-spot, v-magnet (см. motion.js)
createApp(App).use(motion).use(router).mount("#app");
