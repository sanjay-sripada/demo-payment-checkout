import cors from "cors";
import express from "express";
import { createDocsRouter } from "./merchant-api/docs.js";
import { apiRouter, errorHandler } from "./merchant-api/routes.js";
import { corsOrigins } from "./shared/config.js";

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;

app.use(
  cors({
    origin: corsOrigins(),
  }),
);
app.use(express.json({ limit: "32kb" }));
app.use("/api", createDocsRouter());
app.use("/api", apiRouter);
app.use(errorHandler);

if (!process.env.VITEST) {
  app.listen(PORT, () => {
    console.log(`Merchant API listening on http://localhost:${PORT}`);
  });
}

export { app };