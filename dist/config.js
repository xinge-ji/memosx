import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { optionBool, optionValue } from "./args.js";
import { CliError } from "./errors.js";
const DEFAULT_BASE_URL = "https://memos.memtensor.cn/api/openmem/v1";
export function loadConfig(args) {
    const configPath = resolveConfigPath(args);
    const raw = readJsonObject(configPath);
    const platform = objectValue(raw.platform);
    const defaults = objectValue(raw.defaults);
    const apiKey = optionValue(args.options, "api-key") ??
        process.env.MEMOS_API_KEY ??
        stringValue(raw.api_key) ??
        stringValue(raw.apiKey) ??
        stringValue(platform.api_key) ??
        stringValue(platform.apiKey);
    const baseUrl = optionValue(args.options, "base-url") ??
        process.env.MEMOS_BASE_URL ??
        stringValue(raw.base_url) ??
        stringValue(raw.baseUrl) ??
        stringValue(platform.base_url) ??
        stringValue(platform.baseUrl) ??
        DEFAULT_BASE_URL;
    const asyncMode = optionBool(args.options, "async-mode") ??
        boolValue(defaults.async_mode) ??
        boolValue(defaults.asyncMode) ??
        true;
    const allowPublic = optionBool(args.options, "allow-public") ??
        boolValue(defaults.allow_public) ??
        boolValue(defaults.allowPublic) ??
        false;
    return {
        apiKey,
        baseUrl: trimTrailingSlash(baseUrl),
        source: process.env.MEMOS_SOURCE ??
            stringValue(raw.source) ??
            stringValue(raw.framework),
        framework: process.env.MEMOS_FRAMEWORK ?? stringValue(raw.framework),
        configPath,
        defaults: {
            userId: process.env.MEMOS_USER_ID ??
                stringValue(defaults.user_id) ??
                stringValue(defaults.userId),
            conversationId: process.env.MEMOS_CONVERSATION_ID ??
                stringValue(defaults.conversation_id) ??
                stringValue(defaults.conversationId),
            asyncMode,
            allowPublic,
            allowKnowledgebaseIds: stringArrayValue(defaults.allow_knowledgebase_ids),
            agentId: process.env.MEMOS_AGENT_ID ??
                stringValue(defaults.agent_id) ??
                stringValue(defaults.agentId),
            appId: process.env.MEMOS_APP_ID ??
                stringValue(defaults.app_id) ??
                stringValue(defaults.appId),
        },
    };
}
export function writeConfigFile(configPath, data) {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    const content = /\.ya?ml$/u.test(configPath)
        ? stringifySimpleYaml(data)
        : `${JSON.stringify(data, null, 2)}\n`;
    fs.writeFileSync(configPath, content, "utf8");
}
export function readConfigFile(configPath) {
    return readJsonObject(configPath);
}
export function defaultConfigPath() {
    const xdg = process.env.XDG_CONFIG_HOME;
    return path.join(xdg ?? path.join(os.homedir(), ".config"), "memosx", "config.json");
}
function resolveConfigPath(args) {
    const explicit = optionValue(args.options, "config") ?? process.env.MEMOS_CONFIG;
    if (explicit)
        return expandHome(explicit);
    const candidates = [
        defaultConfigPath(),
        path.join(os.homedir(), ".config", "memos", "config.json"),
        path.join(os.homedir(), ".memos", "config.yaml"),
        path.join(os.homedir(), ".memos", "config.yml"),
        path.join(os.homedir(), ".memos", "config.json"),
    ];
    return candidates.find((candidate) => fs.existsSync(candidate)) ?? candidates[0];
}
function readJsonObject(configPath) {
    if (!fs.existsSync(configPath))
        return {};
    try {
        const content = fs.readFileSync(configPath, "utf8");
        const parsed = /\.ya?ml$/u.test(configPath)
            ? parseSimpleYaml(content)
            : JSON.parse(content);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
            return parsed;
        }
        throw new CliError(`Config file must contain a JSON object: ${configPath}`);
    }
    catch (error) {
        if (error instanceof CliError)
            throw error;
        throw new CliError(`Failed to read config file ${configPath}: ${error.message}`);
    }
}
function parseSimpleYaml(content) {
    const root = {};
    const stack = [{ indent: -1, value: root }];
    for (const rawLine of content.split(/\r?\n/u)) {
        const stripped = rawLine.replace(/#.*$/u, "");
        if (stripped.trim() === "")
            continue;
        const match = /^(\s*)([^:]+):\s*(.*)$/u.exec(stripped);
        if (!match) {
            throw new CliError("YAML config only supports simple key/value mappings");
        }
        const indent = match[1].length;
        const key = match[2].trim();
        const rawValue = match[3].trim();
        while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
            stack.pop();
        }
        const parent = stack[stack.length - 1].value;
        if (rawValue === "") {
            const child = {};
            parent[key] = child;
            stack.push({ indent, value: child });
        }
        else {
            parent[key] = parseYamlScalar(rawValue);
        }
    }
    return root;
}
function parseYamlScalar(value) {
    if (value === "null" || value === "~")
        return null;
    if (value === "true")
        return true;
    if (value === "false")
        return false;
    if (/^-?\d+(\.\d+)?$/u.test(value))
        return Number(value);
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
        return value.slice(1, -1);
    }
    return value;
}
function stringifySimpleYaml(data, indent = 0) {
    const lines = [];
    for (const [key, value] of Object.entries(data)) {
        if (value === undefined)
            continue;
        const prefix = " ".repeat(indent);
        if (value && typeof value === "object" && !Array.isArray(value)) {
            lines.push(`${prefix}${key}:`);
            lines.push(stringifySimpleYaml(value, indent + 2).trimEnd());
        }
        else {
            lines.push(`${prefix}${key}: ${formatYamlScalar(value)}`);
        }
    }
    return `${lines.join("\n")}\n`;
}
function formatYamlScalar(value) {
    if (value === null)
        return "null";
    if (typeof value === "boolean" || typeof value === "number")
        return String(value);
    if (Array.isArray(value))
        return JSON.stringify(value);
    if (typeof value === "object")
        return JSON.stringify(value);
    const text = String(value);
    if (/^[A-Za-z0-9_.:/@-]+$/u.test(text))
        return text;
    return JSON.stringify(text);
}
function expandHome(value) {
    if (value === "~")
        return os.homedir();
    if (value.startsWith("~/"))
        return path.join(os.homedir(), value.slice(2));
    return value;
}
function trimTrailingSlash(value) {
    return value.replace(/\/+$/u, "");
}
function stringValue(value) {
    return typeof value === "string" && value.length > 0 ? value : undefined;
}
function boolValue(value) {
    return typeof value === "boolean" ? value : undefined;
}
function objectValue(value) {
    return value && typeof value === "object" && !Array.isArray(value)
        ? value
        : {};
}
function stringArrayValue(value) {
    if (!Array.isArray(value))
        return undefined;
    const strings = value.filter((item) => typeof item === "string");
    return strings.length > 0 ? strings : undefined;
}
