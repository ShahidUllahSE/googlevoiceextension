import { renderTemplate, type Contact, type MessageTemplate } from "@gv/shared";
import { apiRequest, fetchServerHealth, uploadCsvFile } from "../shared/api.js";
import { API_BASE_URL, GOOGLE_VOICE_URL } from "../shared/constants.js";
import type { CampaignProgress } from "../shared/messaging.js";
import { sendRuntimeMessage } from "../shared/messaging.js";

interface ParsedCsvData {
  headers: string[];
  contacts: Contact[];
  rowCount: number;
  errors: string[];
}

let contacts: Contact[] = [];
let templates: MessageTemplate[] = [];

const sections = document.querySelectorAll<HTMLElement>(".panel");
const navButtons = document.querySelectorAll<HTMLButtonElement>(".nav-btn");

const csvFileInput = document.getElementById("csv-file") as HTMLInputElement;
const uploadZone = document.getElementById("upload-zone")!;
const browseCsvBtn = document.getElementById("browse-csv")!;
const csvSummary = document.getElementById("csv-summary")!;
const previewWrap = document.getElementById("preview-wrap")!;
const previewTable = document.getElementById("preview-table")!;

const templateSelect = document.getElementById("template-select") as HTMLSelectElement;
const campaignNameInput = document.getElementById("campaign-name") as HTMLInputElement;
const delaySecondsInput = document.getElementById("delay-seconds") as HTMLInputElement;
const templateBody = document.getElementById("template-body") as HTMLTextAreaElement;
const messagePreview = document.getElementById("message-preview")!;

const campaignStatus = document.getElementById("campaign-status")!;
const campaignProgress = document.getElementById("campaign-progress")!;
const lastContact = document.getElementById("last-contact")!;
const lastStep = document.getElementById("last-step")!;
const lastError = document.getElementById("last-error")!;

const serverUrlInput = document.getElementById("server-url") as HTMLInputElement;

function showSection(sectionId: string): void {
  sections.forEach((section) => {
    section.classList.toggle("active", section.id === `section-${sectionId}`);
  });
  navButtons.forEach((button) => {
    button.classList.toggle("active", button.dataset.section === sectionId);
  });
}

navButtons.forEach((button) => {
  button.addEventListener("click", () => {
    const section = button.dataset.section;
    if (section) showSection(section);
  });
});

function updatePreview(): void {
  if (!contacts.length || !templateBody.value.trim()) {
    messagePreview.textContent = "Upload CSV and enter a template to preview.";
    return;
  }
  messagePreview.textContent = renderTemplate(templateBody.value, contacts[0]);
}

function renderContactsPreview(): void {
  if (!contacts.length) {
    previewWrap.classList.add("hidden");
    return;
  }

  const thead = previewTable.querySelector("thead")!;
  const tbody = previewTable.querySelector("tbody")!;
  thead.innerHTML = "";
  tbody.innerHTML = "";

  const headers = ["name", "number", "designation", "email", "company"];
  const headRow = document.createElement("tr");
  headers.forEach((header) => {
    const th = document.createElement("th");
    th.textContent = header;
    headRow.appendChild(th);
  });
  thead.appendChild(headRow);

  contacts.slice(0, 10).forEach((contact) => {
    const row = document.createElement("tr");
    const values: Record<string, string | undefined> = {
      name: contact.name,
      number: contact.number,
      designation: contact.designation,
      email: contact.email,
      company: contact.company,
    };
    headers.forEach((header) => {
      const td = document.createElement("td");
      td.textContent = values[header] ?? "—";
      row.appendChild(td);
    });
    tbody.appendChild(row);
  });

  previewWrap.classList.remove("hidden");
}

async function handleCsvFile(file: File): Promise<void> {
  const result = (await uploadCsvFile(file)) as ParsedCsvData;
  contacts = result.contacts;

  csvSummary.classList.remove("hidden");
  csvSummary.textContent = `Loaded ${result.rowCount} contacts.${
    result.errors.length ? ` Warnings: ${result.errors.join(" | ")}` : ""
  }`;

  renderContactsPreview();
  updatePreview();
}

browseCsvBtn.addEventListener("click", () => csvFileInput.click());

csvFileInput.addEventListener("change", () => {
  const file = csvFileInput.files?.[0];
  if (file) void handleCsvFile(file);
});

uploadZone.addEventListener("dragover", (event) => {
  event.preventDefault();
  uploadZone.classList.add("dragover");
});

uploadZone.addEventListener("dragleave", () => {
  uploadZone.classList.remove("dragover");
});

uploadZone.addEventListener("drop", (event) => {
  event.preventDefault();
  uploadZone.classList.remove("dragover");
  const file = event.dataTransfer?.files?.[0];
  if (file) void handleCsvFile(file);
});

uploadZone.addEventListener("click", () => csvFileInput.click());

async function loadTemplates(): Promise<void> {
  templates = await apiRequest<MessageTemplate[]>("/api/templates");
  templateSelect.innerHTML = "";

  templates.forEach((template) => {
    const option = document.createElement("option");
    option.value = template.id;
    option.textContent = template.name;
    templateSelect.appendChild(option);
  });

  if (templates[0]) {
    templateBody.value = templates[0].body;
    updatePreview();
  }
}

templateSelect.addEventListener("change", () => {
  const selected = templates.find((template) => template.id === templateSelect.value);
  if (selected) {
    templateBody.value = selected.body;
    updatePreview();
  }
});

