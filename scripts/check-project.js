import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const publicRoot = path.join(root, "public");
const required = [
  "package.json",
  "docker-compose.yml",
  "database/schema.sql",
  "database/seed.sql",
  "server/app.js",
  "server/server.js",
  "public/index.html",
  "public/pages/acceso.html",
  "public/pages/panel.html",
];
const errors = [];

for (const relative of required) {
  if (!existsSync(path.join(root, relative))) errors.push(`Falta ${relative}`);
}

const allFiles = [];
const walk = (directory) => {
  if (!existsSync(directory)) return;
  for (const entry of readdirSync(directory)) {
    const fullPath = path.join(directory, entry);
    if (statSync(fullPath).isDirectory()) walk(fullPath);
    else allFiles.push(fullPath);
  }
};
walk(publicRoot);

const htmlFiles = allFiles.filter((file) => file.endsWith(".html"));
for (const file of htmlFiles) {
  const source = readFileSync(file, "utf8");
  const label = path.relative(root, file).replaceAll("\\", "/");
  const h1Count = (source.match(/<h1\b/gi) || []).length;
  if (h1Count !== 1) errors.push(`${label}: se esperaba un h1 y se encontraron ${h1Count}`);
  if (/href=["']#["']/i.test(source)) errors.push(`${label}: contiene href="#"`);
  if (/["'](?:[A-Za-z]:\\|file:\/\/)/.test(source)) errors.push(`${label}: contiene una ruta local absoluta`);

  for (const match of source.matchAll(/(?:href|src)=["']([^"']+)["']/gi)) {
    const reference = match[1];
    if (/^(?:https?:|mailto:|tel:|data:|#)/i.test(reference) || reference === "") continue;
    const clean = reference.split(/[?#]/)[0];
    const target = path.resolve(path.dirname(file), clean);
    if (!existsSync(target)) errors.push(`${label}: no existe ${reference}`);
  }
}

const jsFiles = [
  ...allFiles.filter((file) => file.endsWith(".js")),
  ...["server", "scripts", "test"].flatMap((directory) => {
    const files = [];
    const collect = (current) => {
      if (!existsSync(current)) return;
      for (const entry of readdirSync(current)) {
        const full = path.join(current, entry);
        if (statSync(full).isDirectory()) collect(full);
        else if (full.endsWith(".js")) files.push(full);
      }
    };
    collect(path.join(root, directory));
    return files;
  }),
];

for (const file of [...new Set(jsFiles)]) {
  const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
  if (result.status !== 0) errors.push(`${path.relative(root, file)}: ${result.stderr.trim()}`);
}

const schema = existsSync(path.join(root, "database/schema.sql"))
  ? readFileSync(path.join(root, "database/schema.sql"), "utf8")
  : "";
for (const table of ["users", "resources", "challenges", "challenge_items", "user_challenge_progress", "favorites", "contact_messages"]) {
  if (!new RegExp(`CREATE TABLE IF NOT EXISTS ${table}\\b`, "i").test(schema)) errors.push(`schema.sql: falta la tabla ${table}`);
}

if (errors.length) {
  console.error(`Validación fallida (${errors.length}):`);
  errors.forEach((error) => console.error(`- ${error}`));
  process.exit(1);
}

console.log(`Proyecto válido: ${htmlFiles.length} páginas HTML, ${new Set(jsFiles).size} archivos JavaScript y enlaces locales resueltos.`);

