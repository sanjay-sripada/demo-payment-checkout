import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "express";
import swaggerUi from "swagger-ui-express";
import { parse as parseYaml } from "yaml";

const specDir = dirname(fileURLToPath(import.meta.url));
const specPath = join(specDir, "openapi.yaml");

function loadOpenApiSpec(): Record<string, unknown> {
  const raw = readFileSync(specPath, "utf8");
  return parseYaml(raw) as Record<string, unknown>;
}

export function createDocsRouter(): Router {
  const router = Router();
  const spec = loadOpenApiSpec();

  router.get("/openapi.json", (_req, res) => {
    res.json(spec);
  });

  router.get("/openapi.yaml", (_req, res) => {
    res.type("text/yaml").send(readFileSync(specPath, "utf8"));
  });

  router.use(
    "/docs",
    swaggerUi.serve,
    swaggerUi.setup(spec, {
      customSiteTitle: "AI Pay Merchant API",
      swaggerOptions: {
        persistAuthorization: true,
        tryItOutEnabled: true,
      },
    }),
  );

  return router;
}