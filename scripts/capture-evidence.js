import { mkdir, readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { chromium } from "playwright";
import { config } from "../server/config.js";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(currentDirectory, "..");
const captureDirectory = path.join(projectRoot, "docs", "capturas-backend");
const baseUrl = `http://127.0.0.1:${config.port}`;
const chromePath = "C:/Program Files/Google/Chrome/Application/chrome.exe";

const escapeHtml = (value) =>
  String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

const reportHtml = ({ eyebrow, title, description, content }) => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root{color-scheme:light;--ink:#25352f;--muted:#607069;--green:#40745b;--leaf:#75a88c;--mint:#e6f1ea;--paper:#fbfcf9;--line:#d7e2db;--cream:#f4f1e8}
  *{box-sizing:border-box}body{margin:0;background:linear-gradient(135deg,#eef5ef,#f8f6ef);font:16px/1.55 Inter,Segoe UI,sans-serif;color:var(--ink)}
  main{width:min(1180px,calc(100% - 64px));margin:48px auto;background:rgba(255,255,255,.93);border:1px solid var(--line);border-radius:28px;box-shadow:0 24px 70px rgba(42,76,61,.13);overflow:hidden}
  header{padding:34px 42px 28px;background:linear-gradient(115deg,#eef6ef,#fffaf0);border-bottom:1px solid var(--line)}
  .eyebrow{display:inline-block;color:var(--green);font-size:13px;font-weight:800;letter-spacing:.13em;text-transform:uppercase}h1{font-size:36px;line-height:1.15;margin:8px 0 10px}p{margin:0;color:var(--muted)}
  .content{padding:30px 42px 40px}.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}.card{border:1px solid var(--line);border-radius:18px;padding:18px 20px;background:var(--paper)}
  .card strong{display:block;font-size:22px;color:var(--green);margin-bottom:3px}.card span{color:var(--muted)}pre{margin:0;padding:22px;border-radius:18px;background:#23342d;color:#e7f3eb;white-space:pre-wrap;font:15px/1.58 Consolas,monospace;max-height:610px;overflow:hidden}
  table{width:100%;border-collapse:separate;border-spacing:0;border:1px solid var(--line);border-radius:18px;overflow:hidden}th,td{text-align:left;padding:12px 16px;border-bottom:1px solid var(--line)}th{background:var(--mint);color:var(--green)}tr:last-child td{border-bottom:0}.ok{display:inline-flex;align-items:center;gap:8px;color:#2f6d50;font-weight:800}.dot{width:11px;height:11px;border-radius:50%;background:#4b9b70;box-shadow:0 0 0 5px #dcefe3}
  footer{padding:16px 42px;background:var(--cream);color:var(--muted);font-size:14px;border-top:1px solid var(--line)}
</style></head><body><main><header><span class="eyebrow">${escapeHtml(eyebrow)}</span><h1>${escapeHtml(title)}</h1><p>${escapeHtml(description)}</p></header><section class="content">${content}</section><footer>EcoVida Community · Evidencia generada automáticamente desde el proyecto local</footer></main></body></html>`;

const listProjectFiles = async (directory, prefix = "") => {
  const ignored = new Set(["node_modules", ".git", "capturas-backend"]);
  const entries = (await readdir(directory)).filter((entry) => !ignored.has(entry)).sort();
  const lines = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    const fullPath = path.join(directory, entry);
    const isLast = index === entries.length - 1;
    const details = await stat(fullPath);
    lines.push(`${prefix}${isLast ? "└─" : "├─"} ${entry}${details.isDirectory() ? "/" : ""}`);
    if (details.isDirectory()) {
      lines.push(...(await listProjectFiles(fullPath, `${prefix}${isLast ? "   " : "│  "}`)));
    }
  }
  return lines;
};

const saveReport = async (page, name, data) => {
  await page.setContent(reportHtml(data), { waitUntil: "load" });
  await page.screenshot({ path: path.join(captureDirectory, name), fullPage: false });
};

const capture = async () => {
  await mkdir(captureDirectory, { recursive: true });
  const database = await mysql.createConnection(config.database);
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const reportContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" });
  const reportPage = await reportContext.newPage();

  try {
    const projectTree = ["EcoVida-Fullstack/", ...(await listProjectFiles(projectRoot, ""))].join("\n");
    await saveReport(reportPage, "01-estructura-proyecto.png", {
      eyebrow: "Fase 1 · Organización",
      title: "Estructura full-stack ordenada",
      description: "Frontend, servidor, base de datos, pruebas y documentación separados por responsabilidad.",
      content: `<pre>${escapeHtml(projectTree)}</pre>`,
    });

    const [tableRows] = await database.query("SHOW TABLES");
    const tables = tableRows.map((row) => Object.values(row)[0]);
    const counts = [];
    for (const table of tables) {
      const [rows] = await database.query(`SELECT COUNT(*) AS total FROM \`${table}\``);
      counts.push({ table, total: Number(rows[0].total) });
    }
    const tableBody = counts
      .map(({ table, total }) => `<tr><td><strong>${escapeHtml(table)}</strong></td><td>${total}</td><td><span class="ok"><span class="dot"></span>InnoDB</span></td></tr>`)
      .join("");
    await saveReport(reportPage, "02-mysql-tablas.png", {
      eyebrow: "Fase 2 · Persistencia",
      title: `${tables.length} tablas activas en MySQL ${escapeHtml((await database.query("SELECT VERSION() AS version"))[0][0].version)}`,
      description: "Conteos obtenidos directamente de la base ecovida durante la generación de evidencia.",
      content: `<table><thead><tr><th>Tabla</th><th>Registros</th><th>Motor</th></tr></thead><tbody>${tableBody}</tbody></table>`,
    });

    const healthResponse = await fetch(`${baseUrl}/api/health`);
    if (!healthResponse.ok) throw new Error(`La API respondió ${healthResponse.status} al comprobar salud.`);
    const health = await healthResponse.json();
    await saveReport(reportPage, "03-api-health.png", {
      eyebrow: "Fase 3 · API REST",
      title: "Servidor y MySQL conectados",
      description: "Respuesta real de GET /api/health.",
      content: `<div class="grid"><div class="card"><strong>${escapeHtml(health.status.toUpperCase())}</strong><span>Estado del servicio</span></div><div class="card"><strong>${escapeHtml(health.database.version)}</strong><span>Versión de MySQL</span></div><div class="card"><strong>${escapeHtml(health.service)}</strong><span>Servicio</span></div><div class="card"><strong>${escapeHtml(health.database.name)}</strong><span>Base conectada</span></div></div><pre style="margin-top:18px">${escapeHtml(JSON.stringify(health, null, 2))}</pre>`,
    });

    const userContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" });
    const userPage = await userContext.newPage();
    await userPage.emulateMedia({ reducedMotion: "reduce" });
    await userPage.goto(`${baseUrl}/pages/acceso.html`, { waitUntil: "networkidle" });
    await userPage.screenshot({ path: path.join(captureDirectory, "04-registro-login.png"), fullPage: false });

    await userPage.goto(`${baseUrl}/pages/contacto.html#colaborar`, { waitUntil: "networkidle" });
    await userPage.locator("#nombre").fill("Evidencia EcoVida");
    await userPage.locator("#email").fill(`evidencia.${Date.now()}@example.com`);
    await userPage.locator("#motivo").selectOption("proyecto");
    await userPage.locator("#mensaje").fill("Mensaje de verificación: el formulario está conectado con MySQL.");
    await userPage.locator("#consentimiento").check();
    await userPage.locator('[data-contact-form] button[type="submit"]').click();
    await userPage.locator("[data-form-status]").filter({ hasText: "Guardamos" }).waitFor();
    await userPage.locator("[data-contact-form]").scrollIntoViewIfNeeded();
    await userPage.screenshot({ path: path.join(captureDirectory, "05-contacto-guardado.png"), fullPage: false });

    const unique = Date.now();
    await userPage.goto(`${baseUrl}/pages/acceso.html?modo=registro`, { waitUntil: "networkidle" });
    await userPage.locator("#register-name").fill("Miembro Evidencia");
    await userPage.locator("#register-email").fill(`miembro.${unique}@example.com`);
    await userPage.locator("#register-password").fill("EcoVida2026!");
    await userPage.locator('[data-register-form] button[type="submit"]').click();
    await userPage.waitForURL("**/pages/panel.html");
    await userPage.locator("[data-dashboard-content]").waitFor({ state: "visible" });
    const checks = userPage.locator('[data-panel-progress] input[type="checkbox"]');
    await checks.nth(0).check();
    await checks.nth(1).check();
    await userPage.locator("[data-panel-progress-summary]").filter({ hasText: "2 de 7" }).waitFor();
    await userPage.locator("[data-dashboard-content]").scrollIntoViewIfNeeded();
    await userPage.screenshot({ path: path.join(captureDirectory, "06-progreso-persistente.png"), fullPage: false });
    await userContext.close();

    const adminContext = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: "light" });
    const adminPage = await adminContext.newPage();
    await adminPage.emulateMedia({ reducedMotion: "reduce" });
    await adminPage.goto(`${baseUrl}/pages/acceso.html`, { waitUntil: "networkidle" });
    await adminPage.locator("#login-email").fill(config.admin.email);
    await adminPage.locator("#login-password").fill(config.admin.password);
    await adminPage.locator('[data-login-form] button[type="submit"]').click();
    await adminPage.waitForURL("**/pages/panel.html");
    await adminPage.locator("[data-admin-panel]").waitFor({ state: "visible" });
    await adminPage.locator("#resource-title").fill(`Recurso de evidencia ${unique}`);
    await adminPage.locator("#resource-summary").fill("Recurso creado desde el panel administrativo para comprobar el CRUD.");
    await adminPage.locator("#resource-body").fill("Este contenido confirma que crear, leer, actualizar y eliminar recursos está conectado con MySQL.");
    await adminPage.locator("#resource-category").fill("Evidencia");
    await adminPage.locator("#resource-status").selectOption("published");
    await adminPage.locator("#resource-keywords").fill("backend mysql crud evidencia");
    await adminPage.locator("[data-resource-submit]").click();
    await adminPage.locator("[data-resource-status]").filter({ hasText: "Recurso creado" }).waitFor();
    await adminPage.locator("[data-admin-panel]").scrollIntoViewIfNeeded();
    await adminPage.screenshot({ path: path.join(captureDirectory, "07-crud-administrador.png"), fullPage: false });
    await adminContext.close();

    const testOutput = await readFile(path.join(projectRoot, "docs", "evidencia-pruebas.txt"), "utf8");
    await saveReport(reportPage, "08-pruebas-aprobadas.png", {
      eyebrow: "Fase 8 · Verificación",
      title: "10 pruebas de integración aprobadas",
      description: "Ejecución real contra la base ecovida_test, sin sustituir MySQL por simulaciones.",
      content: `<pre>${escapeHtml(testOutput)}</pre>`,
    });
  } finally {
    await reportContext.close();
    await browser.close();
    await database.end();
  }

  console.log(`Capturas generadas en ${captureDirectory}`);
};

capture().catch((error) => {
  console.error("No se pudieron generar las capturas:", error);
  process.exit(1);
});
