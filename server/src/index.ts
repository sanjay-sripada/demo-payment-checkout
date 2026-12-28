import cors from "cors";
import express from "express";
import { apiRouter, errorHandler } from "./merchant-api/routes.js";

const app = express();
const PORT = process.env.PORT ? Number(process.env.PORT) : 3001;

app.use(cors());
app.use(express.json({ limit: "32kb" }));
app.use("/api", apiRouter);
app.use(errorHandler);

if (!process.env.VITEST) {
  app.listen(PORT, () => {
    console.log(`Merchant API listening on http://localhost:${PORT}`);
  });
}

export { app };