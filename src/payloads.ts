import fs from "node:fs";
import path from "node:path";
import type { CliConfig, JsonObject, Message, ParsedArgs } from "./types.js";
import {
  optionBool,
  optionFloat,
  optionInt,
  optionValue,
  optionValues,
  positionalText,
} from "./args.js";
import { assertPresent, CliError } from "./errors.js";

type KbDocType = "document" | "skill";

export function buildAddPayload(args: ParsedArgs, config: CliConfig): JsonObject {
  const messagesOption = optionValue(args.options, "messages");
  if (messagesOption) {
    return withAddMessageDefaults(
      {
        ...scopedPayload(args, config, { requireConversation: true }),
        messages: normalizeMessages(parseJsonArray(messagesOption, "--messages")),
      },
      args,
      config,
    );
  }

  const raw = inputText(args, "message");
  const parsed = parseJsonMaybe(raw);

  if (isJsonObject(parsed) && Array.isArray(parsed.messages)) {
    const userIdValue =
      optionValue(args.options, "user-id") ??
      stringPayloadValue(parsed.user_id) ??
      config.defaults.userId;
    const conversationIdValue =
      optionValue(args.options, "conversation-id") ??
      stringPayloadValue(parsed.conversation_id) ??
      config.defaults.conversationId;
    return withAddMessageDefaults(
      {
        ...optionalScopedFallback(args, config),
        ...parsed,
        user_id: assertPresent(userIdValue, "add-message requires user_id or --user-id"),
        conversation_id: assertPresent(
          conversationIdValue,
          "add-message requires conversation_id or --conversation-id",
        ),
        messages: normalizeMessages(parsed.messages),
      },
      args,
      config,
    );
  }
  const scope = scopedPayload(args, config, { requireConversation: true });
  if (Array.isArray(parsed)) {
    return withAddMessageDefaults(
      { ...scope, messages: normalizeMessages(parsed) },
      args,
      config,
    );
  }

  return withAddMessageDefaults(
    {
      ...scope,
      messages: [{ role: optionValue(args.options, "role") ?? "user", content: raw }],
    },
    args,
    config,
  );
}

export function buildSearchPayload(args: ParsedArgs, config: CliConfig): JsonObject {
  const query = assertPresent(
    optionValue(args.options, "query") ?? positionalText(args.positionals),
    "search-memory requires a query",
  );
  return compact({
    ...scopedPayload(args, config, { requireConversation: false }),
    query,
    filter: jsonOption(args, "filter"),
    knowledgebase_ids: csvOption(args, "knowledgebase-ids"),
    memory_limit_number: optionInt(args.options, "memory-limit-number"),
    include_preference: optionBool(args.options, "include-preference"),
    preference_limit_number: optionInt(args.options, "preference-limit-number"),
    include_tool_memory: optionBool(args.options, "include-tool-memory"),
    tool_memory_limit_number: optionInt(args.options, "tool-memory-limit-number"),
    include_skill: optionBool(args.options, "include-skill"),
    skill_limit_number: optionInt(args.options, "skill-limit-number"),
    relativity: optionFloat(args.options, "relativity"),
  });
}

export function buildGetPayload(args: ParsedArgs, config: CliConfig): JsonObject {
  return compact({
    user_id: userId(args, config, args.positionals[0]),
    page: optionInt(args.options, "page"),
    size: optionInt(args.options, "size"),
    filter: jsonOption(args, "filter"),
    include_preference: optionBool(args.options, "include-preference"),
    include_tool_memory: optionBool(args.options, "include-tool-memory"),
  });
}

export function buildUserProfilePayload(args: ParsedArgs, config: CliConfig): JsonObject {
  const size = optionInt(args.options, "size") ?? 20;
  const current = optionInt(args.options, "current") ?? 1;
  if (current < 1) throw new CliError("get-user-profile --current must be 1 or greater");
  if (size < 1) throw new CliError("get-user-profile --size must be 1 or greater");
  if (size > 50) throw new CliError("get-user-profile --size must be 50 or less");
  return compact({
    user_id: userId(args, config, args.positionals[0]),
    include_preference: optionBool(args.options, "include-preference") ?? true,
    include_tool_memory: optionBool(args.options, "include-tool-memory") ?? false,
    current,
    size,
  });
}

export function buildDeletePayload(args: ParsedArgs): JsonObject {
  const memoryIds = idsOption(args, "memory-ids", "memory-id", args.positionals);
  const userIdValue = optionValue(args.options, "user-id");
  if (memoryIds.length > 0 && userIdValue) {
    throw new CliError("delete-memory accepts either memory_ids or user_id, not both");
  }
  if (memoryIds.length > 0) return { memory_ids: memoryIds };
  if (userIdValue) return { user_id: userIdValue };
  throw new CliError("delete-memory requires --memory-ids, --memory-id, MEMORY_ID, or --user-id");
}

