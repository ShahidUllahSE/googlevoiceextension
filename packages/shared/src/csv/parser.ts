import type { Contact, CsvColumnMapping, ParsedCsvResult } from "../types/index.js";

function splitCsvLine(line: string): string[] {
  const values: string[] = [];
  let current = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    const next = line[i + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      values.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  values.push(current.trim());
  return values;
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, "_");
}

function createContactId(index: number, number: string, name: string): string {
  const digits = number.replace(/\D/g, "").slice(-8) || String(index);
  const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 20);
  return `contact-${index}-${digits}-${slug || index}`;
}

function getValue(row: Record<string, string>, key: string | undefined): string | undefined {
  if (!key) return undefined;
  const value = row[key];
  return value?.trim() || undefined;
}

export function detectColumnMapping(headers: string[]): CsvColumnMapping {
  const normalized = headers.map((header) => ({
    original: header,
    key: normalizeHeader(header),
  }));

  const find = (...candidates: string[]) =>
    normalized.find((header) => candidates.includes(header.key))?.original;

  return {
    name: find("name", "full_name", "contact_name", "first_name") ?? headers[0] ?? "name",
    number: find("number", "phone", "phone_number", "mobile", "tel") ?? headers[1] ?? "number",
    designation: find("designation", "title", "role", "position"),
    email: find("email", "email_address"),
    company: find("company", "organization", "org"),
    notes: find("notes", "comment", "remarks"),
  };
}

export function parseCsv(
  csvText: string,
  mapping?: Partial<CsvColumnMapping>,
): ParsedCsvResult {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const errors: string[] = [];

  if (lines.length < 2) {
    return {
      headers: [],
      contacts: [],
      rowCount: 0,
      errors: ["CSV must include a header row and at least one data row."],
    };
  }

  const headers = splitCsvLine(lines[0]);
  const autoMapping = detectColumnMapping(headers);
  const resolvedMapping: CsvColumnMapping = { ...autoMapping, ...mapping };

  const contacts: Contact[] = [];

  for (let i = 1; i < lines.length; i += 1) {
    const values = splitCsvLine(lines[i]);
    if (values.every((value) => !value)) continue;

    const row: Record<string, string> = {};
    headers.forEach((header, index) => {
      row[header] = values[index] ?? "";
    });

    const name = getValue(row, resolvedMapping.name);
    const number = getValue(row, resolvedMapping.number);

    if (!name || !number) {
      errors.push(`Row ${i + 1}: missing name or number.`);
      continue;
    }

    const mappedKeys = new Set(
      Object.values(resolvedMapping).filter((value): value is string => Boolean(value)),
    );

    const extra: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      if (!mappedKeys.has(key) && value.trim()) {
        extra[normalizeHeader(key)] = value.trim();
      }
    }

    contacts.push({
      id: createContactId(i, number, name),
      name,
      number,
      designation: getValue(row, resolvedMapping.designation),
      email: getValue(row, resolvedMapping.email),
      company: getValue(row, resolvedMapping.company),
      notes: getValue(row, resolvedMapping.notes),
      extra,
    });
  }

  return {
    headers,
    contacts,
    rowCount: contacts.length,
    errors,
  };
}
