import { CliError } from "./errors.js";
const SHORT_OPTIONS = {
    m: "message",
    q: "query",
    f: "format",
};
export function parseArgv(argv) {
    const positionals = [];
    const options = {};
    let command;
    for (let i = 0; i < argv.length; i += 1) {
        const token = argv[i];
        if (token === "--") {
            positionals.push(...argv.slice(i + 1));
            break;
        }
        if (token.startsWith("--")) {
            const [rawKey, inlineValue] = token.slice(2).split(/=(.*)/s, 2);
            const key = normalizeKey(rawKey);
            if (inlineValue !== undefined) {
                setOption(options, key, inlineValue);
                continue;
            }
            const next = argv[i + 1];
            if (next !== undefined && !next.startsWith("-")) {
                setOption(options, key, next);
                i += 1;
            }
            else {
                setOption(options, key, true);
            }
            continue;
        }
        if (token.startsWith("-") && token.length > 1) {
            const short = token.slice(1);
            const key = SHORT_OPTIONS[short];
            if (!key) {
                throw new CliError(`Unknown short option -${short}`);
            }
            const next = argv[i + 1];
            if (next !== undefined && !next.startsWith("-")) {
                setOption(options, key, next);
                i += 1;
            }
            else {
                setOption(options, key, true);
            }
            continue;
        }
        if (!command) {
            command = token;
        }
        else {
            positionals.push(token);
        }
    }
    return { command, positionals, options };
}
function setOption(options, key, value) {
    const current = options[key];
    if (current === undefined) {
        options[key] = value;
    }
    else if (Array.isArray(current)) {
        current.push(String(value));
    }
    else {
        options[key] = [String(current), String(value)];
    }
}
export function normalizeKey(key) {
    return key.replace(/_/g, "-");
}
export function optionValue(options, ...keys) {
    for (const key of keys.map(normalizeKey)) {
        const value = options[key];
        if (Array.isArray(value))
            return value[value.length - 1];
        if (typeof value === "string")
            return value;
        if (value === true)
            return "true";
    }
    return undefined;
}
export function optionValues(options, ...keys) {
    const out = [];
    for (const key of keys.map(normalizeKey)) {
        const value = options[key];
        if (Array.isArray(value))
            out.push(...value.map(String));
        else if (typeof value === "string")
            out.push(value);
        else if (value === true)
            out.push("true");
    }
    return out;
}
export function optionBool(options, key, fallback) {
    const value = optionValue(options, key);
    if (value === undefined)
        return fallback;
    if (["1", "true", "yes", "y", "on"].includes(value.toLowerCase())) {
        return true;
    }
    if (["0", "false", "no", "n", "off"].includes(value.toLowerCase())) {
        return false;
    }
    throw new CliError(`Option --${key} must be true or false`);
}
export function optionInt(options, key) {
    const value = optionValue(options, key);
    if (value === undefined)
        return undefined;
    const parsed = Number.parseInt(value, 10);
    if (!Number.isFinite(parsed) || String(parsed) !== value) {
        throw new CliError(`Option --${key} must be an integer`);
    }
    return parsed;
}
export function optionFloat(options, key) {
    const value = optionValue(options, key);
    if (value === undefined)
        return undefined;
    const parsed = Number.parseFloat(value);
    if (!Number.isFinite(parsed)) {
        throw new CliError(`Option --${key} must be a number`);
    }
    return parsed;
}
export function outputFormat(options) {
    const value = optionValue(options, "format") ?? "agent";
    if (["agent", "json", "markdown", "table"].includes(value)) {
        return value;
    }
    throw new CliError("--format must be agent, json, markdown, or table");
}
export function detailLevel(options) {
    const value = optionValue(options, "detail") ?? "simple";
    if (["simple", "detail"].includes(value))
        return value;
    throw new CliError("--detail must be simple or detail");
}
export function positionalText(positionals) {
    return positionals.length > 0 ? positionals.join(" ") : undefined;
}
