// Тонкая обёртка над fetch. Сессия хранится в HttpOnly-cookie, поэтому токены в JS не нужны.
async function request(method, url, body, raw = false) {
  const opts = { method, credentials: "same-origin", headers: {} };
  if (body !== undefined) {
    if (raw) { opts.body = body; }
    else { opts.body = JSON.stringify(body); opts.headers["Content-Type"] = "application/json"; }
  }
  const res = await fetch(url, opts);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Ошибка запроса");
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  content: () => request("GET", "/api/content"),
  sendApplication: (data) => request("POST", "/api/applications", data),

  login: (password) => request("POST", "/api/auth/login", { password }),
  logout: () => request("POST", "/api/auth/logout"),
  me: () => request("GET", "/api/auth/me").then(() => true, () => false),

  applications: () => request("GET", "/api/admin/applications"),
  patchApplication: (id, body) => request("PATCH", `/api/admin/applications/${id}`, body),
  removeApplication: (id) => request("DELETE", `/api/admin/applications/${id}`),
  bulkApplications: (ids, action) => request("POST", "/api/admin/applications/bulk", { ids, action }),
  resendTelegram: (id) => request("POST", `/api/admin/applications/${id}/telegram`),
  retryFailed: () => request("POST", "/api/admin/applications/retry-failed"),

  saveContent: (content) => request("PUT", "/api/admin/content", content),
  upload: (kind, file) => request("POST", `/api/admin/upload?kind=${kind}`, file, true),
  removeImage: (kind) => request("DELETE", `/api/admin/upload?kind=${kind}`),
  uploadTeam: (id, file) => request("POST", `/api/admin/upload?kind=team&id=${encodeURIComponent(id)}`, file, true),
  removeTeamPhoto: (id) => request("DELETE", `/api/admin/upload?kind=team&id=${encodeURIComponent(id)}`),

  settings: () => request("GET", "/api/admin/settings"),
  saveTheme: (theme) => request("PUT", "/api/admin/theme", theme),
  saveSeo: (seo) => request("PUT", "/api/admin/settings/seo", seo),
  saveTelegram: (tg) => request("PUT", "/api/admin/settings/telegram", tg),
  telegramCheck: () => request("POST", "/api/admin/telegram/check"),
  telegramDiscover: () => request("POST", "/api/admin/telegram/discover"),
  telegramTest: () => request("POST", "/api/admin/telegram/test"),

  restore: (data) => request("POST", "/api/admin/restore", data),
  changePassword: (current, next) => request("POST", "/api/admin/password", { current, next }),
};
