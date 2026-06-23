import { Router } from "express";
import type { ApiResponse, ParsedCsvResult } from "@gv/shared";
import { uploadCsv } from "../middleware/upload.js";
import { AppError } from "../middleware/error-handler.js";
import { csvService } from "../services/csv.service.js";

export const csvRouter = Router();

csvRouter.post(
  "/upload",
  uploadCsv.single("file"),
  async (req, res, next) => {
    try {
      if (!req.file) {
        throw new AppError(400, "CSV file is required.");
      }

      const result = await csvService.parseFile(req.file.path);
      const response: ApiResponse<ParsedCsvResult> = {
        success: true,
        data: result,
      };
      res.json(response);
    } catch (error) {
      next(error);
    }
  },
);

csvRouter.post("/parse", async (req, res, next) => {
  try {
    const { csvText } = req.body as { csvText?: string };
    if (!csvText?.trim()) {
      throw new AppError(400, "csvText is required.");
    }

    const result = await csvService.parseText(csvText);
    const response: ApiResponse<ParsedCsvResult> = {
      success: true,
      data: result,
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});
