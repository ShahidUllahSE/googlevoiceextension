import { Router } from "express";
import type { ApiResponse, MessageTemplate } from "@gv/shared";
import { AppError } from "../middleware/error-handler.js";
import { templateService } from "../services/template.service.js";

export const templatesRouter = Router();

templatesRouter.get("/", (_req, res) => {
  const response: ApiResponse<MessageTemplate[]> = {
    success: true,
    data: templateService.list(),
  };
  res.json(response);
});

templatesRouter.get("/:id", (req, res, next) => {
  try {
    const response: ApiResponse<MessageTemplate> = {
      success: true,
      data: templateService.getById(req.params.id),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});

templatesRouter.post("/", (req, res, next) => {
  try {
    const { name, body } = req.body as { name?: string; body?: string };
    if (!name?.trim() || !body?.trim()) {
      throw new AppError(400, "name and body are required.");
    }

    const response: ApiResponse<MessageTemplate> = {
      success: true,
      data: templateService.create({ name, body }),
    };
    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
});

templatesRouter.put("/:id", (req, res, next) => {
  try {
    const { name, body } = req.body as { name?: string; body?: string };
    const response: ApiResponse<MessageTemplate> = {
      success: true,
      data: templateService.update(req.params.id, { name, body }),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});

templatesRouter.delete("/:id", (req, res, next) => {
  try {
    templateService.delete(req.params.id);
    res.status(204).send();
  } catch (error) {
    next(error);
  }
});
