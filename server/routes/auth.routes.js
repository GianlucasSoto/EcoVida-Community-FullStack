import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import { config, sessionCookieOptions } from "../config.js";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../middleware/errors.js";
import { cleanText, isEmail, isStrongPassword, normalizeEmail } from "../validation.js";

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 25,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMIT", message: "Demasiados intentos. Espera unos minutos." } },
});

const publicUser = (user) => ({
  id: Number(user.id),
  name: user.name,
  email: user.email,
  role: user.role,
  createdAt: user.created_at,
});

const createSession = (response, user) => {
  const token = jwt.sign(
    { sub: Number(user.id), name: user.name, email: user.email, role: user.role },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
  response.cookie(config.cookieName, token, sessionCookieOptions);
};

router.post(
  "/register",
  authLimiter,
  asyncHandler(async (request, response) => {
    const name = cleanText(request.body.name, 100);
    const email = normalizeEmail(request.body.email);
    const password = String(request.body.password || "");

    const errors = {};
    if (name.length < 2) errors.name = "Escribe un nombre de al menos 2 caracteres.";
    if (!isEmail(email)) errors.email = "Escribe un correo electrónico válido.";
    if (!isStrongPassword(password)) {
      errors.password = "La contraseña debe tener de 8 a 128 caracteres, una letra y un número.";
    }
    if (Object.keys(errors).length) {
      throw new AppError(400, "Revisa los datos del formulario.", "VALIDATION_ERROR", errors);
    }

    const [existing] = await pool.execute("SELECT id FROM users WHERE email = ? LIMIT 1", [email]);
    if (existing.length) throw new AppError(409, "Ya existe una cuenta con ese correo.", "EMAIL_EXISTS");

    const passwordHash = await bcrypt.hash(password, 12);
    const [result] = await pool.execute(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'user')",
      [name, email, passwordHash],
    );
    const user = { id: result.insertId, name, email, role: "user", created_at: new Date().toISOString() };
    createSession(response, user);

    response.status(201).json({ user: publicUser(user) });
  }),
);

router.post(
  "/login",
  authLimiter,
  asyncHandler(async (request, response) => {
    const email = normalizeEmail(request.body.email);
    const password = String(request.body.password || "");
    if (!isEmail(email) || !password || password.length > 128) {
      throw new AppError(400, "Correo y contraseña son obligatorios.", "VALIDATION_ERROR");
    }

    const [rows] = await pool.execute(
      "SELECT id, name, email, password_hash, role, is_active, created_at FROM users WHERE email = ? LIMIT 1",
      [email],
    );
    const user = rows[0];
    const matches = user ? await bcrypt.compare(password, user.password_hash) : false;
    if (!user || !matches || !user.is_active) {
      throw new AppError(401, "Correo o contraseña incorrectos.", "INVALID_CREDENTIALS");
    }

    createSession(response, user);
    response.json({ user: publicUser(user) });
  }),
);

router.get(
  "/me",
  requireAuth,
  asyncHandler(async (request, response) => {
    const [rows] = await pool.execute(
      "SELECT id, name, email, role, created_at FROM users WHERE id = ? AND is_active = TRUE LIMIT 1",
      [request.user.sub],
    );
    if (!rows[0]) throw new AppError(401, "La cuenta ya no está disponible.", "ACCOUNT_UNAVAILABLE");
    response.json({ user: publicUser(rows[0]) });
  }),
);

router.post("/logout", (request, response) => {
  response.clearCookie(config.cookieName, { path: "/" });
  response.status(204).end();
});

export default router;

