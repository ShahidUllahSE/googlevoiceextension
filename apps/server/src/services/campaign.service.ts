import { v4 as uuid } from "uuid";
import {
  renderTemplate,
  type Campaign,
  type CampaignContactResult,
  type Contact,
} from "@gv/shared";
import { config } from "../config/env.js";
import { AppError } from "../middleware/error-handler.js";
import { templateService } from "./template.service.js";

interface CreateCampaignInput {
  name: string;
  templateId: string;
  templateBody?: string;
  contacts: Contact[];
  delayMs?: number;
}

export class CampaignService {
  private campaigns = new Map<string, Campaign>();

  list(): Campaign[] {
    return [...this.campaigns.values()].sort(
      (a, b) => b.createdAt.localeCompare(a.createdAt),
    );
  }

  getById(id: string): Campaign {
    const campaign = this.campaigns.get(id);
    if (!campaign) {
      throw new AppError(404, `Campaign not found: ${id}`);
    }
    return campaign;
  }

  create(input: CreateCampaignInput): Campaign {
    const template = templateService.getById(input.templateId);
    const now = new Date().toISOString();

    const results: CampaignContactResult[] = input.contacts.map((contact) => ({
      contactId: contact.id,
      number: contact.number,
      status: "pending",
    }));

    const campaign: Campaign = {
      id: uuid(),
      name: input.name.trim() || `Campaign ${now.slice(0, 10)}`,
      templateId: template.id,
      templateBody: input.templateBody?.trim() || template.body,
      contacts: input.contacts,
      delayMs: input.delayMs ?? config.defaultDelayMs,
      status: "idle",
      currentIndex: 0,
      results,
      createdAt: now,
      updatedAt: now,
    };

    this.campaigns.set(campaign.id, campaign);
    return campaign;
  }

  start(id: string): Campaign {
    const campaign = this.getById(id);
    if (campaign.status === "running") {
      return campaign;
    }

    const updated: Campaign = {
      ...campaign,
      status: "running",
      startedAt: campaign.startedAt ?? new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    this.campaigns.set(id, updated);
    return updated;
  }

  pause(id: string): Campaign {
    const campaign = this.getById(id);
    const updated: Campaign = {
      ...campaign,
      status: "paused",
      updatedAt: new Date().toISOString(),
    };
    this.campaigns.set(id, updated);
    return updated;
  }

  cancel(id: string): Campaign {
    const campaign = this.getById(id);
    const updated: Campaign = {
      ...campaign,
      status: "cancelled",
      updatedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };
    this.campaigns.set(id, updated);
    return updated;
  }

  getNextMessage(id: string): {
    done: boolean;
    contact?: Contact;
    message?: string;
    index?: number;
    total?: number;
    delayMs?: number;
  } {
    let campaign = this.getById(id);

    if (campaign.status === "idle") {
      campaign = this.start(id);
    }

    if (campaign.status === "completed" || campaign.status === "cancelled") {
      return { done: true, total: campaign.contacts.length };
    }

    if (campaign.status !== "running") {
      throw new AppError(400, `Campaign is ${campaign.status}.`);
    }

    const staleMs = 2 * 60 * 1000;
    const nowMs = Date.now();

    let pendingIndex = campaign.results.findIndex((result) => result.status === "pending");

    if (pendingIndex === -1) {
      pendingIndex = campaign.results.findIndex((result) => {
        if (result.status !== "sending" || !result.claimedAt) return false;
        return nowMs - new Date(result.claimedAt).getTime() > staleMs;
      });
    }

    if (pendingIndex === -1) {
      const inFlight = campaign.results.some((result) => result.status === "sending");
      if (inFlight) {
        throw new AppError(409, "Previous message is still sending. Retrying shortly.");
      }

      const completed: Campaign = {
        ...campaign,
        status: "completed",
        currentIndex: campaign.contacts.length,
        updatedAt: new Date().toISOString(),
        completedAt: new Date().toISOString(),
      };
      this.campaigns.set(id, completed);
      return { done: true, total: campaign.contacts.length };
    }

    const now = new Date().toISOString();
    const claimedResults = campaign.results.map((result, index) => {
      if (index !== pendingIndex) return result;
      return { ...result, status: "sending" as const, claimedAt: now };
    });

    const claimedCampaign: Campaign = {
      ...campaign,
      results: claimedResults,
      updatedAt: now,
    };
    this.campaigns.set(id, claimedCampaign);

    const contact = claimedCampaign.contacts[pendingIndex];
    const message = renderTemplate(claimedCampaign.templateBody, contact);

    return {
      done: false,
      contact,
      message,
      index: pendingIndex,
      total: claimedCampaign.contacts.length,
      delayMs: claimedCampaign.delayMs,
    };
  }

  markResult(
    id: string,
    contactId: string,
    status: "sent" | "failed" | "skipped",
    error?: string,
  ): Campaign {
    const campaign = this.getById(id);
    const now = new Date().toISOString();

    const target = campaign.results.find((result) => result.contactId === contactId);
    if (!target) {
      throw new AppError(404, `Contact result not found: ${contactId}`);
    }
    if (target.status !== "pending" && target.status !== "sending") {
      return campaign;
    }

    const results = campaign.results.map((result) => {
      if (result.contactId !== contactId) return result;
      return {
        ...result,
        status,
        error,
        sentAt: status === "sent" ? now : result.sentAt,
      };
    });

    const nextIndex = results.findIndex((result) => result.status === "pending");
    const updated: Campaign = {
      ...campaign,
      results,
      currentIndex: nextIndex === -1 ? campaign.contacts.length : nextIndex,
      status: nextIndex === -1 ? "completed" : campaign.status,
      updatedAt: now,
      completedAt: nextIndex === -1 ? now : campaign.completedAt,
    };

    this.campaigns.set(id, updated);
    return updated;
  }
}

export const campaignService = new CampaignService();
