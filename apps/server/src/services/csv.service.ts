import fs from "node:fs/promises";
import { parseCsv } from "@gv/shared";
import type { ParsedCsvResult } from "@gv/shared";
import { config } from "../config/env.js";
import { AppError } from "../middleware/error-handler.js";

export class CsvService {
  async parseFile(filePath: string): Promise<ParsedCsvResult> {
    const content = await fs.readFile(filePath, "utf-8");
    const result = parseCsv(content);

    if (result.contacts.length === 0) {
      throw new AppError(400, "No valid contacts found in CSV file.");
    }

    if (result.contacts.length > config.maxCsvRows) {
      throw new AppError(
        400,
        `CSV exceeds maximum of ${config.maxCsvRows} contacts.`,
      );
    }

    return result;
  }

  async parseText(csvText: string): Promise<ParsedCsvResult> {
    const result = parseCsv(csvText);

    if (result.contacts.length === 0) {
      throw new AppError(400, "No valid contacts found in CSV text.");
    }

    if (result.contacts.length > config.maxCsvRows) {
      throw new AppError(
        400,
        `CSV exceeds maximum of ${config.maxCsvRows} contacts.`,
      );
    }

    return result;
  }
}

export const csvService = new CsvService();
