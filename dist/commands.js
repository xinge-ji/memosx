import { detailLevel, optionValue, outputFormat } from "./args.js";
import { installAgentsFromInit } from "./agent-install.js";
import { apiPost } from "./http.js";
import { defaultConfigPath, readConfigFile, writeConfigFile } from "./config.js";
import { CliError } from "./errors.js";
import { buildAddPayload, buildAddKbDocPayload, buildCreateKbPayload, buildDeletePayload, buildDeleteKbDocPayload, buildFeedbackPayload, buildGetKbDocPayload, buildGetPayload, buildRemoveKbPayload, buildSearchPayload, buildUserProfilePayload, } from "./payloads.js";
export async function execute(args, config) {
    const format = outputFormat(args.options);
    const detail = detailLevel(args.options);
    const dryRun = optionValue(args.options, "dry-run") === "true";
    const command = args.command ?? "help";
    if (command === "init") {
        return { command, result: initConfig(args, config), format, detail };
    }
    if (command === "config") {
        return { command, result: configCommand(args, config), format, detail };
    }
    const route = routeCommand(command, args, config);
    const result = await apiPost(config, route.apiPath, route.payload, dryRun);
    return { command: route.command, result, format, detail };
}
function routeCommand(command, args, config) {
    switch (command) {
        case "add-message":
            return { command, apiPath: "/add/message", payload: buildAddPayload(args, config) };
        case "search-memory":
            return { command, apiPath: "/search/memory", payload: buildSearchPayload(args, config) };
        case "get-memory":
            return { command, apiPath: "/get/memory", payload: buildGetPayload(args, config) };
        case "get-user-profile":
            return {
                command,
                apiPath: "/get/memory",
                payload: buildUserProfilePayload(args, config),
            };
        case "delete-memory":
            return { command, apiPath: "/delete/memory", payload: buildDeletePayload(args) };
        case "add-feedback":
            return { command, apiPath: "/add/feedback", payload: buildFeedbackPayload(args, config) };
        case "create-kb":
            return {
                command,
                apiPath: "/create/knowledgebase",
                payload: buildCreateKbPayload(args),
            };
        case "remove-kb":
            return {
                command,
                apiPath: "/delete/knowledgebase",
                payload: buildRemoveKbPayload(args),
            };
        case "add-kb-doc":
            return {
                command,
                apiPath: "/add/knowledgebase-file",
                payload: buildAddKbDocPayload(args),
            };
        case "get-kb-doc":
            return {
                command,
                apiPath: "/get/knowledgebase-file",
                payload: buildGetKbDocPayload(args),
            };
        case "delete-kb-doc":
            return {
                command,
                apiPath: "/delete/knowledgebase-file",
                payload: buildDeleteKbDocPayload(args),
            };
        default:
            throw new CliError(`Unknown command: ${command}`);
    }
}
function initConfig(args, config) {
    const configPath = optionValue(args.options, "config") ?? defaultConfigPath();
    const apiKey = optionValue(args.options, "api-key") ?? config.apiKey;
    const userId = optionValue(args.options, "user-id") ?? config.defaults.userId;
    const conversationId = optionValue(args.options, "conversation-id") ?? config.defaults.conversationId;
    const next = {
        api_key: apiKey,
        base_url: optionValue(args.options, "base-url") ?? config.baseUrl,
        source: optionValue(args.options, "source") ?? config.source,
        framework: optionValue(args.options, "framework") ?? config.framework,
        defaults: {
            user_id: userId,
            conversation_id: conversationId,
            async_mode: config.defaults.asyncMode,
            allow_public: config.defaults.allowPublic,
            agent_id: optionValue(args.options, "agent-id") ?? config.defaults.agentId,
            app_id: optionValue(args.options, "app-id") ?? config.defaults.appId,
        },
    };
    writeConfigFile(configPath, removeUndefined(next));
    return removeUndefined({
        ok: true,
        config_path: configPath,
        agent_install: installAgentsFromInit(args),
    });
}
function configCommand(args, config) {
    const action = args.positionals[0] ?? "show";
    if (action === "show") {
        return {
            config_path: config.configPath,
            api_key: config.apiKey ? redact(config.apiKey) : undefined,
            base_url: config.baseUrl,
            source: config.source,
            framework: config.framework,
            defaults: removeUndefined({
                user_id: config.defaults.userId,
                conversation_id: config.defaults.conversationId,
                async_mode: config.defaults.asyncMode,
                allow_public: config.defaults.allowPublic,
                agent_id: config.defaults.agentId,
                app_id: config.defaults.appId,
            }),
        };
    }
    if (action === "get") {
        const key = args.positionals[1];
        if (!key)
            throw new CliError("config get requires KEY");
        return { [key]: getPath(readConfigFile(config.configPath), key) };
    }
    if (action === "set") {
        const key = args.positionals[1];
        const value = args.positionals.slice(2).join(" ");
        if (!key || value === "")
            throw new CliError("config set requires KEY VALUE");
        const data = readConfigFile(config.configPath);
        setPath(data, key, parseConfigValue(value));
        writeConfigFile(config.configPath, data);
        return { ok: true, config_path: config.configPath, [key]: getPath(data, key) };
    }
    throw new CliError("config action must be show, get, or set");
}
function redact(value) {
    return value.length <= 8 ? "***" : `${value.slice(0, 7)}...`;
}
function parseConfigValue(value) {
    if (value === "true")
        return true;
    if (value === "false")
        return false;
    if (value === "null")
        return null;
    if (/^-?\d+(\.\d+)?$/u.test(value))
        return Number(value);
    if (value.startsWith("{"))
        return JSON.parse(value);
    return value;
}
function getPath(data, key) {
    return key.split(".").reduce((current, segment) => {
        if (current && typeof current === "object" && segment in current) {
            return current[segment];
        }
        return undefined;
    }, data);
}
function setPath(data, key, value) {
    const parts = key.split(".");
    let current = data;
    for (const part of parts.slice(0, -1)) {
        if (!current[part] || typeof current[part] !== "object")
            current[part] = {};
        current = current[part];
    }
    current[parts[parts.length - 1]] = value;
}
function removeUndefined(value) {
    return Object.fromEntries(Object.entries(value)
        .filter(([, item]) => item !== undefined)
        .map(([key, item]) => [
        key,
        item && typeof item === "object" && !Array.isArray(item)
            ? removeUndefined(item)
            : item,
    ]));
}
