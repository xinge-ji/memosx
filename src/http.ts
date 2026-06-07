import type { CliConfig, JsonObject } from "./types.js";
import { CliError } from "./errors.js";

export async function apiPost(
  config: CliConfig,
  apiPath: string,
  payload: JsonObject,
  dryRun = false,
): Promise<unknown> {
  const url = `${config.baseUrl}${apiPath}`;
  if (dryRun) {
    return {
      dry_run: true,
      request: {
        method: "POST",
        url,
        headers: {
          Authorization: config.apiKey ? "Token ***" : undefined,
          "Content-Type": "application/json",
        },
        body: payload,
      },
    };
  }

  if (!config.apiKey) {
    throw new CliError(
      "Missing API key. Set MEMOS_API_KEY, pass --api-key, or run init --api-key.",
    );
  }

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: `Token ${config.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const text = await response.text();
  const parsed = parseResponse(text);
  if (!response.ok) {
    throw new CliError(
      `MemOS API ${response.status} ${response.statusText}: ${summarize(parsed)}`,
      1,
    );
  }
  return parsed;
}

function parseResponse(text: string): unknown {
  if (!text) return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function summarize(value: unknown): string {
  if (typeof value === "string") return value;
  if (value && typeof value === "object" && "message" in value) {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return JSON.stringify(value);
}
