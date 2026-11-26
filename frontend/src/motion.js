// Анимации сайта: директивы v-reveal, v-count, v-tilt, v-spot, v-magnet.
// Все эффекты отключаются, если в системе включено «Уменьшить движение».

const calm = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
const finePointer = () => typeof window !== "undefined" && window.matchMedia?.("(hover: hover) and (pointer: fine)").matches;

/* Появление при прокрутке: v-reveal, v-reveal="'left'" | 'right' | 'zoom' | 'clip'.
   Задержка для «лесенки» — через style="--d: 120ms". */
const revealIO = typeof IntersectionObserver !== "undefined"
  ? new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const el = en.target;
        el.classList.add("visible");
        revealIO.unobserve(el);
        // После появления убираем служебные классы, чтобы не мешать hover-эффектам и задержкам
        const delay = parseFloat(getComputedStyle(el).getPropertyValue("--d")) || 0;
        setTimeout(() => { el.classList.remove("reveal", "visible"); delete el.dataset.reveal; }, 1200 + delay);
      }
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" })
  : null;

const reveal = {
  mounted(el, { value }) {
    el.classList.add("reveal");
    el.dataset.reveal = value || "up";
    if (revealIO && !calm()) revealIO.observe(el); else el.classList.add("visible");
  },
  unmounted(el) { revealIO?.unobserve(el); },
};

/* Счётчик: v-count — «15+» плавно растёт от 0 до 15, суффикс сохраняется. Нечисловые значения не трогаем. */
function runCount(el) {
  const raw = el.dataset.target || "";
  const m = raw.match(/^(\D*)(\d+(?:[.,]\d+)?)(.*)$/);
  if (!m || calm()) { el.textContent = raw; return; }
  const [, pre, num, post] = m;
  const end = parseFloat(num.replace(",", "."));
  const decimals = (num.split(/[.,]/)[1] || "").length;
  const t0 = performance.now(), dur = 1600;
  const step = (t) => {
    const k = Math.min(1, (t - t0) / dur);
    const eased = 1 - Math.pow(1 - k, 4);
    el.textContent = pre + (end * eased).toFixed(decimals).replace(".", num.includes(",") ? "," : ".") + post;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
const countIO = typeof IntersectionObserver !== "undefined"
  ? new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { runCount(en.target); countIO.unobserve(en.target); }
    }, { threshold: 0.6 })
  : null;
const count = {
  mounted(el, { value }) {
    el.dataset.target = value ?? "";
    el.textContent = /\d/.test(el.dataset.target) && !calm() ? el.dataset.target.replace(/\d/g, "0").replace(/0+/, "0") : el.dataset.target;
    if (countIO) countIO.observe(el); else el.textContent = el.dataset.target;
  },
  updated(el, { value, oldValue }) {
    if (value !== oldValue) { el.dataset.target = value ?? ""; el.textContent = el.dataset.target; }
  },
  unmounted(el) { countIO?.unobserve(el); },
};

/* Наклон карточки за курсором: v-tilt (только мышь). */
const tilt = {
  mounted(el, { value }) {
    if (!finePointer() || calm()) return;
    const max = Number(value) || 8;
    let raf = 0;
    el._tiltMove = (e) => {
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.transform = `perspective(900px) rotateX(${(-y * max).toFixed(2)}deg) rotateY(${(x * max).toFixed(2)}deg) translateY(-6px)`;
      });
    };
    el._tiltLeave = () => { cancelAnimationFrame(raf); el.style.transform = ""; };
    el.addEventListener("pointermove", el._tiltMove);
    el.addEventListener("pointerleave", el._tiltLeave);
  },
  unmounted(el) {
    el.removeEventListener("pointermove", el._tiltMove);
    el.removeEventListener("pointerleave", el._tiltLeave);
  },
};

/* Подсветка под курсором: v-spot задаёт --mx/--my, свечение рисует CSS (.spot::before). */
const spot = {
  mounted(el) {
    el.classList.add("spot");
    if (!finePointer()) return;
    el._spot = (e) => {
      const r = el.getBoundingClientRect();
      el.style.setProperty("--mx", `${e.clientX - r.left}px`);
      el.style.setProperty("--my", `${e.clientY - r.top}px`);
    };
    el.addEventListener("pointermove", el._spot);
  },
  unmounted(el) { el.removeEventListener("pointermove", el._spot); },
};

/* «Магнитная» кнопка: слегка тянется за курсором. */
const magnet = {
  mounted(el) {
    if (!finePointer() || calm()) return;
    el._mMove = (e) => {
      const r = el.getBoundingClientRect();
      const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
      el.style.transform = `translate(${x * 0.18}px, ${y * 0.28}px)`;
    };
    el._mLeave = () => { el.style.transform = ""; };
    el.addEventListener("pointermove", el._mMove);
    el.addEventListener("pointerleave", el._mLeave);
  },
  unmounted(el) {
    el.removeEventListener("pointermove", el._mMove);
    el.removeEventListener("pointerleave", el._mLeave);
  },
};

export const motion = {
  install(app) {
    app.directive("reveal", reveal).directive("count", count).directive("tilt", tilt).directive("spot", spot).directive("magnet", magnet);
  },
};
export { calm, finePointer };
