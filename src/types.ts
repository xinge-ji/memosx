export type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export type JsonObject = Record<string, unknown>;

export type OutputFormat = "agent" | "json" | "markdown" | "table";
export type DetailLevel = "simple" | "detail";

export type MessageRole = "user" | "assistant" | "system" | "tool";

export interface Message {
  role: MessageRole | string;
  content: string;
}

export interface CliConfig {
  apiKey?: string;
  baseUrl: string;
  source?: string;
  framework?: string;
  configPath: string;
  defaults: {
    userId?: string;
    conversationId?: string;
    asyncMode: boolean;
    allowPublic: boolean;
    allowKnowledgebaseIds?: string[];
    agentId?: string;
    appId?: string;
  };
}

export interface ParsedArgs {
  command?: string;
  positionals: string[];
  options: Record<string, string | boolean | string[]>;
}

export interface CommandResult {
  command: string;
  result: unknown;
  format: OutputFormat;
  detail: DetailLevel;
}
