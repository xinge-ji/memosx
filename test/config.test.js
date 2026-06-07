import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { parseArgv } from "../dist/args.js";
import { loadConfig } from "../dist/config.js";

const MEMOS_ENV_KEYS = [
  "MEMOS_AGENT_ID",
  "MEMOS_API_KEY",
  "MEMOS_APP_ID",
  "MEMOS_BASE_URL",
  "MEMOS_CONFIG",
  "MEMOS_CONVERSATION_ID",
  "MEMOS_FRAMEWORK",
  "MEMOS_SOURCE",
  "MEMOS_USER_ID",
];

function withCleanMemosEnv(fn) {
  const previous = Object.fromEntries(
    MEMOS_ENV_KEYS.map((key) => [key, process.env[key]]),
  );
  for (const key of MEMOS_ENV_KEYS) delete process.env[key];
  try {
    return fn();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

test("loads legacy ~/.memos YAML shape from explicit config path", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memosx-"));
  const configPath = path.join(dir, "config.yaml");
  fs.writeFileSync(
    configPath,
    [
      "defaults:",
      "  conversation_id: memos-cli-default",
      "  user_id: user_id",
      "platform:",
      "  api_key: mpg-test",
      "  base_url: https://memos.memtensor.cn/api/openmem/v1",
      "",
    ].join("\n"),
  );

  const args = parseArgv(["config", "show", "--config", configPath]);
  const config = withCleanMemosEnv(() => loadConfig(args));
  assert.equal(config.apiKey, "mpg-test");
  assert.equal(config.baseUrl, "https://memos.memtensor.cn/api/openmem/v1");
  assert.equal(config.defaults.userId, "user_id");
  assert.equal(config.defaults.conversationId, "memos-cli-default");
});
