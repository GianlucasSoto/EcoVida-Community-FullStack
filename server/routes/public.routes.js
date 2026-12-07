import { Router } from "express";
import rateLimit from "express-rate-limit";
import { pool } from "../db.js";
import { optionalAuth } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../middleware/errors.js";
import { cleanMultilineText, cleanText, isEmail, normalizeEmail, positiveInteger } from "../validation.js";

const router = Router();
const allowedSubjects = new Set(["pregunta", "sugerencia", "colaboracion", "proyecto"]);

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 12,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: { code: "RATE_LIMIT", message: "Espera unos minutos antes de enviar otro mensaje." } },
});

router.get(
  "/resources",
  optionalAuth,
  asyncHandler(async (request, response) => {
    const search = cleanText(request.query.search, 100);
    const category = cleanText(request.query.category, 80);
    const page = positiveInteger(request.query.page, 1, 100_000);
    const limit = positiveInteger(request.query.limit, 12, 50);
    const offset = (page - 1) * limit;
    const conditions = ["r.status = 'published'"];
    const parameters = [];

    if (search) {
      conditions.push("(r.title LIKE ? OR r.summary LIKE ? OR r.keywords LIKE ?)");
      const pattern = `%${search}%`;
      parameters.push(pattern, pattern, pattern);
    }
    if (category) {
      conditions.push("r.category = ?");
      parameters.push(category);
    }

    const where = conditions.join(" AND ");
    const [countRows] = await pool.execute(`SELECT COUNT(*) AS total FROM resources r WHERE ${where}`, parameters);
    const listParameters = [...parameters, limit, offset];
    const [rows] = await pool.execute(
      `SELECT r.id, r.slug, r.title, r.summary, r.category, r.keywords, r.image_url AS imageUrl,
              r.created_at AS createdAt,
              ${request.user ? "EXISTS(SELECT 1 FROM favorites f WHERE f.resource_id = r.id AND f.user_id = ?)" : "FALSE"} AS favorite
       FROM resources r
       WHERE ${where}
       ORDER BY r.created_at DESC, r.id DESC
       LIMIT ? OFFSET ?`,
      request.user ? [request.user.sub, ...listParameters] : listParameters,
    );

    const total = Number(countRows[0].total);
    response.json({
      resources: rows.map((row) => ({ ...row, id: Number(row.id), favorite: Boolean(row.favorite) })),
      pagination: { page, limit, total, pages: Math.max(1, Math.ceil(total / limit)) },
    });
  }),
);

router.get(
  "/resources/:slug",
  optionalAuth,
  asyncHandler(async (request, response) => {
    const slug = cleanText(request.params.slug, 140);
    const favoriteSelect = request.user
      ? ", EXISTS(SELECT 1 FROM favorites f WHERE f.resource_id = r.id AND f.user_id = ?) AS favorite"
      : ", FALSE AS favorite";
    const parameters = request.user ? [request.user.sub, slug] : [slug];
    const [rows] = await pool.execute(
      `SELECT r.id, r.slug, r.title, r.summary, r.body, r.category, r.keywords,
              r.image_url AS imageUrl, r.created_at AS createdAt, r.updated_at AS updatedAt
              ${favoriteSelect}
       FROM resources r WHERE r.slug = ? AND r.status = 'published' LIMIT 1`,
      parameters,
    );
    if (!rows[0]) throw new AppError(404, "Recurso no encontrado.", "RESOURCE_NOT_FOUND");
    response.json({ resource: { ...rows[0], id: Number(rows[0].id), favorite: Boolean(rows[0].favorite) } });
  }),
);

router.get(
  "/challenges/current",
  optionalAuth,
  asyncHandler(async (request, response) => {
    const [challenges] = await pool.query(
      "SELECT id, slug, title, description, duration_days AS durationDays FROM challenges WHERE is_active = TRUE ORDER BY created_at DESC LIMIT 1",
    );
    const challenge = challenges[0];
    if (!challenge) throw new AppError(404, "No hay un reto activo.", "CHALLENGE_NOT_FOUND");

    const progressJoin = request.user
      ? "LEFT JOIN user_challenge_progress p ON p.challenge_item_id = i.id AND p.user_id = ?"
      : "LEFT JOIN user_challenge_progress p ON 1 = 0";
    const [items] = await pool.execute(
      `SELECT i.id, i.code, i.label, i.position, COALESCE(p.completed, FALSE) AS completed
       FROM challenge_items i ${progressJoin}
       WHERE i.challenge_id = ? ORDER BY i.position`,
      request.user ? [request.user.sub, challenge.id] : [challenge.id],
    );

    response.json({
      challenge: {
        ...challenge,
        id: Number(challenge.id),
        items: items.map((item) => ({ ...item, id: Number(item.id), completed: Boolean(item.completed) })),
      },
    });
  }),
);

router.post(
  "/contact",
  contactLimiter,
  optionalAuth,
  asyncHandler(async (request, response) => {
    const name = cleanText(request.body.name, 100);
    const email = normalizeEmail(request.body.email);
    const subject = cleanText(request.body.subject, 40);
    const message = cleanMultilineText(request.body.message, 5000);
    const consent = request.body.consent === true;
    const errors = {};

    if (name.length < 2) errors.name = "Escribe un nombre válido.";
    if (!isEmail(email)) errors.email = "Escribe un correo electrónico válido.";
    if (!allowedSubjects.has(subject)) errors.subject = "Selecciona un motivo válido.";
    if (message.length < 10) errors.message = "El mensaje debe tener al menos 10 caracteres.";
    if (!consent) errors.consent = "Debes aceptar el uso de datos para recibir una respuesta.";
    if (Object.keys(errors).length) {
      throw new AppError(400, "Revisa los datos del formulario.", "VALIDATION_ERROR", errors);
    }

    const [result] = await pool.execute(
      `INSERT INTO contact_messages (user_id, name, email, subject, message, consent)
       VALUES (?, ?, ?, ?, ?, TRUE)`,
      [request.user?.sub || null, name, email, subject, message],
    );
    response.status(201).json({ message: "Mensaje recibido.", id: Number(result.insertId) });
  }),
);

export default router;

