import { Router } from "express";
import { pool, withTransaction } from "../db.js";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { AppError, asyncHandler } from "../middleware/errors.js";
import { cleanMultilineText, cleanText, positiveInteger, slugify } from "../validation.js";

const router = Router();
router.use(requireAuth, requireAdmin);

const parseResource = (body) => {
  const title = cleanText(body.title, 160);
  const slug = slugify(body.slug || title);
  const summary = cleanText(body.summary, 320);
  const content = cleanMultilineText(body.body, 20_000);
  const category = cleanText(body.category, 80);
  const keywords = cleanText(body.keywords, 320);
  const imageUrl = cleanText(body.imageUrl, 255) || null;
  const status = body.status === "published" ? "published" : "draft";
  const errors = {};

  if (title.length < 3) errors.title = "El título debe tener al menos 3 caracteres.";
  if (!slug) errors.slug = "No se pudo crear un identificador válido.";
  if (summary.length < 10) errors.summary = "El resumen debe tener al menos 10 caracteres.";
  if (content.length < 20) errors.body = "El contenido debe tener al menos 20 caracteres.";
  if (category.length < 2) errors.category = "Indica una categoría.";
  if (Object.keys(errors).length) {
    throw new AppError(400, "Revisa los datos del recurso.", "VALIDATION_ERROR", errors);
  }
  return { title, slug, summary, body: content, category, keywords, imageUrl, status };
};

const audit = (connection, userId, action, entityType, entityId, details = null) =>
  connection.execute(
    "INSERT INTO audit_log (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)",
    [userId, action, entityType, entityId, details ? JSON.stringify(details) : null],
  );

router.get(
  "/stats",
  asyncHandler(async (request, response) => {
    const [rows] = await pool.query(
      `SELECT
        (SELECT COUNT(*) FROM users WHERE is_active = TRUE) AS users,
        (SELECT COUNT(*) FROM resources) AS resources,
        (SELECT COUNT(*) FROM contact_messages WHERE status = 'new') AS newMessages,
        (SELECT COUNT(*) FROM user_challenge_progress WHERE completed = TRUE) AS completedActions`,
    );
    response.json({ stats: Object.fromEntries(Object.entries(rows[0]).map(([key, value]) => [key, Number(value)])) });
  }),
);

router.get(
  "/resources",
  asyncHandler(async (request, response) => {
    const [rows] = await pool.query(
      `SELECT id, slug, title, summary, body, category, keywords, image_url AS imageUrl,
              status, created_at AS createdAt, updated_at AS updatedAt
       FROM resources ORDER BY updated_at DESC`,
    );
    response.json({ resources: rows.map((row) => ({ ...row, id: Number(row.id) })) });
  }),
);

router.post(
  "/resources",
  asyncHandler(async (request, response) => {
    const resource = parseResource(request.body);
    const id = await withTransaction(async (connection) => {
      const [result] = await connection.execute(
        `INSERT INTO resources (slug, title, summary, body, category, keywords, image_url, status, author_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [resource.slug, resource.title, resource.summary, resource.body, resource.category, resource.keywords, resource.imageUrl, resource.status, request.user.sub],
      );
      await audit(connection, request.user.sub, "create", "resource", result.insertId, { title: resource.title });
      return Number(result.insertId);
    });
    response.status(201).json({ id, ...resource });
  }),
);

router.put(
  "/resources/:id",
  asyncHandler(async (request, response) => {
    const id = positiveInteger(request.params.id, 0, Number.MAX_SAFE_INTEGER);
    if (!id) throw new AppError(400, "Identificador inválido.", "VALIDATION_ERROR");
    const resource = parseResource(request.body);
    const changed = await withTransaction(async (connection) => {
      const [result] = await connection.execute(
        `UPDATE resources SET slug = ?, title = ?, summary = ?, body = ?, category = ?, keywords = ?, image_url = ?, status = ?
         WHERE id = ?`,
        [resource.slug, resource.title, resource.summary, resource.body, resource.category, resource.keywords, resource.imageUrl, resource.status, id],
      );
      if (!result.affectedRows) return false;
      await audit(connection, request.user.sub, "update", "resource", id, { title: resource.title });
      return true;
    });
    if (!changed) throw new AppError(404, "Recurso no encontrado.", "RESOURCE_NOT_FOUND");
    response.json({ id, ...resource });
  }),
);

router.delete(
  "/resources/:id",
  asyncHandler(async (request, response) => {
    const id = positiveInteger(request.params.id, 0, Number.MAX_SAFE_INTEGER);
    if (!id) throw new AppError(400, "Identificador inválido.", "VALIDATION_ERROR");
    const removed = await withTransaction(async (connection) => {
      const [rows] = await connection.execute("SELECT title FROM resources WHERE id = ? LIMIT 1", [id]);
      if (!rows[0]) return false;
      await connection.execute("DELETE FROM resources WHERE id = ?", [id]);
      await audit(connection, request.user.sub, "delete", "resource", id, { title: rows[0].title });
      return true;
    });
    if (!removed) throw new AppError(404, "Recurso no encontrado.", "RESOURCE_NOT_FOUND");
    response.status(204).end();
  }),
);

router.get(
  "/messages",
  asyncHandler(async (request, response) => {
    const status = cleanText(request.query.status, 20);
    const page = positiveInteger(request.query.page, 1, 100_000);
    const limit = positiveInteger(request.query.limit, 20, 50);
    const offset = (page - 1) * limit;
    const allowed = new Set(["new", "read", "resolved"]);
    const where = allowed.has(status) ? "WHERE m.status = ?" : "";
    const params = allowed.has(status) ? [status, limit, offset] : [limit, offset];
    const [rows] = await pool.execute(
      `SELECT m.id, m.name, m.email, m.subject, m.message, m.status, m.created_at AS createdAt,
              u.name AS userName
       FROM contact_messages m LEFT JOIN users u ON u.id = m.user_id
       ${where} ORDER BY m.created_at DESC LIMIT ? OFFSET ?`,
      params,
    );
    response.json({ messages: rows.map((row) => ({ ...row, id: Number(row.id) })), page, limit });
  }),
);

router.patch(
  "/messages/:id",
  asyncHandler(async (request, response) => {
    const id = positiveInteger(request.params.id, 0, Number.MAX_SAFE_INTEGER);
    const status = cleanText(request.body.status, 20);
    if (!id || !new Set(["new", "read", "resolved"]).has(status)) {
      throw new AppError(400, "Identificador o estado inválido.", "VALIDATION_ERROR");
    }
    const [result] = await pool.execute("UPDATE contact_messages SET status = ? WHERE id = ?", [status, id]);
    if (!result.affectedRows) throw new AppError(404, "Mensaje no encontrado.", "MESSAGE_NOT_FOUND");
    response.json({ id, status });
  }),
);

export default router;

