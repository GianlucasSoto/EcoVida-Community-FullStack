import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test, { after, before } from "node:test";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(currentDirectory, "..");

process.env.NODE_ENV = "test";
process.env.DB_HOST = "127.0.0.1";
process.env.DB_PORT = "3307";
process.env.DB_USER = "ecovida";
process.env.DB_PASSWORD = "ecovida_dev_password";
process.env.DB_NAME = "ecovida_test";
process.env.JWT_SECRET = "ecovida-test-secret-with-at-least-32-characters";

let appServer;
let baseUrl;
let pool;
let closeDatabase;

const request = async (pathname, options = {}) => {
  const response = await fetch(`${baseUrl}${pathname}`, {
    ...options,
    headers: {
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.headers || {}),
    },
  });
  const contentType = response.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await response.json() : await response.text();
  return { response, body };
};

const cookieFrom = (response) => {
  const setCookie = response.headers.get("set-cookie");
  assert.ok(setCookie, "La respuesta debe establecer la cookie de sesión");
  return setCookie.split(";", 1)[0];
};

const resetTestDatabase = async () => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    multipleStatements: true,
  });

  try {
    await connection.query("SET FOREIGN_KEY_CHECKS = 0");
    const [tables] = await connection.query("SHOW TABLES");
    for (const table of tables) {
      const tableName = Object.values(table)[0];
      await connection.query(`DROP TABLE IF EXISTS \`${String(tableName).replaceAll("`", "``")}\``);
    }
    await connection.query("SET FOREIGN_KEY_CHECKS = 1");

    const schema = await readFile(path.join(projectRoot, "database", "schema.sql"), "utf8");
    const seed = await readFile(path.join(projectRoot, "database", "seed.sql"), "utf8");
    await connection.query(schema);
    await connection.query(seed);

    const passwordHash = await bcrypt.hash("AdminTest2026!", 8);
    await connection.execute(
      "INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')",
      ["Administradora de pruebas", "admin.test@ecovida.local", passwordHash],
    );
  } finally {
    await connection.end();
  }
};

before(async () => {
  await resetTestDatabase();
  const appModule = await import("../server/app.js");
  const databaseModule = await import("../server/db.js");
  pool = databaseModule.pool;
  closeDatabase = databaseModule.closeDatabase;

  appServer = await new Promise((resolve, reject) => {
    const server = appModule.createApp().listen(0, "127.0.0.1", () => resolve(server));
    server.once("error", reject);
  });
  const address = appServer.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (appServer) {
    await new Promise((resolve, reject) => appServer.close((error) => (error ? reject(error) : resolve())));
  }
  if (closeDatabase) await closeDatabase();
});

