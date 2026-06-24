import type { Contact } from "@gv/shared";
import { apiRequestDirect } from "../shared/api.js";
import {
  GOOGLE_VOICE_URL,
  STORAGE_KEYS,
} from "../shared/constants.js";
import type { CampaignProgress, ExtensionMessage } from "../shared/messaging.js";
import { sendTabMessage } from "../shared/messaging.js";

const CAMPAIGN_ALARM = "gv-campaign-tick";

interface NextMessagePayload {
  done: boolean;
  contact?: Contact;
  message?: string;
  index?: number;
  total?: number;
  delayMs?: number;
}

interface CampaignRunnerState {
  campaignId: string;
  tabId: number;
  status: "running" | "paused" | "cancelled";
}

let isProcessing = false;
let stepRunning = false;

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function waitForTabLoad(tabId: number): Promise<void> {
  return new Promise((resolve) => {
    const listener = (
      updatedTabId: number,
      info: chrome.tabs.TabChangeInfo,
    ) => {
      if (updatedTabId === tabId && info.status === "complete") {
        chrome.tabs.onUpdated.removeListener(listener);
        resolve();
      }
    };
    chrome.tabs.onUpdated.addListener(listener);
  });
}

async function getGoogleVoiceTab(): Promise<chrome.tabs.Tab> {
  const existing = await chrome.tabs.query({ url: "https://voice.google.com/*" });

  if (!existing[0]?.id) {
    const tab = await chrome.tabs.create({ url: GOOGLE_VOICE_URL, active: false });
    await waitForTabLoad(tab.id!);
    await wait(6000);
    return tab;
  }

  const tab = existing[0];

  const ping = await pingContentScript(tab.id!);
  if (!ping.url?.includes("/messages")) {
    await chrome.tabs.update(tab.id!, { url: GOOGLE_VOICE_URL, active: false });
    await waitForTabLoad(tab.id!);
    await wait(6000);
  }

  return tab;
}

async function injectPageBridge(tabId: number): Promise<void> {
  const manifest = chrome.runtime.getManifest();
  const mainEntry = manifest.content_scripts?.find(
    (entry) => entry.world === "MAIN" && entry.js?.[0],
  );
  const file = mainEntry?.js?.[0];
  if (!file) return;

  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: [file],
      world: "MAIN",
    });
    await wait(1500);
  } catch (error) {
    console.warn("[GV Extension] executeScript page bridge failed:", error);
  }
}

async function prepareMessagesTab(tabId: number): Promise<void> {
  await ensureContentScript(tabId, false);

  let ping = await pingContentScript(tabId);
  if (!ping.pageBridge) {
    await injectPageBridge(tabId);
  }

  let prepared = await sendTabMessage<{ success?: boolean; error?: string }>(
    tabId,
    { type: "PREPARE_MESSAGES" },
  );

  if (!prepared?.success) {
    await injectPageBridge(tabId);
    await wait(2000);
    prepared = await sendTabMessage<{ success?: boolean; error?: string }>(
      tabId,
      { type: "PREPARE_MESSAGES" },
    );
  }

  if (!prepared?.success) {
    throw new Error(
      prepared?.error ??
        "Could not prepare Google Voice Messages. Open Messages tab manually first.",
    );
  }

  await wait(2000);
}

async function broadcastProgress(progress: CampaignProgress): Promise<void> {
  const message: ExtensionMessage = {
    type: "CAMPAIGN_PROGRESS",
    payload: progress,
  };
  await chrome.runtime.sendMessage(message).catch(() => undefined);
}

async function pingContentScript(
  tabId: number,
): Promise<{ ready: boolean; url?: string; pageBridge?: boolean }> {
  try {
    return await sendTabMessage<{ ready: boolean; url?: string }>(tabId, {
      type: "PING",
    });
  } catch {
    return { ready: false };
  }
}

async function ensureContentScript(tabId: number, allowReload = true): Promise<void> {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const ping = await pingContentScript(tabId);
    if (ping.ready) return;

    if (allowReload && attempt === 5) {
      await chrome.tabs.reload(tabId);
      await waitForTabLoad(tabId);
      await wait(4000);
    } else {
      await wait(1000);
    }
  }

  throw new Error(
    "Extension is not connected to Google Voice. Refresh voice.google.com, then try again.",
  );
}

async function getRunnerState(): Promise<CampaignRunnerState | null> {
  const stored = await chrome.storage.local.get("gv_campaignRunner");
  return (stored.gv_campaignRunner as CampaignRunnerState | undefined) ?? null;
}

async function clearRunnerState(): Promise<void> {
  await chrome.alarms.clear(CAMPAIGN_ALARM);
  await chrome.storage.local.remove(["gv_campaignRunner", STORAGE_KEYS.activeCampaignId]);
}

async function scheduleNextStep(delayMs: number): Promise<void> {
  await chrome.alarms.create(CAMPAIGN_ALARM, {
    when: Date.now() + delayMs,
  });
}

