import cors from "cors";
import express from "express";
import { config } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { campaignsRouter } from "./routes/campaigns.routes.js";
import { csvRouter } from "./routes/csv.routes.js";
import { templatesRouter } from "./routes/templates.routes.js";

export function createApp() {
  const app = express();

  app.use(
    cors({
      origin: config.corsOrigin,
    }),
  );
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.get("/health", (_req, res) => {
    res.json({ success: true, status: "ok" });
  });

  app.use("/api/csv", csvRouter);
  app.use("/api/templates", templatesRouter);
  app.use("/api/campaigns", campaignsRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
