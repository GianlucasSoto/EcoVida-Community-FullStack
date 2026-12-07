export const normalizeEmail = (value) => String(value || "").trim().toLowerCase();

export const isEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));

export const cleanText = (value, maxLength = 500) =>
  String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength);

export const cleanMultilineText = (value, maxLength = 10_000) =>
  String(value || "")
    .replace(/\r\n/g, "\n")
    .trim()
    .slice(0, maxLength);

export const isStrongPassword = (value) => {
  const password = String(value || "");
  return password.length >= 8 && password.length <= 128 && /[A-Za-z]/.test(password) && /\d/.test(password);
};

export const slugify = (value) =>
  cleanText(value, 160)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140);

export const positiveInteger = (value, fallback, max = 100) => {
  const normalized = String(value ?? "").trim();
  if (!/^\d+$/.test(normalized)) return fallback;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
};

