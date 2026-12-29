import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import cors from "cors";
import express from "express";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
if (!process.env.VITEST) {
  loadEnv({ path: resolve(repoRoot, ".env") });
}
import { merchantApiAuthMiddleware } from "./merchant-api/auth.js";
import { createDocsRouter } from "./merchant-api/docs.js";
import { apiRouter, errorHandler } from "./merchant-api/routes.js";
import { corsOrigins, merchantApiKey } from "./shared/config.js";

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;

app.use(
  cors({
    origin: corsOrigins(),
  }),
);
app.use(express.json({ limit: "32kb" }));
app.use("/api", merchantApiAuthMiddleware);
app.use("/api", createDocsRouter());
app.use("/api", apiRouter);
app.use(errorHandler);

if (!process.env.VITEST) {
  app.listen(PORT, () => {
    console.log(`Merchant API listening on http://localhost:${PORT}`);
    if (merchantApiKey()) {
      console.log("Merchant API auth: enabled (Bearer / X-Merchant-Api-Key)");
    }
  });
}

export { app };