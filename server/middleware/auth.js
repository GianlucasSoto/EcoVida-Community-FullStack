import jwt from "jsonwebtoken";
import { config } from "../config.js";
import { pool } from "../db.js";
import { AppError } from "./errors.js";

const tokenFromRequest = (request) => {
  const cookieToken = request.cookies?.[config.cookieName];
  if (cookieToken) return cookieToken;

  const authorization = request.get("authorization") || "";
  return authorization.startsWith("Bearer ") ? authorization.slice(7) : null;
};

export const optionalAuth = (request, response, next) => {
  const token = tokenFromRequest(request);
  if (!token) return next();

  try {
    request.user = jwt.verify(token, config.jwtSecret);
  } catch {
    response.clearCookie(config.cookieName, { path: "/" });
  }
  next();
};

export const requireAuth = async (request, response, next) => {
  const token = tokenFromRequest(request);
  if (!token) return next(new AppError(401, "Debes iniciar sesión.", "AUTH_REQUIRED"));

  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const [rows] = await pool.execute(
      "SELECT id, name, email, role FROM users WHERE id = ? AND is_active = TRUE LIMIT 1",
      [payload.sub],
    );
    if (!rows[0]) return next(new AppError(401, "La cuenta ya no está disponible.", "ACCOUNT_UNAVAILABLE"));
    request.user = {
      ...payload,
      sub: Number(rows[0].id),
      name: rows[0].name,
      email: rows[0].email,
      role: rows[0].role,
    };
    next();
  } catch (error) {
    if (error instanceof AppError) return next(error);
    next(new AppError(401, "Tu sesión no es válida o expiró.", "INVALID_SESSION"));
  }
};

export const requireAdmin = (request, response, next) => {
  if (request.user?.role !== "admin") {
    return next(new AppError(403, "Esta acción requiere permisos de administrador.", "ADMIN_REQUIRED"));
  }
  next();
};

