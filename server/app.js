import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { config } from "./config.js";
import { checkDatabase } from "./db.js";
import authRoutes from "./routes/auth.routes.js";
import publicRoutes from "./routes/public.routes.js";
import userRoutes from "./routes/user.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import { AppError, asyncHandler, errorHandler, notFound } from "./middleware/errors.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const publicDirectory = path.resolve(currentDirectory, "../public");

export const createApp = () => {
  const app = express();

  if (config.production) app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", "data:"],
          connectSrc: ["'self'"],
          fontSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );
  app.use(express.json({ limit: "32kb" }));
  app.use(express.urlencoded({ extended: false, limit: "32kb" }));
  app.use(cookieParser());
  app.use("/api", (request, response, next) => {
    if (["GET", "HEAD", "OPTIONS"].includes(request.method)) return next();
    const origin = request.get("origin");
    if (!origin) return next();
    try {
      if (new URL(origin).host === request.get("host")) return next();
    } catch {
      // A malformed Origin is rejected below.
    }
    next(new AppError(403, "Origen de solicitud no permitido.", "ORIGIN_NOT_ALLOWED"));
  });

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 400,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: () => config.nodeEnv === "test",
  });
  app.use("/api", apiLimiter);

  app.get(
    "/api/health",
    asyncHandler(async (request, response) => {
      const database = await checkDatabase();
      response.json({
        status: "ok",
        service: "EcoVida API",
        database: { connected: true, name: database.databaseName, version: database.version },
        timestamp: new Date().toISOString(),
      });
    }),
  );
  app.use("/api/auth", authRoutes);
  app.use("/api", publicRoutes);
  app.use("/api/me", userRoutes);
  app.use("/api/admin", adminRoutes);
  app.use("/api", notFound);

  app.use(
    express.static(publicDirectory, {
      extensions: ["html"],
      maxAge: config.production ? "1d" : 0,
      setHeaders: (response, filePath) => {
        if (filePath.endsWith(".html")) response.setHeader("Cache-Control", "no-cache");
      },
    }),
  );

  app.get("/acceso", (request, response) => response.redirect(302, "/pages/acceso.html"));
  app.get("/panel", (request, response) => response.redirect(302, "/pages/panel.html"));
  app.use(notFound);
  app.use(errorHandler);

  return app;
};

export default createApp;

