import { v4 as uuid } from "uuid";
import {
  DEFAULT_TEMPLATES,
  type MessageTemplate,
} from "@gv/shared";
import { AppError } from "../middleware/error-handler.js";

export class TemplateService {
  private templates = new Map<string, MessageTemplate>();

  constructor() {
    const now = new Date().toISOString();
    for (const template of DEFAULT_TEMPLATES) {
      const id = uuid();
      this.templates.set(id, {
        id,
        ...template,
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  list(): MessageTemplate[] {
    return [...this.templates.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }

  getById(id: string): MessageTemplate {
    const template = this.templates.get(id);
    if (!template) {
      throw new AppError(404, `Template not found: ${id}`);
    }
    return template;
  }

  create(input: { name: string; body: string }): MessageTemplate {
    const now = new Date().toISOString();
    const template: MessageTemplate = {
      id: uuid(),
      name: input.name.trim(),
      body: input.body,
      createdAt: now,
      updatedAt: now,
    };
    this.templates.set(template.id, template);
    return template;
  }

  update(id: string, input: Partial<{ name: string; body: string }>): MessageTemplate {
    const existing = this.getById(id);
    const updated: MessageTemplate = {
      ...existing,
      name: input.name?.trim() || existing.name,
      body: input.body ?? existing.body,
      updatedAt: new Date().toISOString(),
    };
    this.templates.set(id, updated);
    return updated;
  }

  delete(id: string): void {
    if (!this.templates.delete(id)) {
      throw new AppError(404, `Template not found: ${id}`);
    }
  }
}

export const templateService = new TemplateService();
