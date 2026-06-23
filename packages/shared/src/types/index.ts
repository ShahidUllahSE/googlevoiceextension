export interface Contact {
  id: string;
  name: string;
  number: string;
  designation?: string;
  email?: string;
  company?: string;
  notes?: string;
  extra: Record<string, string>;
}

export interface MessageTemplate {
  id: string;
  name: string;
  body: string;
  createdAt: string;
  updatedAt: string;
}

export type CampaignStatus =
  | "idle"
  | "running"
  | "paused"
  | "completed"
  | "failed"
  | "cancelled";

export interface CampaignContactResult {
  contactId: string;
  number: string;
  status: "pending" | "sending" | "sent" | "failed" | "skipped";
  error?: string;
  sentAt?: string;
  claimedAt?: string;
}

export interface Campaign {
  id: string;
  name: string;
  templateId: string;
  templateBody: string;
  contacts: Contact[];
  delayMs: number;
  status: CampaignStatus;
  currentIndex: number;
  results: CampaignContactResult[];
  createdAt: string;
  updatedAt: string;
  startedAt?: string;
  completedAt?: string;
}

export interface CsvColumnMapping {
  name: string;
  number: string;
  designation?: string;
  email?: string;
  company?: string;
  notes?: string;
}

export interface ParsedCsvResult {
  headers: string[];
  contacts: Contact[];
  rowCount: number;
  errors: string[];
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
}

export const DEFAULT_DELAY_MS = 30_000;

export const DEFAULT_TEMPLATES: Omit<MessageTemplate, "id" | "createdAt" | "updatedAt">[] = [
  {
    name: "Introduction",
    body: "Hi {{name}}, this is a message from our team. Hope you're doing well!",
  },
  {
    name: "Follow-up",
    body: "Hello {{name}} ({{designation}}), just following up. Please let us know if you have questions.",
  },
];
