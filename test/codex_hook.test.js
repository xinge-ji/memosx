import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const repoRoot = path.resolve(".");
const hookPath = path.join(
  repoRoot,
  "templates",
  "codex",
  "hooks",
  "memosx_memory.py",
);

function makeFakeMemosx(dir) {
  const fake = path.join(dir, "memosx-fake.cjs");
  writeFileSync(
    fake,
    [
      "#!/usr/bin/env node",
      "const fs = require('node:fs');",
      "fs.appendFileSync(process.env.MEMOSX_TEST_LOG, JSON.stringify(process.argv.slice(2)) + '\\n');",
      "if (process.argv[2] === 'search-memory') {",
      "  console.log('<retrieved_memories>fixture memory</retrieved_memories>');",
      "}",
    ].join("\n"),
    "utf8",
  );
  chmodSync(fake, 0o755);
  return fake;
}

function runHook(eventName, input, env) {
  return spawnSync("python3", ["-X", "utf8", hookPath, eventName], {
    cwd: repoRoot,
    input: JSON.stringify(input),
    encoding: "utf8",
    env: { ...process.env, ...env },
  });
}

test("codex hook injects memosx search results and persists the turn", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "memosx-codex-hook-"));
  const logPath = path.join(dir, "memosx.log");
  const env = {
    MEMOSX_BIN: makeFakeMemosx(dir),
    MEMOSX_TEST_LOG: logPath,
    MEMOSX_CODEX_STATE_DIR: path.join(dir, "state"),
  };

  const search = runHook(
    "UserPromptSubmit",
    {
      cwd: repoRoot,
      session_id: "session-1",
      turn_id: "turn-1",
      prompt: "find prior memory",
    },
    env,
  );

  assert.equal(search.status, 0, search.stderr);
  const output = JSON.parse(search.stdout);
  assert.equal(output.hookSpecificOutput.hookEventName, "UserPromptSubmit");
  assert.match(output.hookSpecificOutput.additionalContext, /fixture memory/);

  const stop = runHook(
    "Stop",
    {
      cwd: repoRoot,
      session_id: "session-1",
      turn_id: "turn-1",
      messages: [
        { role: "system", content: "system instructions" },
        { role: "user", content: "first user prompt" },
        { role: "assistant", content: "first assistant answer" },
        { role: "tool", content: "tool result" },
        { role: "user", content: [{ type: "text", text: "second user prompt" }] },
        {
          role: "assistant",
          content: [
            { type: "reasoning", text: "hidden chain of thought" },
            { type: "text", text: "second assistant answer" },
          ],
        },
      ],
    },
    env,
  );

  assert.equal(stop.status, 0, stop.stderr);
  assert.deepEqual(JSON.parse(stop.stdout), { continue: true });

  const calls = readFileSync(logPath, "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(calls[0][0], "search-memory");
  assert.equal(calls[0][1], "find prior memory");
  assert.equal(calls[1][0], "add-message");

  const messages = JSON.parse(calls[1][calls[1].indexOf("--messages") + 1]);
  assert.deepEqual(messages, [
    { role: "user", content: "first user prompt" },
    { role: "assistant", content: "first assistant answer" },
    { role: "user", content: "second user prompt" },
    { role: "assistant", content: "second assistant answer" },
  ]);
});
