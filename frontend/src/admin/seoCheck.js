// Проверка SEO-готовности сайта: список пунктов и итоговый балл. Используется на дашборде и во вкладке SEO.
export function seoChecks(content, settings) {
  const seo = settings.seo, meta = settings.seoMeta;
  const title = seo.title || meta.autoTitle, desc = seo.description || meta.autoDescription;
  const t = content.trainer;
  const scheduleReal = content.schedule.some((r) => r.day && r.day !== "День недели" && r.time && r.time !== "00:00 – 00:00");
  const socials = [content.contacts.instagram, content.contacts.telegram].filter((u) => u && !/^https?:\/\/(www\.)?instagram\.com\/?$/.test(u)).length;
  return [
    { ok: meta.https, label: "Адрес сайта с https", hint: "Укажите реальный адрес сайта (https://…) во вкладке SEO — он попадёт в canonical, sitemap и соцсети.", tab: "seo" },
    { ok: title.length >= 30 && title.length <= 65, label: `Заголовок (title) 30–65 символов (сейчас ${title.length})`, hint: "Слишком короткий или длинный заголовок обрезается в выдаче.", tab: "seo" },
    { ok: desc.length >= 70 && desc.length <= 160, label: `Описание 70–160 символов (сейчас ${desc.length})`, hint: "Это текст под заголовком в результатах поиска.", tab: "seo" },
    { ok: !seo.noindex, label: "Сайт открыт для индексации", hint: "Сейчас включён запрет индексации — поисковики сайт не покажут.", tab: "seo" },
    { ok: Boolean(content.location.address), label: "Указан адрес зала", hint: "Нужен для локального поиска и карты.", tab: "content" },
    { ok: Boolean(seo.city), label: "Указан город", hint: "Город добавляется в разметку и заголовок: «клуб дзюдо | Ташкент».", tab: "seo" },
    { ok: Boolean(content.contacts.phone), label: "Указан телефон", hint: "Попадает в структурированные данные.", tab: "content" },
    { ok: Boolean(content.images.hero), label: "Загружено фото главного экрана", hint: "Используется как картинка при публикации ссылки в соцсетях.", tab: "photos" },
    { ok: Boolean(content.images.coach), label: "Загружено фото тренера", hint: "Повышает доверие родителей.", tab: "photos" },
    { ok: Boolean(t.bio && t.experience), label: "Заполнены описание и опыт тренера", hint: "Реальные факты о тренере — главный сигнал доверия.", tab: "content" },
    { ok: scheduleReal, label: "Расписание заполнено реальными данными", hint: "Сейчас там временные заглушки.", tab: "content" },
    { ok: socials > 0, label: "Добавлены ссылки на соцсети", hint: "Instagram и Telegram клуба.", tab: "content" },
    { ok: content.faq.length >= 3, label: `Добавлено 3+ вопросов в FAQ (сейчас ${content.faq.length})`, hint: "Вопросы и ответы могут показываться прямо в выдаче Google.", tab: "texts" },
    { ok: Boolean(seo.gaId || seo.ymId), label: "Подключена аналитика", hint: "Google Analytics или Яндекс Метрика.", tab: "seo" },
    { ok: Boolean(seo.googleVerification || seo.yandexVerification), label: "Сайт подтверждён в Google или Яндексе", hint: "Вставьте код подтверждения из Search Console или Вебмастера.", tab: "seo" },
  ];
}

export const seoScore = (checks) => Math.round((checks.filter((c) => c.ok).length / checks.length) * 100);
