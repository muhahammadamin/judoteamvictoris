// SEO: мета-теги, Open Graph, JSON-LD (SportsClub + FAQPage), аналитика, robots.txt и sitemap.xml
// формируются на сервере из данных админки — поисковики и соцсети видят всё без JavaScript.

import { BACKGROUNDS } from "./theme.js";
import { env } from "./state.js";

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clip = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

// origin — адрес, по которому пришёл запрос (например, https://teamvictoris.uz), если адрес сайта не задан явно.
export function siteUrl(origin, seo) {
  const fixed = (seo?.siteUrl || env.SITE_URL || "").trim().replace(/\/+$/, "");
  return fixed || origin;
}

const absolute = (base, u) => (!u ? "" : /^https?:\/\//i.test(u) ? u : base + u);

// Автоматические title/description (используются, если в админке не заданы свои).
export function computeMeta(content, seo) {
  const t = content.trainer;
  const place = seo.city || (content.location.address ? content.location.address.split(",")[0].trim() : "");
  const a = content.signup || {};
  const ages = a.ageMin && a.ageMax ? ` ${a.ageMin}–${a.ageMax} лет` : "";
  // Ключевое слово «Дзюдо» — первым: Google сильнее учитывает начало заголовка.
  const autoTitle = `Дзюдо${place ? " " + place : ""} — клуб TEAM VICTORIS | Секция дзюдо для детей${ages}`;
  const autoDescription = clip(
    `Дзюдо${place ? " в городе " + place : ""}: секция дзюдо TEAM VICTORIS для детей и подростков${ages}. Тренер ${t.name}. Техника, дисциплина, подготовка к соревнованиям.` +
      (content.location.address ? ` Адрес: ${content.location.address}.` : "") + " Запишитесь на первую тренировку.", 300);
  return {
    autoTitle, autoDescription,
    title: seo.title || autoTitle,
    description: seo.description || autoDescription,
  };
}

const defaultKeywords = (city) =>
  ["дзюдо", "секция дзюдо", "дзюдо для детей", "клуб дзюдо", "тренировки по дзюдо", "judo", "TEAM VICTORIS",
    ...(city ? [`дзюдо ${city}`, `секция дзюдо ${city}`, `дзюдо для детей ${city}`] : [])].join(", ");

export function buildHead(content, seo, base) {
  const t = content.trainer, c = content.contacts, address = content.location.address;
  const { title, description } = computeMeta(content, seo);
  const image = absolute(base, content.images.hero);
  const url = base + "/";

  const club = {
    "@type": "SportsClub",
    "@id": url + "#club",
    name: "TEAM VICTORIS",
    sport: "Judo",
    description,
    url,
    ...(image && { image }),
    ...(c.phone && { telephone: c.phone }),
    ...((address || seo.city || seo.country) && {
      address: {
        "@type": "PostalAddress",
        ...(address && { streetAddress: address }),
        ...(seo.city && { addressLocality: seo.city }),
        ...(seo.country && { addressCountry: seo.country }),
      },
    }),
    ...((content.signup?.ageMin || content.signup?.ageMax) && {
      audience: { "@type": "PeopleAudience", ...(content.signup.ageMin && { suggestedMinAge: content.signup.ageMin }), ...(content.signup.ageMax && { suggestedMaxAge: content.signup.ageMax }) },
    }),
    ...((seo.city || seo.country) && { areaServed: seo.city || seo.country }),
    knowsAbout: ["Дзюдо", "Judo", "Секция дзюдо", "Дзюдо для детей", "Борьба", "Детский спорт"],
    alternateName: ["Клуб дзюдо TEAM VICTORIS", "Team Victoris Judo"],
    ...(t.name && { employee: { "@type": "Person", name: t.name, jobTitle: t.role || "Тренер" } }),
    sameAs: [c.instagram, c.telegram].filter((u) => u && !/^https?:\/\/(www\.)?instagram\.com\/?$/.test(u)),
  };
  const ld = [
    { "@context": "https://schema.org", ...club },
    { "@context": "https://schema.org", "@type": "WebSite", "@id": url + "#site", url, name: "TEAM VICTORIS", inLanguage: "ru", publisher: { "@id": url + "#club" } },
  ];
  if (content.faq.length) {
    ld.push({
      "@context": "https://schema.org", "@type": "FAQPage",
      mainEntity: content.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    });
  }

  const robots = seo.noindex ? "noindex,nofollow" : "index,follow,max-image-preview:large";
  const tags = [
    `<title>${esc(title)}</title>`,
    `<meta name="description" content="${esc(description)}">`,
    `<meta name="keywords" content="${esc(seo.keywords || defaultKeywords(seo.city))}">`,
    `<meta name="robots" content="${robots}">`,
    `<link rel="canonical" href="${esc(url)}">`,
    `<link rel="alternate" hreflang="ru" href="${esc(url)}">`,
    `<link rel="alternate" hreflang="x-default" href="${esc(url)}">`,
    `<meta name="theme-color" content="${esc(BACKGROUNDS[content.theme?.background]?.bg || "#0a0a0a")}">`,
    seo.googleVerification && `<meta name="google-site-verification" content="${esc(seo.googleVerification)}">`,
    seo.yandexVerification && `<meta name="yandex-verification" content="${esc(seo.yandexVerification)}">`,
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="TEAM VICTORIS">`,
    `<meta property="og:locale" content="ru_RU">`,
    `<meta property="og:title" content="${esc(title)}">`,
    `<meta property="og:description" content="${esc(description)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    image && `<meta property="og:image" content="${esc(image)}">`,
    `<meta name="twitter:card" content="${image ? "summary_large_image" : "summary"}">`,
    `<meta name="twitter:title" content="${esc(title)}">`,
    `<meta name="twitter:description" content="${esc(description)}">`,
    image && `<meta name="twitter:image" content="${esc(image)}">`,
    content.images.hero && `<link rel="preload" as="image" href="${esc(content.images.hero)}" fetchpriority="high">`,
    ...ld.map((o) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, "\\u003c")}</script>`),
    // Аналитика (идентификаторы проверены регулярными выражениями при сохранении)
    seo.gaId && `<script async src="https://www.googletagmanager.com/gtag/js?id=${seo.gaId}"></script>\n  <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${seo.gaId}');</script>`,
    seo.ymId && `<script>window.__ymId=${Number(seo.ymId)};(function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window,document,"script","https://mc.yandex.ru/metrika/tag.js","ym");ym(${Number(seo.ymId)},"init",{clickmap:true,trackLinks:true,accurateTrackBounce:true});</script>`,
  ];
  return tags.filter(Boolean).join("\n  ");
}

