// Узбекский номер: +998 XX XXX XX XX (9 цифр после кода страны).
// ВАЖНО: файл идентичен backend/phone.js (браузер подсказывает, сервер проверяет окончательно).

const ASC = "01234567890123456789";
const DESC = "98765432109876543210";

// Оставляет только цифры национальной части (максимум 9).
// «+998…» / «998…» из автозаполнения или вставки отрезается; обычный ввод не трогаем,
// потому что номер оператора 99 + абонентский номер на 8 тоже начинается с «998».
export function nationalDigits(raw, { fromPaste = false } = {}) {
  const text = String(raw ?? "");
  let d = text.replace(/\D/g, "");
  if ((text.trim().startsWith("+") || fromPaste || d.length >= 12) && d.startsWith("998") && d.length > 9) d = d.slice(3);
  else if (fromPaste && d.length === 10 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 9);
}

// «901234567» → «90 123 45 67»
export function formatNational(d) {
  const p = [d.slice(0, 2), d.slice(2, 5), d.slice(5, 7), d.slice(7, 9)].filter(Boolean);
  return p.join(" ");
}

// Возвращает текст ошибки или "" если номер правдоподобен.
export function checkNational(d) {
  if (!/^\d{9}$/.test(d)) return "Введите 9 цифр после +998 (формат +998 XX XXX XX XX)";
  if (!/^[2-9]/.test(d)) return "Неверный код оператора: после +998 номер не может начинаться с 0 или 1";
  const sub = d.slice(2);
  if (/^(\d)\1{6}$/.test(sub) || /^(\d)\1{8}$/.test(d)) return "Проверьте номер: он состоит из одинаковых цифр";
  if (ASC.includes(sub) || DESC.includes(sub)) return "Проверьте номер: он похож на случайный набор цифр";
  return "";
}

// Полная проверка строки с сервера/формы: принимает только номера с кодом +998.
export function normalizeUzPhone(input) {
  const text = String(input ?? "").trim();
  const digits = text.replace(/\D/g, "");
  if (!(digits.length === 12 && digits.startsWith("998"))) {
    return { error: "Номер должен начинаться с +998 и содержать 9 цифр после кода (формат +998 XX XXX XX XX)" };
  }
  const national = digits.slice(3);
  const error = checkNational(national);
  if (error) return { error };
  return { value: "+998 " + formatNational(national), digits };
}
