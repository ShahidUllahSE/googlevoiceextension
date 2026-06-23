import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "../../..");

dotenv.config({ path: path.join(rootDir, ".env") });

export const config = {
  port: Number(process.env.PORT ?? 3001),
  host: process.env.HOST ?? "127.0.0.1",
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  uploadDir: path.resolve(rootDir, process.env.UPLOAD_DIR ?? "uploads"),
  defaultDelayMs: Number(process.env.DEFAULT_DELAY_MS ?? 30_000),
  maxCsvRows: Number(process.env.MAX_CSV_ROWS ?? 1000),
};