// Текстовая версия страницы для браузеров без JavaScript и простых роботов.
export function buildNoscript(content) {
  const t = content.trainer, c = content.contacts, x = content.texts;
  const li = (items) => items.map((i) => `<li>${i}</li>`).join("");
  const rows = li(content.schedule.map((r) => `${esc(r.day)} — ${esc(r.time)} (${esc(r.group)}${r.ageMin || r.ageMax ? `, ${r.ageMin ?? ""}–${r.ageMax ?? ""} лет` : ""})`));
  return `<noscript><main style="font-family:sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#eee">
<h1>Дзюдо — клуб TEAM VICTORIS</h1>
<p>${esc(x.heroSubtitle)}</p>
<h2>${esc(x.aboutTitle.replace(/\n/g, " "))}</h2><p>${esc(x.aboutLead)}</p><p>${esc(x.aboutText)}</p>
${x.values.length ? `<ul>${li(x.values.map((v) => `<b>${esc(v.title)}</b>: ${esc(v.text)}`))}</ul>` : ""}
<h2>Тренер</h2><p>${esc(t.name)}${t.role ? " — " + esc(t.role) : ""}</p>${t.bio ? `<p>${esc(t.bio)}</p>` : ""}
${content.team?.length ? `<h2>${esc(x.teamTitle)}</h2><ul>${li(content.team.map((m) => `<b>${esc(m.name)}</b>${m.role ? " — " + esc(m.role) : ""}`))}</ul>` : ""}
${x.benefits.length ? `<h2>${esc(x.benefitsTitle)}</h2><ul>${li(x.benefits.map((v) => `<b>${esc(v.title)}</b>: ${esc(v.text)}`))}</ul>` : ""}
${rows ? `<h2>${esc(x.scheduleTitle)}</h2><ul>${rows}</ul>` : ""}
${content.location.address ? `<h2>Адрес</h2><p>${esc(content.location.address)}</p>` : ""}
${content.faq.length ? `<h2>${esc(x.faqTitle)}</h2>${content.faq.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("")}` : ""}
<h2>Контакты</h2><ul>${c.phone ? `<li>Телефон: ${esc(c.phone)}</li>` : ""}${c.instagram ? `<li><a href="${esc(c.instagram)}">Instagram</a></li>` : ""}${c.telegram ? `<li><a href="${esc(c.telegram)}">Telegram</a></li>` : ""}</ul>
<p>Для записи на тренировку включите JavaScript в браузере или свяжитесь с нами по контактам выше.</p></main></noscript>`;
}

export function renderHtml(template, { head, noscript = "" }) {
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/i, "")
    .replace(/<meta name="description"[^>]*>/i, "");
  // Если сборщик убрал комментарии-маркеры, вставляем в нужные места напрямую.
  html = html.includes("<!--SEO_HEAD-->") ? html.replace("<!--SEO_HEAD-->", () => head) : html.replace("</head>", () => head + "\n</head>");
  html = html.includes("<!--SEO_NOSCRIPT-->")
    ? html.replace("<!--SEO_NOSCRIPT-->", () => noscript)
    : html.replace(/<div id="app"><\/div>/, (m) => m + noscript);
  return html;
}

export const robotsTxt = (base, noindex) =>
  noindex
    ? `User-agent: *\nDisallow: /\n`
    : `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${base}/sitemap.xml\n`;

export const sitemapXml = (base, lastmod) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url>\n    <loc>${esc(base)}/</loc>\n${lastmod ? `    <lastmod>${lastmod.slice(0, 10)}</lastmod>\n` : ""}    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>\n</urlset>\n`;
