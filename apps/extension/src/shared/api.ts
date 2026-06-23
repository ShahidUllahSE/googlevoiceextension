import type { ApiResponse } from "@gv/shared";
import { API_BASE_URL } from "./constants.js";

async function getServerUrl(): Promise<string> {
  const stored = await chrome.storage.local.get("gv_serverUrl");
  return (stored.gv_serverUrl as string | undefined) ?? API_BASE_URL;
}

export async function apiRequest<T>(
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

export async function uploadCsvFile(file: File) {
  const baseUrl = await getServerUrl();
  const formData = new FormData();
  formData.append("file", file);

  const response = await fetch(`${baseUrl}/api/csv/upload`, {
    method: "POST",
    body: formData,
  });

  const payload = await response.json();
  if (!response.ok || !payload.success) {
    throw new Error(payload.error ?? "CSV upload failed");
  }

  return payload.data;
}
