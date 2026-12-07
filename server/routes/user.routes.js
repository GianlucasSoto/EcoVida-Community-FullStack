import { Router } from "express";
import { pool } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../middleware/errors.js";
import { cleanText } from "../validation.js";

const router = Router();
router.use(requireAuth);

router.get(
  "/progress",
  asyncHandler(async (request, response) => {
    const [challenges] = await pool.query(
      "SELECT id, slug, title, description, duration_days AS durationDays FROM challenges WHERE is_active = TRUE ORDER BY created_at DESC LIMIT 1",
    );
    const challenge = challenges[0];
    if (!challenge) throw new AppError(404, "No hay un reto activo.", "CHALLENGE_NOT_FOUND");

    const [items] = await pool.execute(
      `SELECT i.id, i.code, i.label, i.position, COALESCE(p.completed, FALSE) AS completed,
              p.completed_at AS completedAt
       FROM challenge_items i
       LEFT JOIN user_challenge_progress p ON p.challenge_item_id = i.id AND p.user_id = ?
       WHERE i.challenge_id = ? ORDER BY i.position`,
      [request.user.sub, challenge.id],
    );
    const completed = items.filter((item) => Boolean(item.completed)).length;
    response.json({
      challenge: { ...challenge, id: Number(challenge.id) },
      items: items.map((item) => ({ ...item, id: Number(item.id), completed: Boolean(item.completed) })),
      summary: { completed, total: items.length },
    });
  }),
);

router.put(
  "/progress/:itemCode",
  asyncHandler(async (request, response) => {
    const itemCode = cleanText(request.params.itemCode, 80);
    if (typeof request.body.completed !== "boolean") {
      throw new AppError(400, "El campo completed debe ser verdadero o falso.", "VALIDATION_ERROR");
    }

    const [items] = await pool.execute(
      `SELECT i.id FROM challenge_items i
       JOIN challenges c ON c.id = i.challenge_id
       WHERE i.code = ? AND c.is_active = TRUE LIMIT 1`,
      [itemCode],
    );
    if (!items[0]) throw new AppError(404, "Acción del reto no encontrada.", "ITEM_NOT_FOUND");

    await pool.execute(
      `INSERT INTO user_challenge_progress (user_id, challenge_item_id, completed, completed_at)
       VALUES (?, ?, ?, IF(?, CURRENT_TIMESTAMP, NULL))
       ON DUPLICATE KEY UPDATE completed = VALUES(completed), completed_at = VALUES(completed_at)`,
      [request.user.sub, items[0].id, request.body.completed, request.body.completed],
    );
    response.json({ code: itemCode, completed: request.body.completed });
  }),
);

router.get(
  "/favorites",
  asyncHandler(async (request, response) => {
    const [rows] = await pool.execute(
      `SELECT r.id, r.slug, r.title, r.summary, r.category, r.image_url AS imageUrl, f.created_at AS favoritedAt
       FROM favorites f JOIN resources r ON r.id = f.resource_id
       WHERE f.user_id = ? AND r.status = 'published'
       ORDER BY f.created_at DESC`,
      [request.user.sub],
    );
    response.json({ favorites: rows.map((row) => ({ ...row, id: Number(row.id) })) });
  }),
);

router.post(
  "/favorites/:resourceId",
  asyncHandler(async (request, response) => {
    const resourceId = Number.parseInt(request.params.resourceId, 10);
    if (!Number.isSafeInteger(resourceId) || resourceId < 1) {
      throw new AppError(400, "Identificador de recurso inválido.", "VALIDATION_ERROR");
    }
    const [resources] = await pool.execute("SELECT id FROM resources WHERE id = ? AND status = 'published' LIMIT 1", [resourceId]);
    if (!resources[0]) throw new AppError(404, "Recurso no encontrado.", "RESOURCE_NOT_FOUND");
    await pool.execute("INSERT IGNORE INTO favorites (user_id, resource_id) VALUES (?, ?)", [request.user.sub, resourceId]);
    response.status(201).json({ resourceId, favorite: true });
  }),
);

router.delete(
  "/favorites/:resourceId",
  asyncHandler(async (request, response) => {
    const resourceId = Number.parseInt(request.params.resourceId, 10);
    if (!Number.isSafeInteger(resourceId) || resourceId < 1) {
      throw new AppError(400, "Identificador de recurso inválido.", "VALIDATION_ERROR");
    }
    await pool.execute("DELETE FROM favorites WHERE user_id = ? AND resource_id = ?", [request.user.sub, resourceId]);
    response.status(204).end();
  }),
);

export default router;

