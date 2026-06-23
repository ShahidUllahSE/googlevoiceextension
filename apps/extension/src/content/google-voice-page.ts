/**
 * Runs in the page's JavaScript context (MAIN world) so Angular detects input/send.
 */
(function initGoogleVoicePageBridge() {
  if (document.documentElement.getAttribute("data-gv-bridge") === "ready") return;

  type Payload = Record<string, unknown>;
  type MessageField = HTMLInputElement | HTMLTextAreaElement | HTMLElement;

  function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function isVisible(element: Element): boolean {
    const html = element as HTMLElement;
    if (!html.isConnected) return false;
    const style = window.getComputedStyle(html);
    if (style.display === "none" || style.visibility === "hidden") return false;
    const rect = html.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function labelOf(element: Element): string {
    const html = element as HTMLElement;
    return (
      html.getAttribute("aria-label") ??
      html.getAttribute("placeholder") ??
      html.textContent ??
      ""
    )
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  function normalizeDigits(value: string): string {
    return value.replace(/\D/g, "");
  }

  function getMainPanel(): HTMLElement {
    return (
      document.querySelector<HTMLElement>("[role='main']") ??
      document.querySelector<HTMLElement>("[class*='conversation']") ??
      document.body
    );
  }

  function findButtonMatching(...patterns: string[]): HTMLElement | null {
    for (const element of document.querySelectorAll<HTMLElement>(
      "button, [role='button'], a[role='button']",
    )) {
      if (!isVisible(element)) continue;
      const label = labelOf(element);
      if (label.includes("call") && !label.includes("message")) continue;
      if (patterns.every((pattern) => label.includes(pattern))) return element;
    }
    return null;
  }

  function findNewMessageButton(): HTMLElement | null {
    return (
      findButtonMatching("send", "new", "message") ??
      findButtonMatching("send", "new") ??
      document.querySelector<HTMLElement>('button[aria-label="Send new message"]') ??
      document.querySelector<HTMLElement>('button[aria-label="Send a message"]')
    );
  }

  function findField(includes: string[], scope: ParentNode = document): HTMLInputElement | HTMLTextAreaElement | null {
    for (const element of scope.querySelectorAll<HTMLElement>("input, textarea")) {
      if (!isVisible(element)) continue;
      const label = labelOf(element);
      if (includes.every((word) => label.includes(word))) {
        if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
          return element;
        }
      }
    }
    return null;
  }

  function getMessageField(): MessageField | null {
    const main = getMainPanel();

    const byLabel =
      findField(["type a message"], main) ??
      main.querySelector<HTMLTextAreaElement>('textarea[aria-label="Type a message"]');

    if (byLabel) return byLabel;

    for (const element of main.querySelectorAll<HTMLElement>(
      "textarea, input, [contenteditable='true']",
    )) {
      if (!isVisible(element)) continue;
      const label = labelOf(element);
      if (label.includes("type a message")) return element;
      const placeholder = element.getAttribute("placeholder")?.toLowerCase() ?? "";
      if (placeholder.includes("type a message")) return element;
    }

    return null;
  }

  function getFieldText(field: MessageField): string {
    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      return field.value.trim();
    }
    return (field.textContent ?? "").trim();
  }

  function setNativeValue(
    element: HTMLInputElement | HTMLTextAreaElement,
    value: string,
  ): void {
    const prototype =
      element instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");
    descriptor?.set?.call(element, value);
    element.dispatchEvent(
      new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }),
    );
    element.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function typeIntoField(field: MessageField, value: string): Promise<void> {
    field.focus();
    await sleep(200);

    if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) {
      setNativeValue(field, "");
      await sleep(100);
      field.focus();
      document.execCommand("insertText", false, value);

      if (!getFieldText(field).includes(value.slice(0, Math.min(12, value.length)))) {
        setNativeValue(field, "");
        for (const char of value) {
          field.value += char;
          field.dispatchEvent(
            new InputEvent("input", { bubbles: true, data: char, inputType: "insertText" }),
          );
          await sleep(30);
        }
      }
    } else {
      field.textContent = value;
      field.dispatchEvent(
        new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }),
      );
    }

    const typed = getFieldText(field);
    const check = value.slice(0, Math.min(12, value.length));
    if (!typed.includes(check)) {
      throw new Error("Could not type message into Google Voice compose box.");
    }
  }

  function click(element: HTMLElement): void {
    element.scrollIntoView({ block: "center" });
    element.focus();
    element.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    element.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    element.click();
  }

  function formatPhone(number: string): string {
    const digits = normalizeDigits(number);
    if (digits.length === 10) return `+1${digits}`;
    if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
    return number.trim();
  }

  function isActiveThreadForNumber(number: string): boolean {
    const digits = normalizeDigits(number).slice(-10);
    if (digits.length < 10) return false;
    return normalizeDigits(getMainPanel().innerText).includes(digits);
  }

  function getMessageTranscriptRoot(): HTMLElement {
    const main = getMainPanel();
    return (
      main.querySelector<HTMLElement>("[class*='message-list']") ??
      main.querySelector<HTMLElement>("[class*='conversation-view']") ??
      main.querySelector<HTMLElement>("[role='log']") ??
      main
    );
  }

  function rowMatchesContact(row: HTMLElement, number: string, name?: string): boolean {
    const text = row.textContent ?? "";
    const digits = normalizeDigits(number).slice(-10);
    if (digits.length >= 10 && normalizeDigits(text).includes(digits)) return true;
    const trimmedName = name?.trim();
    if (trimmedName && text.toLowerCase().includes(trimmedName.toLowerCase())) return true;
    return false;
  }

  function getConversationRows(): HTMLElement[] {
    const selectors = [
      '[role="listitem"]',
      "mat-list-item",
      '[class*="conversation-item"]',
      '[class*="conversationList"] [role="button"]',
    ];
    const rows: HTMLElement[] = [];

    for (const selector of selectors) {
      for (const element of document.querySelectorAll<HTMLElement>(selector)) {
        if (!isVisible(element) || rows.includes(element)) continue;
        const rect = element.getBoundingClientRect();
        if (rect.left < window.innerWidth * 0.45) rows.push(element);
      }
    }

    return rows;
  }

  async function openThreadForNumber(number: string, name?: string): Promise<boolean> {
    const digits = normalizeDigits(number).slice(-10);
    if (digits.length < 10) return false;

    if (
      getMessageField() &&
      (isActiveThreadForNumber(number) ||
        (name ? getMainPanel().innerText.toLowerCase().includes(name.toLowerCase()) : false))
    ) {
      return true;
    }

    const thread = getConversationRows().find((row) => rowMatchesContact(row, number, name));
    if (thread) {
      click(thread);
      await sleep(3000);
      if (getMessageField()) return true;
    }

    return getMessageField() !== null;
  }

  function getChatHistoryText(): string {
    const root = getMessageTranscriptRoot();
    const clone = root.cloneNode(true) as HTMLElement;
    clone
      .querySelectorAll("textarea, input, [contenteditable='true'], button")
      .forEach((element) => element.remove());
    return clone.innerText;
  }

  function isComposeEmpty(): boolean {
    const field = getMessageField();
    return !field || getFieldText(field).length === 0;
  }

  function isMessageSentInChat(message: string, baselineChat: string): boolean {
    const snippet = message.trim();
    const marker = snippet.slice(0, Math.min(40, snippet.length));
    const shortMarker = marker.slice(0, Math.min(25, marker.length));
    if (marker.length < 3) return false;

    if (baselineChat.includes(marker)) return false;

    const history = getChatHistoryText();
    if (!history.includes(shortMarker)) return false;

    const compose = getMessageField();
    const composeText = compose ? getFieldText(compose) : "";
    if (composeText.includes(shortMarker.slice(0, Math.min(15, shortMarker.length)))) {
      return false;
    }

    return true;
  }

  function highlightComposeField(): void {
    const field = getMessageField();
    if (!(field instanceof HTMLElement)) return;
    field.style.outline = "3px solid #2563eb";
    field.style.outlineOffset = "2px";
    window.setTimeout(() => {
      field.style.outline = "";
      field.style.outlineOffset = "";
    }, 45_000);
  }

  async function waitForMessageSent(
    message: string,
    baselineChat: string,
    timeoutMs: number,
  ): Promise<void> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (isMessageSentInChat(message, baselineChat)) return;
      await sleep(500);
    }

    throw new Error(
      "SMS was NOT sent — click Send in Google Voice after the message is filled.",
    );
  }

  async function waitForManualSend(message: string, baselineChat: string): Promise<void> {
    highlightComposeField();
    window.dispatchEvent(new CustomEvent("GV_EXT_ASSIST"));
    await waitForMessageSent(message, baselineChat, 90_000);
  }

  function findSendButtonNearField(field: MessageField): HTMLElement | null {
    const main = getMainPanel();
    const fieldRect = (field as HTMLElement).getBoundingClientRect();

    for (const selector of [
      'button[aria-label="Send message"]',
      'button[aria-label="Send"]',
      'button[aria-label*="Send message" i]',
      '[role="button"][aria-label*="Send" i]',
    ]) {
      const match = main.querySelector<HTMLElement>(selector);
      if (match && isVisible(match)) return match;
    }

    const candidates = [...main.querySelectorAll<HTMLElement>("button, [role='button']")].filter(
      (element) => {
        if (!isVisible(element)) return false;
        const label = labelOf(element);
        if (
          label.includes("call") ||
          label.includes("new message") ||
          label.includes("attach") ||
          label.includes("emoji") ||
          label.includes("photo")
        ) {
          return false;
        }

        const rect = element.getBoundingClientRect();
        const verticallyAligned = Math.abs(rect.bottom - fieldRect.bottom) < 80;
        const besideField =
          rect.left >= fieldRect.right - 40 ||
          Math.abs(rect.left - fieldRect.right) < 120;
        if (!verticallyAligned || !besideField) return false;

        if (label.includes("send")) return true;
        // Paper-airplane icon button (no text label)
        return rect.width <= 72 && rect.height <= 72;
      },
    );

    return (
      candidates.find((element) => labelOf(element).includes("send")) ??
      candidates.sort((a, b) => {
        const aRect = a.getBoundingClientRect();
        const bRect = b.getBoundingClientRect();
        return aRect.left - bRect.left;
      })[candidates.length - 1] ??
      null
    );
  }

  function isSendButtonEnabled(button: HTMLElement): boolean {
    return (
      !button.hasAttribute("disabled") &&
      button.getAttribute("aria-disabled") !== "true" &&
      !button.classList.contains("disabled")
    );
  }

  async function waitForSendButton(field: MessageField): Promise<HTMLElement> {
    for (let attempt = 0; attempt < 24; attempt += 1) {
      const button = findSendButtonNearField(field);
      if (button && isSendButtonEnabled(button)) return button;
      await sleep(250);
    }

    const fallback = findSendButtonNearField(field);
    if (fallback) return fallback;
    throw new Error("Send button not found near message box.");
  }

  async function clickSendMessage(field: MessageField): Promise<void> {
    const button = await waitForSendButton(field);
    click(button);
  }

  async function submitMessage(
    field: MessageField,
    message: string,
    baselineChat: string,
  ): Promise<void> {
    if (isMessageSentInChat(message, baselineChat)) return;

    field.focus();
    await sleep(400);

    await clickSendMessage(field);
    await waitForMessageSent(message, baselineChat, 15_000);
  }

  async function fillAndSendReply(message: string, assistMode: boolean): Promise<void> {
    const messageField = getMessageField();
    if (!messageField) {
      throw new Error('"Type a message" box not found. Open a conversation first.');
    }

    const baselineChat = getChatHistoryText();
    if (isMessageSentInChat(message, baselineChat)) return;

    await typeIntoField(messageField, message);
    await sleep(800);

    if (assistMode) {
      await waitForManualSend(message, baselineChat);
      return;
    }

    await submitMessage(messageField, message, baselineChat);
  }

  async function sendNewMessage(
    number: string,
    message: string,
    assistMode: boolean,
  ): Promise<void> {
    const formatted = formatPhone(number);
    const newMessageButton = findNewMessageButton();

    if (!newMessageButton) {
      throw new Error('"Send new message" button not found on Messages tab.');
    }

    click(newMessageButton);
    await sleep(3000);

    const toField = findField(["to"]);
    if (!toField) {
      throw new Error('"To:" field not found after clicking Send new message.');
    }

    await typeIntoField(toField, formatted);
    await sleep(2000);

    const options = [...document.querySelectorAll<HTMLElement>('[role="option"], mat-option')].filter(
      isVisible,
    );
    const recipient =
      options.find((option) => !labelOf(option).includes("call")) ?? options[0];

    if (recipient) {
      click(recipient);
      await sleep(2500);
    } else {
      toField.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
      );
      await sleep(2500);
    }

    await fillAndSendReply(message, assistMode);
  }

  async function sendSms(payload: Payload): Promise<{ sent: boolean }> {
    const number = String(payload.number ?? "");
    const message = String(payload.message ?? "");
    const name = String(payload.name ?? "");
    const assistMode = payload.assistMode === true;

    if (!window.location.pathname.includes("/messages")) {
      throw new Error("Open Google Voice Messages tab before starting campaign.");
    }

    const hasThread = await openThreadForNumber(number, name || undefined);
    if (hasThread) {
      await fillAndSendReply(message, assistMode);
    } else {
      await sendNewMessage(number, message, assistMode);
    }

    return { sent: true };
  }

  window.addEventListener("GV_EXT_REQUEST", (event) => {
    const custom = event as CustomEvent<{ id: string; action: string; payload: Payload }>;
    const { id, action, payload } = custom.detail;

    (async () => {
      try {
        let result: unknown;
        if (action === "ping") {
          result = { pong: true };
        } else if (action === "sendSms") {
          result = await sendSms(payload);
        } else {
          throw new Error(`Unknown action: ${action}`);
        }

        window.dispatchEvent(
          new CustomEvent("GV_EXT_RESPONSE", { detail: { id, result } }),
        );
      } catch (error) {
        window.dispatchEvent(
          new CustomEvent("GV_EXT_RESPONSE", {
            detail: {
              id,
              error: error instanceof Error ? error.message : "Page send failed",
            },
          }),
        );
      }
    })();
  });

  document.documentElement.setAttribute("data-gv-bridge", "ready");
  console.info("[GV Extension] Page bridge loaded.");
})();
