import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { parseArgv } from "../dist/args.js";
import { execute } from "../dist/commands.js";

function testConfig(configPath) {
  return {
    baseUrl: "https://memos.memtensor.cn/api/openmem/v1",
    configPath,
    defaults: {
      asyncMode: true,
      allowPublic: false,
    },
  };
}

async function withCwd(cwd, fn) {
  const previous = process.cwd();
  process.chdir(cwd);
  try {
    return await fn();
  } finally {
    process.chdir(previous);
  }
}

test("init --agent codex installs project hooks, skill, and state ignore", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memosx-init-codex-"));
  const configPath = path.join(dir, "config.json");
  const args = parseArgv(["init", "--agent", "codex", "--config", configPath]);

  const result = await withCwd(dir, () => execute(args, testConfig(configPath)));

  assert.equal(result.command, "init");
  assert.equal(result.result.agent_install.agents[0].agent, "codex");
  assert.match(
    fs.readFileSync(path.join(dir, ".codex", "hooks.json"), "utf8"),
    /UserPromptSubmit/,
  );
  assert.match(
    fs.readFileSync(path.join(dir, ".codex", "hooks", "memosx_memory.py"), "utf8"),
    /memosx search-memory failed/,
  );
  assert.match(
    fs.readFileSync(path.join(dir, ".codex", "skills", "memosx-cli", "SKILL.md"), "utf8"),
    /Routine per-turn memory retrieval/,
  );
  assert.match(
    fs.readFileSync(path.join(dir, ".gitignore"), "utf8"),
    /\.codex\/hooks\/\.memosx-state\//,
  );
  assert.ok(
    fs.statSync(path.join(dir, ".codex", "hooks", "memosx_memory.py")).mode & 0o111,
  );
});

test("init --agent pi installs project extension and skill", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memosx-init-pi-"));
  const configPath = path.join(dir, "config.json");
  const args = parseArgv(["init", "--agent", "pi", "--config", configPath]);

  const result = await withCwd(dir, () => execute(args, testConfig(configPath)));

  assert.equal(result.result.agent_install.agents[0].agent, "pi");
  assert.match(
    fs.readFileSync(path.join(dir, ".pi", "extensions", "memosx-memory.ts"), "utf8"),
    /before_agent_start/,
  );
  assert.match(
    fs.readFileSync(path.join(dir, ".pi", "skills", "memosx-cli", "SKILL.md"), "utf8"),
    /automatic per-turn/,
  );
});

test("init --agent all honors explicit project directory", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memosx-init-project-dir-"));
  const projectDir = path.join(dir, "target-project");
  const configPath = path.join(dir, "config.json");
  const args = parseArgv([
    "init",
    "--agent",
    "all",
    "--project-dir",
    projectDir,
    "--config",
    configPath,
  ]);

  const result = await execute(args, testConfig(configPath));

  assert.equal(result.result.agent_install.project_dir, projectDir);
  assert.ok(
    fs.existsSync(path.join(projectDir, ".pi", "extensions", "memosx-memory.ts")),
  );
  assert.ok(
    fs.existsSync(path.join(projectDir, ".codex", "hooks", "memosx_memory.py")),
  );
});

test("init --agent skips existing different files unless forced", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memosx-init-force-"));
  const configPath = path.join(dir, "config.json");
  const hooksPath = path.join(dir, ".codex", "hooks.json");
  fs.mkdirSync(path.dirname(hooksPath), { recursive: true });
  fs.writeFileSync(hooksPath, "custom hooks\n", "utf8");

  const args = parseArgv(["init", "--agent", "codex", "--config", configPath]);
  const result = await withCwd(dir, () => execute(args, testConfig(configPath)));
  const hookFile = result.result.agent_install.agents[0].files.find(
    (file) => file.path === ".codex/hooks.json",
  );

  assert.equal(hookFile.action, "skipped");
  assert.equal(fs.readFileSync(hooksPath, "utf8"), "custom hooks\n");

  const forceArgs = parseArgv([
    "init",
    "--agent",
    "codex",
    "--force",
    "--config",
    configPath,
  ]);
  await withCwd(dir, () => execute(forceArgs, testConfig(configPath)));
  assert.match(fs.readFileSync(hooksPath, "utf8"), /UserPromptSubmit/);
});
