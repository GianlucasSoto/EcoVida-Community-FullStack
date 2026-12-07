import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import mysql from "mysql2/promise";
import { config } from "../server/config.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(currentDirectory, "..");

const initialize = async () => {
  const databaseName = config.database.database;
  if (!/^[A-Za-z0-9_]+$/.test(databaseName)) throw new Error("DB_NAME contiene caracteres no permitidos.");

  const connection = await mysql.createConnection({
    host: config.database.host,
    port: config.database.port,
    user: config.database.user,
    password: config.database.password,
    multipleStatements: true,
    charset: "utf8mb4",
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
    await connection.query(`USE \`${databaseName}\``);

    const schema = await readFile(path.join(projectRoot, "database", "schema.sql"), "utf8");
    const seed = await readFile(path.join(projectRoot, "database", "seed.sql"), "utf8");
    await connection.query(schema);
    await connection.query(seed);

    const passwordHash = await bcrypt.hash(config.admin.password, 12);
    await connection.execute(
      `INSERT INTO users (name, email, password_hash, role, is_active)
       VALUES (?, ?, ?, 'admin', TRUE)
       ON DUPLICATE KEY UPDATE name = VALUES(name), password_hash = VALUES(password_hash), role = 'admin', is_active = TRUE`,
      [config.admin.name, config.admin.email, passwordHash],
    );

    const [tables] = await connection.query("SHOW TABLES");
    const [resourceCount] = await connection.query("SELECT COUNT(*) AS total FROM resources");
    const [challengeCount] = await connection.query("SELECT COUNT(*) AS total FROM challenge_items");
    console.log(`Base de datos lista: ${databaseName}`);
    console.log(`Tablas: ${tables.length} · Recursos: ${resourceCount[0].total} · Acciones del reto: ${challengeCount[0].total}`);
    console.log(`Administrador: ${config.admin.email}`);
  } finally {
    await connection.end();
  }
};

initialize().catch((error) => {
  console.error("No se pudo inicializar MySQL:", error.message);
  process.exit(1);
});

