export const MAX_DRAFT_LENGTH = 10000;

export function parseClientMessage(raw) {
  let message;
  try {
    message = JSON.parse(String(raw));
  } catch {
    return null;
  }

  if (!message || typeof message !== "object" || Array.isArray(message)) return null;
  if (!["draft", "clear", "complete"].includes(message.type)) return null;
  if (typeof message.content !== "string" || message.content.length > MAX_DRAFT_LENGTH) return null;
  if (message.type === "clear" && message.content !== "") return null;
  return { type: message.type, content: message.content };
}
