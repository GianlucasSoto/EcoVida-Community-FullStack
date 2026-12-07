import { createApp } from "./app.js";
import { config } from "./config.js";
import { checkDatabase, closeDatabase } from "./db.js";

const start = async () => {
  try {
    const database = await checkDatabase();
    const app = createApp();
    const server = app.listen(config.port, "127.0.0.1", () => {
      console.log(`EcoVida disponible en http://127.0.0.1:${config.port}`);
      console.log(`MySQL conectado: ${database.databaseName} (${database.version})`);
    });

    const shutdown = async (signal) => {
      console.log(`\n${signal}: cerrando EcoVida…`);
      server.close(async () => {
        await closeDatabase();
        process.exit(0);
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("No se pudo iniciar EcoVida. Verifica MySQL y ejecuta npm run db:init.");
    console.error(error.message);
    process.exit(1);
  }
};

start();

