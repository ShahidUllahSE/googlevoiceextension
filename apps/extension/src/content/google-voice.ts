import type { ExtensionMessage } from "../shared/messaging.js";

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function reportStep(step: string): void {
  chrome.runtime
    .sendMessage({
      type: "CAMPAIGN_PROGRESS",
      payload: {
        campaignId: "",
        status: "running",
        current: 0,
        total: 0,
        lastStep: step,
      },
    })
    .catch(() => undefined);
  console.info("[GV Extension]", step);
}

function onMessagesPage(): boolean {
  return window.location.pathname.includes("/messages");
}

function isBridgeReady(): boolean {
  return document.documentElement.getAttribute("data-gv-bridge") === "ready";
}

function getPageBridgeScriptUrl(): string | null {
  const entries = chrome.runtime.getManifest().content_scripts ?? [];
  for (const entry of entries) {
    if (entry.world === "MAIN" && entry.js?.[0]) {
      return chrome.runtime.getURL(entry.js[0]);
    }
  }
  return null;
}

async function pingPageBridge(): Promise<boolean> {
  const id = crypto.randomUUID();

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener("GV_EXT_RESPONSE", onResponse);
      resolve(false);
    }, 2500);

    const onResponse = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; result?: { pong?: boolean }; error?: string }>)
        .detail;
      if (detail.id !== id) return;
      window.removeEventListener("GV_EXT_RESPONSE", onResponse);
      window.clearTimeout(timeout);
      resolve(Boolean(detail.result?.pong) && !detail.error);
    };

    window.addEventListener("GV_EXT_RESPONSE", onResponse);
    window.dispatchEvent(
      new CustomEvent("GV_EXT_REQUEST", {
        detail: { id, action: "ping", payload: {} },
      }),
    );
  });
}

async function injectPageBridgeFallback(): Promise<void> {
  if (isBridgeReady()) return;

  const url = getPageBridgeScriptUrl();
  if (!url) {
    throw new Error("Page bridge script URL not found in extension manifest.");
  }

  if (document.querySelector('script[data-gv-page-bridge="true"]')) {
    await sleep(1500);
    return;
  }

  await new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.dataset.gvPageBridge = "true";
    script.src = url;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Could not inject page bridge into Google Voice."));
    (document.head || document.documentElement).appendChild(script);
  });

  await sleep(1000);
}

async function waitForPageBridge(): Promise<void> {
  for (let attempt = 0; attempt < 30; attempt += 1) {
    if (isBridgeReady()) return;
    if (await pingPageBridge()) return;

    if (attempt === 3 || attempt === 10 || attempt === 20) {
      try {
        await injectPageBridgeFallback();
      } catch (error) {
        console.warn("[GV Extension] Bridge inject attempt failed:", error);
      }
    }

    await sleep(500);
  }

  throw new Error(
    "Page bridge not loaded. Open voice.google.com/messages, refresh the page, reload the extension, then try again.",
  );
}

async function callPage<T>(
  action: string,
  payload: Record<string, unknown>,
  timeoutMs = 60_000,
): Promise<T> {
  await waitForPageBridge();

  const id = crypto.randomUUID();

  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      window.removeEventListener("GV_EXT_RESPONSE", onResponse);
      reject(new Error(`Google Voice page script timed out (${timeoutMs / 1000}s).`));
    }, timeoutMs);

    const onResponse = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; result?: T; error?: string }>).detail;
      if (detail.id !== id) return;
      window.removeEventListener("GV_EXT_RESPONSE", onResponse);
      window.clearTimeout(timeout);
      if (detail.error) reject(new Error(detail.error));
      else resolve(detail.result as T);
    };

    window.addEventListener("GV_EXT_RESPONSE", onResponse);
    window.dispatchEvent(
      new CustomEvent("GV_EXT_REQUEST", { detail: { id, action, payload } }),
    );
  });
}

async function ensureMessagesTab(): Promise<void> {
  if (onMessagesPage()) return;

  const messagesLink = document.querySelector<HTMLElement>('a[href*="/messages"]');
  if (messagesLink) {
    reportStep("Switching to Messages tab…");
    messagesLink.click();
    await sleep(3000);
  }

  if (!onMessagesPage()) {
    throw new Error(
      "Please open https://voice.google.com/u/0/messages manually, then try again.",
    );
  }
}

async function sendSms(
  number: string,
  message: string,
  name: string | undefined,
  assistMode: boolean,
): Promise<void> {
  reportStep("Preparing Google Voice Messages…");
  await ensureMessagesTab();
  await waitForPageBridge();

  if (assistMode) {
    reportStep("Filling message — click Send in Google Voice tab…");
  } else {
    reportStep("Sending SMS via page script…");
  }

  window.addEventListener(
    "GV_EXT_ASSIST",
    () => {
      reportStep("Message ready — click Send in Google Voice tab now (waiting 90s)…");
    },
    { once: true },
  );

  const timeoutMs = assistMode ? 120_000 : 60_000;
  await callPage<{ sent: boolean }>(
    "sendSms",
    { number, message, name, assistMode },
    timeoutMs,
  );
  reportStep("SMS verified in chat.");
}

chrome.runtime.onMessage.addListener(
  (message: ExtensionMessage, _sender, sendResponse) => {
    if (message.type === "PING") {
      sendResponse({
        ready: true,
        url: window.location.href,
        onMessages: onMessagesPage(),
        pageBridge: isBridgeReady(),
      });
      return;
    }

    if (message.type === "PREPARE_MESSAGES") {
      (async () => {
        try {
          await ensureMessagesTab();
          await waitForPageBridge();
          sendResponse({ success: true, onMessages: onMessagesPage() });
        } catch (error) {
          sendResponse({
            success: false,
            error: error instanceof Error ? error.message : "Prepare failed",
          });
        }
      })();
      return true;
    }

    if (message.type !== "SEND_SMS") return;

    (async () => {
      try {
        await sendSms(
          message.number,
          message.message,
          message.name,
          message.assistMode === true,
        );
        sendResponse({ success: true });
      } catch (error) {
        sendResponse({
          success: false,
          error: error instanceof Error ? error.message : "Send failed",
        });
      }
    })();

    return true;
  },
);

console.info("[GV Extension] Content script loaded on Google Voice.");
