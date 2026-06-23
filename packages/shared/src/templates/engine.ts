import type { Contact } from "../types/index.js";

const PLACEHOLDER_PATTERN = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

function contactToVariables(contact: Contact): Record<string, string> {
  return {
    name: contact.name,
    number: contact.number,
    designation: contact.designation ?? "",
    email: contact.email ?? "",
    company: contact.company ?? "",
    notes: contact.notes ?? "",
    ...contact.extra,
  };
}

export function renderTemplate(template: string, contact: Contact): string {
  const variables = contactToVariables(contact);

  return template.replace(PLACEHOLDER_PATTERN, (_, key: string) => {
    const normalizedKey = key.toLowerCase();
    return variables[normalizedKey] ?? "";
  });
}

export function extractPlaceholders(template: string): string[] {
  const placeholders = new Set<string>();
  let match: RegExpExecArray | null;

  const pattern = new RegExp(PLACEHOLDER_PATTERN.source, "g");
  while ((match = pattern.exec(template)) !== null) {
    placeholders.add(match[1].toLowerCase());
  }

  return [...placeholders];
}