async function runCampaignStep(): Promise<void> {
  if (stepRunning) return;

  const state = await getRunnerState();
  if (!state || state.status !== "running") return;

  stepRunning = true;
  const { campaignId, tabId } = state;

  try {
    await ensureContentScript(tabId, false);

    let next: NextMessagePayload;
    try {
      next = await apiRequestDirect<NextMessagePayload>(`/api/campaigns/${campaignId}/next`);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("still sending")) {
        await scheduleNextStep(5000);
        return;
      }
      throw error;
    }

    if (next.done) {
      await broadcastProgress({
        campaignId,
        status: "completed",
        current: next.total ?? 0,
        total: next.total ?? 0,
        lastStep: "All messages processed — check Google Voice to confirm",
      });
      await clearRunnerState();
      isProcessing = false;
      return;
    }

    const { contact, message, index = 0, total = 0, delayMs = 30_000 } = next;
    if (!contact || !message) {
      throw new Error("Invalid next message payload from server.");
    }

    await broadcastProgress({
      campaignId,
      status: "running",
      current: index + 1,
      total,
      lastContact: `${contact.name} (${contact.number})`,
      lastStep: `Sending ${index + 1} of ${total}…`,
    });

    // Keep user on dashboard — Google Voice runs in a background tab.

    const stored = await chrome.storage.local.get("gv_assistMode");
    const assistMode = stored.gv_assistMode === true;

    if (assistMode) {
      await chrome.tabs.update(tabId, { active: true });
      await broadcastProgress({
        campaignId,
        status: "running",
        current: index + 1,
        total,
        lastContact: `${contact.name} (${contact.number})`,
        lastStep: "Message filled — click Send in Google Voice tab",
      });
    }

    try {
      const result = await sendTabMessage<{ success: boolean; error?: string }>(
        tabId,
        {
          type: "SEND_SMS",
          number: contact.number,
          message,
          name: contact.name,
          assistMode,
        },
      );

      if (!result?.success) {
        throw new Error(result?.error ?? "Failed to send SMS.");
      }

      await apiRequestDirect(`/api/campaigns/${campaignId}/result`, {
        method: "POST",
        body: JSON.stringify({
          contactId: contact.id,
          status: "sent",
        }),
      });

      await broadcastProgress({
        campaignId,
        status: "running",
        current: index + 1,
        total,
        lastContact: contact.name,
        lastStep: "Message sent",
      });
    } catch (error) {
      const sendError =
        error instanceof Error ? error.message : "Unknown send error";

      await apiRequestDirect(`/api/campaigns/${campaignId}/result`, {
        method: "POST",
        body: JSON.stringify({
          contactId: contact.id,
          status: "failed",
          error: sendError,
        }),
      });

      await broadcastProgress({
        campaignId,
        status: "running",
        current: index + 1,
        total,
        lastContact: contact.name,
        lastError: sendError,
      });
    }

    const refreshed = await getRunnerState();
    if (!refreshed || refreshed.status !== "running" || refreshed.campaignId !== campaignId) {
      isProcessing = false;
      return;
    }

    await scheduleNextStep(delayMs);
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Campaign failed";

    const current = await getRunnerState();
    if (current?.campaignId !== campaignId) {
      return;
    }

    await broadcastProgress({
      campaignId,
      status: "failed",
      current: 0,
      total: 0,
      lastError: errorMessage,
    });

    await clearRunnerState();
    isProcessing = false;
  } finally {
    stepRunning = false;
  }
}

async function startCampaign(campaignId: string): Promise<void> {
  if (isProcessing) {
    throw new Error("A campaign is already running.");
  }

  isProcessing = true;

  try {
    await clearRunnerState();
    await apiRequestDirect(`/api/campaigns/${campaignId}/start`, { method: "POST" });

    const tab = await getGoogleVoiceTab();
    if (!tab.id) {
      throw new Error("Could not open Google Voice tab.");
    }

    await chrome.storage.local.set({
      [STORAGE_KEYS.activeCampaignId]: campaignId,
      gv_campaignRunner: {
        campaignId,
        tabId: tab.id,
        status: "running",
      } satisfies CampaignRunnerState,
    });

    await prepareMessagesTab(tab.id);

    const info = await apiRequestDirect<{ contacts: { length: number } }>(
      `/api/campaigns/${campaignId}`,
    );

    await broadcastProgress({
      campaignId,
      status: "running",
      current: 0,
      total: info.contacts.length,
      lastStep: `Processing ${info.contacts.length} contacts from CSV…`,
    });

    await runCampaignStep();
  } catch (error) {
    isProcessing = false;
    await clearRunnerState();
    throw error;
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === CAMPAIGN_ALARM) {
    void runCampaignStep();
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message.type) {
        case "PING":
          sendResponse({ success: true });
          break;

        case "GET_STATUS":
          sendResponse({
            isProcessing,
            activeCampaignId: (await chrome.storage.local.get(STORAGE_KEYS.activeCampaignId))
              .gv_activeCampaignId,
          });
          break;

        case "START_CAMPAIGN": {
          await startCampaign(message.campaignId);
          sendResponse({ success: true });
          break;
        }

        case "PAUSE_CAMPAIGN": {
          const state = await getRunnerState();
          if (state) {
            await chrome.storage.local.set({
              gv_campaignRunner: { ...state, status: "paused" },
            });
          }
          await chrome.alarms.clear(CAMPAIGN_ALARM);
          isProcessing = false;
          sendResponse({ success: true });
          break;
        }

        case "CANCEL_CAMPAIGN": {
          const state = await getRunnerState();
          if (state) {
            await apiRequestDirect(`/api/campaigns/${state.campaignId}/cancel`, {
              method: "POST",
            });
          }
          await clearRunnerState();
          isProcessing = false;
          sendResponse({ success: true });
          break;
        }

        case "API_HEALTH": {
          const url = message.url.replace(/\/$/, "");
          const response = await fetch(`${url}/health`);
          if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
          }
          sendResponse({ success: true, data: await response.json() });
          break;
        }

        case "API_REQUEST": {
          const data = await apiRequestDirect(message.path, {
            method: message.method ?? "GET",
            body: message.body,
          });
          sendResponse({ success: true, data });
          break;
        }

        case "API_PARSE_CSV": {
          const data = await apiRequestDirect("/api/csv/parse", {
            method: "POST",
            body: JSON.stringify({ csvText: message.csvText }),
          });
          sendResponse({ success: true, data });
          break;
        }

        default:
          break;
      }
    } catch (error) {
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : "Background error",
      });
    }
  })();

  return true;
});