export function buildFeedbackPayload(args: ParsedArgs, config: CliConfig): JsonObject {
  const content = assertPresent(
    optionValue(args.options, "content", "feedback-content") ??
      positionalText(args.positionals),
    "add-feedback requires feedback content",
  );
  return withConversationDefaults(
    {
      ...scopedPayload(args, config, { requireConversation: true }),
      feedback_content: content,
      feedback_time: optionValue(args.options, "feedback-time"),
    },
    args,
    config,
  );
}

export function buildCreateKbPayload(args: ParsedArgs): JsonObject {
  return compact({
    knowledgebase_name: assertPresent(
      optionValue(args.options, "knowledgebase-name", "name") ?? args.positionals[0],
      "create-kb requires --knowledgebase-name or NAME",
    ),
    knowledgebase_description:
      optionValue(args.options, "knowledgebase-description", "description") ??
      args.positionals.slice(1).join(" "),
  });
}

export function buildRemoveKbPayload(args: ParsedArgs): JsonObject {
  return {
    knowledgebase_id: assertPresent(
      optionValue(args.options, "knowledgebase-id") ?? args.positionals[0],
      "remove-kb requires --knowledgebase-id or KNOWLEDGEBASE_ID",
    ),
  };
}

export function buildAddKbDocPayload(args: ParsedArgs): JsonObject {
  const knowledgebaseId = assertPresent(
    optionValue(args.options, "knowledgebase-id") ?? args.positionals[0],
    "add-kb-doc requires --knowledgebase-id or KNOWLEDGEBASE_ID",
  );
  const fileJson = optionValue(args.options, "file-json");
  const file = fileJson
    ? normalizeKbFiles(parseJsonArray(fileJson, "--file-json"))
    : kbFilesFromOptions(args);
  if (file.length === 0) {
    throw new CliError("add-kb-doc requires --file-json, --file, or --content");
  }
  return { knowledgebase_id: knowledgebaseId, file };
}

export function buildGetKbDocPayload(args: ParsedArgs): JsonObject {
  const knowledgebaseId =
    optionValue(args.options, "knowledgebase-id") ?? args.positionals[0];
  const fileIds = idsOption(args, "file-ids", "file-id");
  if (knowledgebaseId && fileIds.length > 0) {
    throw new CliError("get-kb-doc accepts either knowledgebase_id or file_ids, not both");
  }
  return compact({
    knowledgebase_id: knowledgebaseId,
    type: kbDocTypeOption(args),
    page: optionInt(args.options, "page"),
    page_size: optionInt(args.options, "page-size"),
    file_ids: fileIds.length > 0 ? fileIds : undefined,
  });
}

export function buildDeleteKbDocPayload(args: ParsedArgs): JsonObject {
  const fileIds = idsOption(args, "file-ids", "file-id", args.positionals);
  if (fileIds.length === 0) {
    throw new CliError("delete-kb-doc requires --file-ids, --file-id, or FILE_ID");
  }
  return { file_ids: fileIds };
}

export function compact(value: JsonObject): JsonObject {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined && item !== ""),
  ) as JsonObject;
}

function inputText(args: ParsedArgs, optionName: string): string {
  const filePath = optionValue(args.options, "input-file");
  if (filePath) return fs.readFileSync(filePath, "utf8");
  return assertPresent(
    optionValue(args.options, optionName) ?? positionalText(args.positionals),
    `${args.command ?? "command"} requires input text`,
  );
}

function scopedPayload(
  args: ParsedArgs,
  config: CliConfig,
  options: { requireConversation: boolean },
): JsonObject {
  const conversationId =
    optionValue(args.options, "conversation-id") ?? config.defaults.conversationId;
  const base: JsonObject = {
    user_id: userId(args, config),
  };
  if (options.requireConversation) {
    base.conversation_id = assertPresent(
      conversationId,
      `${args.command ?? "command"} requires --conversation-id or config defaults.conversation_id`,
    );
  } else if (conversationId) {
    base.conversation_id = conversationId;
  }
  return compact(base);
}

function optionalScopedFallback(args: ParsedArgs, config: CliConfig): JsonObject {
  return compact({
    user_id: optionValue(args.options, "user-id") ?? config.defaults.userId,
    conversation_id:
      optionValue(args.options, "conversation-id") ?? config.defaults.conversationId,
  });
}

function userId(args: ParsedArgs, config: CliConfig, positional?: string): string {
  return assertPresent(
    optionValue(args.options, "user-id") ?? positional ?? config.defaults.userId,
    `${args.command ?? "command"} requires --user-id or config defaults.user_id`,
  );
}