test("flujo completo de la API EcoVida contra MySQL", async (t) => {
  let userCookie;
  let adminCookie;
  let firstResourceId;
  let contactMessageId;
  let createdResourceId;

  await t.test("salud de API y conexión MySQL", async () => {
    const { response, body } = await request("/api/health");
    assert.equal(response.status, 200);
    assert.equal(body.status, "ok");
    assert.equal(body.service, "EcoVida API");
    assert.equal(body.database.connected, true);
    assert.equal(body.database.name, "ecovida_test");
    assert.match(body.database.version, /^8\./);
  });

  await t.test("registro, duplicado, credenciales y sesión", async () => {
    const registration = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name: "Lucía Verde", email: "lucia@example.com", password: "Bosque2026" }),
    });
    assert.equal(registration.response.status, 201);
    assert.equal(registration.body.user.email, "lucia@example.com");
    assert.equal(registration.body.user.role, "user");
    userCookie = cookieFrom(registration.response);

    const duplicate = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name: "Otra Lucía", email: "LUCIA@example.com", password: "Bosque2026" }),
    });
    assert.equal(duplicate.response.status, 409);
    assert.equal(duplicate.body.error.code, "EMAIL_EXISTS");

    const oversizedPassword = await request("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ name: "Clave extensa", email: "larga@example.com", password: `A1${"x".repeat(127)}` }),
    });
    assert.equal(oversizedPassword.response.status, 400);
    assert.equal(oversizedPassword.body.error.code, "VALIDATION_ERROR");

    const invalidLogin = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "lucia@example.com", password: "incorrecta" }),
    });
    assert.equal(invalidLogin.response.status, 401);
    assert.equal(invalidLogin.body.error.code, "INVALID_CREDENTIALS");

    const validLogin = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "lucia@example.com", password: "Bosque2026" }),
    });
    assert.equal(validLogin.response.status, 200);
    userCookie = cookieFrom(validLogin.response);

    const me = await request("/api/auth/me", { headers: { cookie: userCookie } });
    assert.equal(me.response.status, 200);
    assert.equal(me.body.user.name, "Lucía Verde");
  });

  await t.test("recursos públicos, búsqueda y detalle", async () => {
    const list = await request("/api/resources?limit=3&page=1");
    assert.equal(list.response.status, 200);
    assert.equal(list.body.resources.length, 3);
    assert.equal(list.body.pagination.total, 6);
    firstResourceId = list.body.resources[0].id;

    const search = await request("/api/resources?search=agua");
    assert.equal(search.response.status, 200);
    assert.ok(search.body.resources.some((resource) => resource.slug === "cuida-cada-gota"));

    const detail = await request("/api/resources/cuida-cada-gota", { headers: { cookie: userCookie } });
    assert.equal(detail.response.status, 200);
    assert.equal(detail.body.resource.category, "Agua");
    assert.equal(detail.body.resource.favorite, false);
  });

  await t.test("mensaje de contacto validado y persistido", async () => {
    const foreignOrigin = await request("/api/contact", {
      method: "POST",
      headers: { origin: "https://sitio-no-permitido.example" },
      body: JSON.stringify({
        name: "Origen externo",
        email: "externo@example.com",
        subject: "pregunta",
        message: "Este mensaje debe rechazarse por su origen.",
        consent: true,
      }),
    });
    assert.equal(foreignOrigin.response.status, 403);
    assert.equal(foreignOrigin.body.error.code, "ORIGIN_NOT_ALLOWED");

    const invalid = await request("/api/contact", {
      method: "POST",
      body: JSON.stringify({ name: "L", email: "mal", subject: "otro", message: "corto", consent: false }),
    });
    assert.equal(invalid.response.status, 400);
    assert.equal(invalid.body.error.code, "VALIDATION_ERROR");

    const valid = await request("/api/contact", {
      method: "POST",
      headers: { cookie: userCookie },
      body: JSON.stringify({
        name: "Lucía Verde",
        email: "lucia@example.com",
        subject: "colaboracion",
        message: "Quiero colaborar con el próximo taller comunitario.",
        consent: true,
      }),
    });
    assert.equal(valid.response.status, 201);
    contactMessageId = valid.body.id;

    const [rows] = await pool.execute("SELECT user_id, status FROM contact_messages WHERE id = ?", [contactMessageId]);
    assert.equal(rows.length, 1);
    assert.ok(Number(rows[0].user_id) > 0);
    assert.equal(rows[0].status, "new");
  });

  await t.test("progreso del reto guardado por usuario", async () => {
    const initial = await request("/api/me/progress", { headers: { cookie: userCookie } });
    assert.equal(initial.response.status, 200);
    assert.equal(initial.body.summary.completed, 0);
    assert.equal(initial.body.summary.total, 7);

    const update = await request("/api/me/progress/botella", {
      method: "PUT",
      headers: { cookie: userCookie },
      body: JSON.stringify({ completed: true }),
    });
    assert.equal(update.response.status, 200);
    assert.equal(update.body.completed, true);

    const persisted = await request("/api/me/progress", { headers: { cookie: userCookie } });
    assert.equal(persisted.body.summary.completed, 1);
    assert.equal(persisted.body.items.find((item) => item.code === "botella").completed, true);
  });

  await t.test("favoritos se agregan, listan y eliminan", async () => {
    const add = await request(`/api/me/favorites/${firstResourceId}`, {
      method: "POST",
      headers: { cookie: userCookie },
    });
    assert.equal(add.response.status, 201);

    const list = await request("/api/me/favorites", { headers: { cookie: userCookie } });
    assert.equal(list.response.status, 200);
    assert.ok(list.body.favorites.some((resource) => resource.id === firstResourceId));

    const resources = await request("/api/resources", { headers: { cookie: userCookie } });
    assert.equal(resources.body.resources.find((resource) => resource.id === firstResourceId).favorite, true);

    const remove = await request(`/api/me/favorites/${firstResourceId}`, {
      method: "DELETE",
      headers: { cookie: userCookie },
    });
    assert.equal(remove.response.status, 204);
  });

  await t.test("autorización de administrador y CRUD de recursos", async () => {
    const forbidden = await request("/api/admin/stats", { headers: { cookie: userCookie } });
    assert.equal(forbidden.response.status, 403);
    assert.equal(forbidden.body.error.code, "ADMIN_REQUIRED");

    const login = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email: "admin.test@ecovida.local", password: "AdminTest2026!" }),
    });
    assert.equal(login.response.status, 200);
    assert.equal(login.body.user.role, "admin");
    adminCookie = cookieFrom(login.response);

    const stats = await request("/api/admin/stats", { headers: { cookie: adminCookie } });
    assert.equal(stats.response.status, 200);
    assert.equal(stats.body.stats.resources, 6);
    assert.equal(stats.body.stats.newMessages, 1);

    const create = await request("/api/admin/resources", {
      method: "POST",
      headers: { cookie: adminCookie },
      body: JSON.stringify({
        title: "Compostaje en comunidad",
        summary: "Guía práctica para iniciar un punto de compostaje vecinal.",
        body: "Organiza responsables, separa los residuos orgánicos y controla la humedad cada semana.",
        category: "Residuos",
        keywords: "compostaje comunidad residuos orgánicos",
        status: "published",
      }),
    });
    assert.equal(create.response.status, 201);
    createdResourceId = create.body.id;

    const update = await request(`/api/admin/resources/${createdResourceId}`, {
      method: "PUT",
      headers: { cookie: adminCookie },
      body: JSON.stringify({
        title: "Compostaje comunitario sencillo",
        summary: "Guía actualizada para iniciar un punto de compostaje vecinal.",
        body: "Define responsables, separa los residuos orgánicos y revisa la humedad semanalmente.",
        category: "Residuos",
        keywords: "compostaje comunidad residuos",
        status: "published",
      }),
    });
    assert.equal(update.response.status, 200);

    const publicDetail = await request("/api/resources/compostaje-comunitario-sencillo");
    assert.equal(publicDetail.response.status, 200);

    const remove = await request(`/api/admin/resources/${createdResourceId}`, {
      method: "DELETE",
      headers: { cookie: adminCookie },
    });
    assert.equal(remove.response.status, 204);

    await pool.execute("UPDATE users SET role = 'user' WHERE email = 'admin.test@ecovida.local'");
    const staleAdminToken = await request("/api/admin/stats", { headers: { cookie: adminCookie } });
    assert.equal(staleAdminToken.response.status, 403);
    assert.equal(staleAdminToken.body.error.code, "ADMIN_REQUIRED");
    await pool.execute("UPDATE users SET role = 'admin' WHERE email = 'admin.test@ecovida.local'");
  });

  await t.test("administración de mensajes y auditoría", async () => {
    const messages = await request("/api/admin/messages?status=new", { headers: { cookie: adminCookie } });
    assert.equal(messages.response.status, 200);
    assert.ok(messages.body.messages.some((message) => message.id === contactMessageId));

    const resolve = await request(`/api/admin/messages/${contactMessageId}`, {
      method: "PATCH",
      headers: { cookie: adminCookie },
      body: JSON.stringify({ status: "resolved" }),
    });
    assert.equal(resolve.response.status, 200);
    assert.equal(resolve.body.status, "resolved");

    const [auditRows] = await pool.query("SELECT action FROM audit_log ORDER BY id");
    assert.deepEqual(auditRows.map((row) => row.action), ["create", "update", "delete"]);
  });

  await t.test("logout invalida la cookie del cliente", async () => {
    const logout = await request("/api/auth/logout", { method: "POST", headers: { cookie: userCookie } });
    assert.equal(logout.response.status, 204);
    assert.match(logout.response.headers.get("set-cookie") || "", /^ecovida_session=;/);
  });
});
