import { GOOGLE_VOICE_URL } from "../shared/constants.js";
import { sendRuntimeMessage } from "../shared/messaging.js";

const statusText = document.getElementById("status-text")!;
const openDashboardBtn = document.getElementById("open-dashboard")!;
const openVoiceBtn = document.getElementById("open-voice")!;

async function refreshStatus(): Promise<void> {
  try {
    const status = await sendRuntimeMessage<{
      isProcessing: boolean;
      activeCampaignId?: string;
    }>({ type: "GET_STATUS" });

    statusText.textContent = status.isProcessing
      ? `Campaign running (${status.activeCampaignId ?? "active"})`
      : "No campaign running";
  } catch {
    statusText.textContent = "Extension ready";
  }
}

openDashboardBtn.addEventListener("click", () => {
  const url = chrome.runtime.getURL("src/dashboard/index.html");
  chrome.tabs.create({ url });
});

openVoiceBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: GOOGLE_VOICE_URL });
});

void refreshStatus();
