import type { ApiResponse } from "@gv/shared";
import { API_BASE_URL } from "./constants.js";

export async function getServerUrl(): Promise<string> {
  const stored = await chrome.storage.local.get("gv_serverUrl");
  return (stored.gv_serverUrl as string | undefined) ?? API_BASE_URL;
}

function isExtensionPage(): boolean {
  return typeof window !== "undefined";
}

async function sendBackgroundRequest<T>(message: Record<string, unknown>): Promise<T> {
  const response = await chrome.runtime.sendMessage(message);

  if (chrome.runtime.lastError) {
    throw new Error(chrome.runtime.lastError.message);
  }

  if (!response?.success) {
    throw new Error(response?.error ?? "Background API request failed");
  }

  return response.data as T;
}

export async function fetchServerHealth(url: string): Promise<void> {
  if (isExtensionPage()) {
    await sendBackgroundRequest({
      type: "API_HEALTH",
      url,
    });
    return;
  }

  const response = await fetch(`${url}/health`);
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
}

async function directApiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const baseUrl = await getServerUrl();
  const response = await fetch(`${baseUrl}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers ?? {}),
    },
    ...options,
  });

  const payload = (await response.json()) as ApiResponse<T>;

  if (!response.ok || !payload.success) {
    throw new Error(payload.error ?? `Request failed: ${response.status}`);
  }

  return payload.data as T;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (isExtensionPage()) {
    return sendBackgroundRequest<T>({
      type: "API_REQUEST",
      path,
      method: options.method ?? "GET",
      body: typeof options.body === "string" ? options.body : undefined,
    });
  }

  return directApiRequest<T>(path, options);
}

export async function uploadCsvFile(file: File) {
  const csvText = await file.text();

  if (isExtensionPage()) {
    return sendBackgroundRequest({
      type: "API_PARSE_CSV",
      csvText,
    });
  }

  return directApiRequest("/api/csv/parse", {
    method: "POST",
    body: JSON.stringify({ csvText }),
  });
}

export { directApiRequest as apiRequestDirect };
