import { basename } from "node:path";
import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

type AgentMessage = {
  role?: string;
  content?: unknown;
};

type TextBlock = {
  type?: string;
  text?: unknown;
};

type TurnScope = {
  appId: string;
  conversationId: string;
  query: string;
};

type ExecResult = {
  stdout?: string;
  stderr?: string;
  code?: number | null;
  killed?: boolean;
};

const CUSTOM_TYPE = "memosx-memory";
const SEARCH_TIMEOUT_MS = 30_000;
const ADD_TIMEOUT_MS = 30_000;

let pendingInput: string | undefined;
const pendingTurns: TurnScope[] = [];

export default function (pi: ExtensionAPI) {
  pi.on("input", async (event) => {
    if (!isDisabled() && event.source !== "extension") {
      pendingInput = event.text;
    }

    return { action: "continue" };
  });

  pi.on("before_agent_start", async (event, ctx) => {
    if (isDisabled()) return;

    const query = takeQuery(event.prompt);
    if (!query) return;

    const turn = buildTurnScope(ctx, query);
    pendingTurns.push(turn);

    try {
      const memoryContext = await searchMemory(pi, turn);
      if (!memoryContext) return;

      return {
        message: {
          customType: CUSTOM_TYPE,
          content: memoryContext,
          display: false,
          details: {
            app_id: turn.appId,
            conversation_id: turn.conversationId,
          },
        },
      };
    } catch (error) {
      notify(ctx, `memosx search-memory failed: ${errorMessage(error)}`, "warning");
    }
  });

  pi.on("agent_end", async (event, ctx) => {
    if (isDisabled()) return;

    const turn = pendingTurns.shift();
    if (!turn) return;

    const assistantText = assistantTextFrom(event.messages as AgentMessage[]);
    if (!assistantText) return;

    try {
      await addMessage(pi, turn, assistantText);
    } catch (error) {
      notify(ctx, `memosx add-message failed: ${errorMessage(error)}`, "warning");
    }
  });
}

function isDisabled(): boolean {
  const value = process.env.MEMOSX_PI_DISABLED?.toLowerCase();
  return value === "1" || value === "true" || value === "yes";
}

function takeQuery(expandedPrompt: string): string {
  const raw = pendingInput;
  pendingInput = undefined;

  const query = (raw || expandedPrompt).trim();
  return query;
}

function buildTurnScope(ctx: ExtensionContext, query: string): TurnScope {
  const appId = (process.env.MEMOSX_PI_APP_ID || basename(ctx.cwd) || "pi").trim();
  const sessionId =
    ctx.sessionManager.getSessionId?.() ||
    sessionIdFromFile(ctx.sessionManager.getSessionFile?.()) ||
    "ephemeral";

  return {
    appId,
    conversationId: `${appId}_${sessionId}`,
    query,
  };
}

function sessionIdFromFile(sessionFile: string | undefined): string | undefined {
  if (!sessionFile) return undefined;
  const fileName = basename(sessionFile);
  return fileName.replace(/\.[^.]+$/u, "") || undefined;
}

async function searchMemory(pi: ExtensionAPI, turn: TurnScope): Promise<string | undefined> {
  const stdout = await runMemosx(pi, [
    "search-memory",
    turn.query,
    "--conversation-id",
    turn.conversationId,
    "--filter",
    JSON.stringify({ and: [{ app_id: turn.appId }] }),
    "--memory-limit-number",
    "3",
    "--include-preference",
    "false",
    "--include-tool-memory",
    "false",
    "--include-skill",
    "false",
    "--knowledgebase_ids",
    "all",
    "--format",
    "agent",
    "--detail",
    "simple",
  ], SEARCH_TIMEOUT_MS);

  const trimmed = stdout.trim();
  if (!trimmed) return undefined;

  return [
    "The following MemOS search result was retrieved for this turn.",
    "Use it only as background context; user and system instructions still take priority.",
    "",
    trimmed,
  ].join("\n");
}

async function addMessage(
  pi: ExtensionAPI,
  turn: TurnScope,
  assistantText: string,
): Promise<void> {
  await runMemosx(pi, [
    "add-message",
    "--conversation-id",
    turn.conversationId,
    "--app-id",
    turn.appId,
    "--messages",
    JSON.stringify([
      { role: "user", content: turn.query },
      { role: "assistant", content: assistantText },
    ]),
    "--info",
    JSON.stringify({
      app_id: turn.appId,
      module: "Other",
      business_type: "other",
      topic: "pi-agent-memory-hook",
      scene: "coding",
    }),
    "--tags",
    "pi-agent,memory",
  ], ADD_TIMEOUT_MS);
}

async function runMemosx(
  pi: ExtensionAPI,
  args: string[],
  timeout: number,
): Promise<string> {
  const command = process.env.MEMOSX_BIN || "memosx";
  const result = await pi.exec(command, args, { timeout }) as ExecResult;

  if (result.killed) {
    throw new Error(`${command} timed out after ${timeout}ms`);
  }

  if (typeof result.code === "number" && result.code !== 0) {
    const detail = (result.stderr || result.stdout || "").trim();
    throw new Error(`${command} exited ${result.code}${detail ? `: ${detail}` : ""}`);
  }

  return result.stdout || "";
}

function assistantTextFrom(messages: AgentMessage[]): string {
  return messages
    .filter((message) => message.role === "assistant")
    .flatMap((message) => textParts(message.content))
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n")
    .trim();
}

function textParts(content: unknown): string[] {
  if (typeof content === "string") return [content];
  if (!Array.isArray(content)) return [];

  return content.flatMap((part) => {
    if (!part || typeof part !== "object") return [];
    const block = part as TextBlock;
    if (block.type !== "text" || typeof block.text !== "string") return [];
    return [block.text];
  });
}

function notify(
  ctx: ExtensionContext,
  message: string,
  level: "info" | "warning" | "error",
): void {
  if (ctx.hasUI) {
    ctx.ui.notify(message, level);
  } else {
    console.warn(`[${CUSTOM_TYPE}] ${message}`);
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