function withAddMessageDefaults(
  payload: JsonObject,
  args: ParsedArgs,
  config: CliConfig,
): JsonObject {
  return compact({
    ...payload,
    app_id: optionValue(args.options, "app-id") ?? payload.app_id ?? config.defaults.appId,
    agent_id:
      optionValue(args.options, "agent-id") ?? payload.agent_id ?? config.defaults.agentId,
    tags: csvOption(args, "tags") ?? payload.tags,
    info: jsonOption(args, "info") ?? payload.info,
    allow_public:
      optionBool(args.options, "allow-public") ??
      booleanPayloadValue(payload.allow_public) ??
      config.defaults.allowPublic,
    allow_knowledgebase_ids:
      csvOption(args, "allow-knowledgebase-ids") ??
      arrayPayloadValue(payload.allow_knowledgebase_ids) ??
      config.defaults.allowKnowledgebaseIds,
    async_mode:
      optionBool(args.options, "async-mode") ??
      booleanPayloadValue(payload.async_mode) ??
      config.defaults.asyncMode,
  });
}

function withConversationDefaults(
  payload: JsonObject,
  args: ParsedArgs,
  config: CliConfig,
): JsonObject {
  return compact({
    ...payload,
    app_id: optionValue(args.options, "app-id") ?? payload.app_id ?? config.defaults.appId,
    agent_id:
      optionValue(args.options, "agent-id") ?? payload.agent_id ?? config.defaults.agentId,
    allow_public:
      optionBool(args.options, "allow-public") ??
      booleanPayloadValue(payload.allow_public) ??
      config.defaults.allowPublic,
    allow_knowledgebase_ids:
      csvOption(args, "allow-knowledgebase-ids") ??
      arrayPayloadValue(payload.allow_knowledgebase_ids) ??
      config.defaults.allowKnowledgebaseIds,
  });
}

function kbFilesFromOptions(args: ParsedArgs): JsonObject[] {
  const type = kbDocTypeOption(args) ?? "document";
  const filePaths = optionValues(args.options, "file");
  if (filePaths.length > 0) {
    const names = optionValues(args.options, "name");
    return filePaths.map((filePath, index) => ({
      name: names[index] ?? path.basename(filePath),
      type,
      content: fs.readFileSync(filePath, "utf8"),
    }));
  }

  const content = optionValue(args.options, "content");
  if (!content) return [];
  return [
    {
      name: assertPresent(
        optionValue(args.options, "name"),
        "add-kb-doc with --content requires --name",
      ),
      type,
      content,
    },
  ];
}

function normalizeKbFiles(value: unknown[]): JsonObject[] {
  return value.map((item, index) => {
    if (!isJsonObject(item)) throw new CliError(`file[${index}] must be an object`);
    const type = item.type === undefined ? "document" : stringPayloadValue(item.type);
    if (type !== "document" && type !== "skill") {
      throw new CliError(`file[${index}].type must be document or skill`);
    }
    return compact({ ...item, type });
  });
}

function kbDocTypeOption(args: ParsedArgs): KbDocType | undefined {
  const type = optionValue(args.options, "type");
  if (type === undefined) return undefined;
  if (type === "document" || type === "skill") return type;
  throw new CliError("--type must be document or skill");
}

function idsOption(
  args: ParsedArgs,
  pluralKey: string,
  singularKey: string,
  positionals: string[] = [],
): string[] {
  const values = [
    ...optionValues(args.options, pluralKey).flatMap(splitCsv),
    ...optionValues(args.options, singularKey).flatMap(splitCsv),
    ...positionals.flatMap(splitCsv),
  ];
  return [...new Set(values)];
}

function csvOption(args: ParsedArgs, key: string): string[] | undefined {
  const values = optionValues(args.options, key).flatMap(splitCsv);
  return values.length > 0 ? values : undefined;
}

function splitCsv(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function jsonOption(args: ParsedArgs, key: string): JsonObject | undefined {
  const value = optionValue(args.options, key);
  if (!value) return undefined;
  return parseJsonObject(value, `--${key}`);
}

function parseJsonMaybe(value: string): unknown {
  const trimmed = value.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return value;
  }
}

function parseJsonArray(value: string, label: string): unknown[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (Array.isArray(parsed)) return parsed;
  } catch (error) {
    throw new CliError(`${label} must be valid JSON: ${(error as Error).message}`);
  }
  throw new CliError(`${label} must be a JSON array`);
}

function parseJsonObject(value: string, label: string): JsonObject {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (isJsonObject(parsed)) return parsed;
  } catch (error) {
    throw new CliError(`${label} must be valid JSON: ${(error as Error).message}`);
  }
  throw new CliError(`${label} must be a JSON object`);
}

function normalizeMessages(value: unknown[]): Message[] {
  return value.map((item, index) => {
    if (!isJsonObject(item)) throw new CliError(`messages[${index}] must be an object`);
    const role = item.role;
    const content = item.content;
    if (typeof role !== "string") throw new CliError(`messages[${index}].role must be a string`);
    if (typeof content !== "string") {
      throw new CliError(`messages[${index}].content must be a string`);
    }
    return { role, content };
  });
}

function booleanPayloadValue(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

function arrayPayloadValue(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const strings = value.filter((item): item is string => typeof item === "string");
  return strings.length > 0 ? strings : undefined;
}

function stringPayloadValue(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function isJsonObject(value: unknown): value is JsonObject {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
