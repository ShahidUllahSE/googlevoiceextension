import { Router } from "express";
import type { ApiResponse, Campaign, Contact } from "@gv/shared";
import { AppError } from "../middleware/error-handler.js";
import { campaignService } from "../services/campaign.service.js";

export const campaignsRouter = Router();

campaignsRouter.get("/", (_req, res) => {
  const response: ApiResponse<Campaign[]> = {
    success: true,
    data: campaignService.list(),
  };
  res.json(response);
});

campaignsRouter.get("/:id", (req, res, next) => {
  try {
    const response: ApiResponse<Campaign> = {
      success: true,
      data: campaignService.getById(req.params.id),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});

campaignsRouter.post("/", (req, res, next) => {
  try {
    const { name, templateId, templateBody, contacts, delayMs } = req.body as {
      name?: string;
      templateId?: string;
      templateBody?: string;
      contacts?: Contact[];
      delayMs?: number;
    };

    if (!templateId) {
      throw new AppError(400, "templateId is required.");
    }
    if (!contacts?.length) {
      throw new AppError(400, "contacts array is required.");
    }

    const response: ApiResponse<Campaign> = {
      success: true,
      data: campaignService.create({
        name: name ?? "",
        templateId,
        templateBody,
        contacts,
        delayMs,
      }),
    };
    res.status(201).json(response);
  } catch (error) {
    next(error);
  }
});

campaignsRouter.post("/:id/start", (req, res, next) => {
  try {
    const response: ApiResponse<Campaign> = {
      success: true,
      data: campaignService.start(req.params.id),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});

campaignsRouter.post("/:id/pause", (req, res, next) => {
  try {
    const response: ApiResponse<Campaign> = {
      success: true,
      data: campaignService.pause(req.params.id),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});

campaignsRouter.post("/:id/cancel", (req, res, next) => {
  try {
    const response: ApiResponse<Campaign> = {
      success: true,
      data: campaignService.cancel(req.params.id),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});

campaignsRouter.get("/:id/next", (req, res, next) => {
  try {
    const response: ApiResponse<ReturnType<typeof campaignService.getNextMessage>> = {
      success: true,
      data: campaignService.getNextMessage(req.params.id),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});

campaignsRouter.post("/:id/result", (req, res, next) => {
  try {
    const { contactId, status, error } = req.body as {
      contactId?: string;
      status?: "sent" | "failed" | "skipped";
      error?: string;
    };

    if (!contactId || !status) {
      throw new AppError(400, "contactId and status are required.");
    }

    const response: ApiResponse<Campaign> = {
      success: true,
      data: campaignService.markResult(req.params.id, contactId, status, error),
    };
    res.json(response);
  } catch (error) {
    next(error);
  }
});
