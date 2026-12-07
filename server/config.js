import "dotenv/config";

const numberFromEnv = (name, fallback) => {
  const value = Number.parseInt(process.env[name] || "", 10);
  return Number.isFinite(value) ? value : fallback;
};

const nodeEnv = process.env.NODE_ENV || "development";
const production = nodeEnv === "production";
const jwtSecret = process.env.JWT_SECRET || "ecovida-development-secret-change-before-production";
const databasePassword = process.env.DB_PASSWORD || "ecovida_dev_password";
const adminPassword = process.env.ADMIN_PASSWORD || "EcoVidaAdmin2026!";

if (production && jwtSecret.includes("development-secret")) {
  throw new Error("JWT_SECRET debe configurarse con un valor seguro en producción.");
}
if (production && (databasePassword === "ecovida_dev_password" || adminPassword === "EcoVidaAdmin2026!")) {
  throw new Error("DB_PASSWORD y ADMIN_PASSWORD deben cambiarse antes de usar producción.");
}

export const config = Object.freeze({
  nodeEnv,
  production,
  port: numberFromEnv("PORT", 4174),
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "8h",
  cookieName: "ecovida_session",
  database: {
    host: process.env.DB_HOST || "127.0.0.1",
    port: numberFromEnv("DB_PORT", 3307),
    user: process.env.DB_USER || "ecovida",
    password: databasePassword,
    database: process.env.DB_NAME || "ecovida",
    connectionLimit: numberFromEnv("DB_CONNECTION_LIMIT", 10),
  },
  admin: {
    name: process.env.ADMIN_NAME || "Administrador EcoVida",
    email: (process.env.ADMIN_EMAIL || "admin@ecovida.local").toLowerCase(),
    password: adminPassword,
  },
});

export const sessionCookieOptions = Object.freeze({
  httpOnly: true,
  sameSite: "lax",
  secure: production,
  maxAge: 8 * 60 * 60 * 1000,
  path: "/",
});