templateBody.addEventListener("input", updatePreview);

document.getElementById("save-template")!.addEventListener("click", async () => {
  const name = prompt("Template name:");
  if (!name?.trim()) return;

  const created = await apiRequest<MessageTemplate>("/api/templates", {
    method: "POST",
    body: JSON.stringify({ name, body: templateBody.value }),
  });

  templates.push(created);
  const option = document.createElement("option");
  option.value = created.id;
  option.textContent = created.name;
  templateSelect.appendChild(option);
  templateSelect.value = created.id;
});

document.getElementById("start-campaign")!.addEventListener("click", async () => {
  if (!contacts.length) {
    alert("Upload a CSV first.");
    showSection("upload");
    return;
  }

  const templateId = templateSelect.value;
  if (!templateId) {
    alert("Select a template.");
    showSection("template");
    return;
  }

  const startBtn = document.getElementById("start-campaign") as HTMLButtonElement;
  const status = await sendRuntimeMessage<{ isProcessing?: boolean }>({ type: "GET_STATUS" });
  if (status?.isProcessing) {
    alert("A campaign is already running. Pause or cancel it first.");
    return;
  }

  if (
    campaignStatus.textContent === "completed" &&
    !confirm(`Start again? This will send ${contacts.length} messages from your CSV.`)
  ) {
    return;
  }

  startBtn.disabled = true;

  try {
    const delayMs = Number(delaySecondsInput.value) * 1000;
    const campaign = await apiRequest<{ id: string; contacts: Contact[] }>("/api/campaigns", {
      method: "POST",
      body: JSON.stringify({
        name: campaignNameInput.value,
        templateId,
        templateBody: templateBody.value,
        contacts,
        delayMs,
      }),
    });

    await apiRequest(`/api/campaigns/${campaign.id}/start`, { method: "POST" });

    await chrome.storage.local.set({
      gv_assistMode: (document.getElementById("assist-mode") as HTMLInputElement).checked,
    });

    const result = await sendRuntimeMessage<{ success?: boolean; error?: string }>({
      type: "START_CAMPAIGN",
      campaignId: campaign.id,
    });

    if (result?.success === false) {
      throw new Error(result.error ?? "Failed to start campaign.");
    }

    campaignStatus.textContent = "Running";
    campaignProgress.textContent = `0 / ${campaign.contacts.length}`;
    lastError.textContent = "—";
    lastStep.textContent = `Queued ${campaign.contacts.length} contacts from CSV…`;
    showSection("campaign");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Failed to start campaign.";
    campaignStatus.textContent = "Failed";
    lastError.textContent = message;
    alert(message);
    showSection("campaign");
  } finally {
    startBtn.disabled = false;
  }
});

document.getElementById("pause-campaign")!.addEventListener("click", async () => {
  await sendRuntimeMessage({ type: "PAUSE_CAMPAIGN" });
  campaignStatus.textContent = "Paused";
});

document.getElementById("cancel-campaign")!.addEventListener("click", async () => {
  await sendRuntimeMessage({ type: "CANCEL_CAMPAIGN" });
  campaignStatus.textContent = "Cancelled";
});

document.getElementById("open-google-voice")!.addEventListener("click", () => {
  chrome.tabs.create({ url: GOOGLE_VOICE_URL });
});

document.getElementById("test-server")!.addEventListener("click", async () => {
  const url = serverUrlInput.value.trim();
  if (!url) {
    alert("Enter your API server URL first (e.g. http://66.154.118.43:8090)");
    return;
  }

  try {
    await chrome.storage.local.set({ gv_serverUrl: url });
    await fetchServerHealth(url);
    await loadTemplates();
    csvSummary.classList.remove("hidden");
    csvSummary.textContent = `Connected to ${url}`;
    alert("Server connection OK");
  } catch (error) {
    const message = error instanceof Error ? error.message : "Connection failed";
    alert(`Could not reach server: ${message}\n\nCheck URL, VPS firewall (port 8090), and reload the extension.`);
  }
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "CAMPAIGN_PROGRESS") return;
  const progress = message.payload as CampaignProgress;

  campaignStatus.textContent = progress.status;
  campaignProgress.textContent = `${progress.current} / ${progress.total}`;
  lastContact.textContent = progress.lastContact ?? "—";
  if (progress.lastStep) lastStep.textContent = progress.lastStep;
  lastError.textContent = progress.lastError ?? "—";

  const startBtn = document.getElementById("start-campaign") as HTMLButtonElement;
  startBtn.disabled = progress.status === "running";
});

async function init(): Promise<void> {
  const stored = await chrome.storage.local.get("gv_serverUrl");
  let serverUrl = (stored.gv_serverUrl as string | undefined) ?? API_BASE_URL;
  if (serverUrl.includes("127.0.0.1") || serverUrl.includes("localhost:3001")) {
    serverUrl = API_BASE_URL;
    await chrome.storage.local.set({ gv_serverUrl: serverUrl });
  }
  serverUrlInput.value = serverUrl;

  try {
    await loadTemplates();
  } catch (error) {
    csvSummary.classList.remove("hidden");
    const server = serverUrlInput.value.trim() || API_BASE_URL;
    csvSummary.textContent =
      error instanceof Error
        ? `Server not reachable at ${server}: ${error.message}. Set your VPS URL in the sidebar and click Test Connection.`
        : "Server not reachable. Set API Server URL and click Test Connection.";
  }
}

void init();
