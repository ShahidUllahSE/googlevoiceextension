export type ExtensionMessage =
  | { type: "PING" }
  | { type: "GET_STATUS" }
  | { type: "START_CAMPAIGN"; campaignId: string }
  | { type: "PAUSE_CAMPAIGN" }
  | { type: "CANCEL_CAMPAIGN" }
  | { type: "PREPARE_MESSAGES" }
  | { type: "SEND_SMS"; number: string; message: string; name?: string; assistMode?: boolean }
  | { type: "CAMPAIGN_PROGRESS"; payload: CampaignProgress }
  | { type: "API_REQUEST"; path: string; method?: string; body?: string }
  | { type: "API_HEALTH"; url: string }
  | { type: "API_PARSE_CSV"; csvText: string };

export interface CampaignProgress {
  campaignId: string;
  status: string;
  current: number;
  total: number;
  lastContact?: string;
  lastError?: string;
  lastStep?: string;
}

export function sendRuntimeMessage<T = unknown>(
  message: ExtensionMessage,
): Promise<T> {
  return chrome.runtime.sendMessage(message);
}

export function sendTabMessage<T = unknown>(
  tabId: number,
  message: ExtensionMessage,
): Promise<T> {
  return chrome.tabs.sendMessage(tabId, message);
}
