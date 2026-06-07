import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { optionBool, optionValues, optionValue } from "./args.js";
import { CliError } from "./errors.js";
import type { JsonObject, ParsedArgs } from "./types.js";

type AgentName = "pi" | "codex";
type InstallAction = "created" | "updated" | "unchanged" | "skipped";

type TemplateFile = {
  template: string;
  target: string;
  executable?: boolean;
};

const AGENT_FILES: Record<AgentName, TemplateFile[]> = {
  pi: [
    {
      template: "pi/extensions/memosx-memory.ts",
      target: ".pi/extensions/memosx-memory.ts",
    },
    {
      template: "skills/memosx-cli/SKILL.md",
      target: ".pi/skills/memosx-cli/SKILL.md",
    },
  ],
  codex: [
    {
      template: "codex/hooks.json",
      target: ".codex/hooks.json",
    },
    {
      template: "codex/hooks/memosx_memory.py",
      target: ".codex/hooks/memosx_memory.py",
      executable: true,
    },
    {
      template: "skills/memosx-cli/SKILL.md",
      target: ".codex/skills/memosx-cli/SKILL.md",
    },
  ],
};

export function installAgentsFromInit(args: ParsedArgs): JsonObject | undefined {
  const agents = parseAgents(args);
  if (agents.length === 0) return undefined;

  const projectDir = path.resolve(
    optionValue(args.options, "project-dir", "cwd") ?? process.cwd(),
  );
  const force = optionBool(args.options, "force") ?? false;

  return {
    project_dir: projectDir,
    agents: agents.map((agent) => installAgent(agent, projectDir, force)),
  };
}

function parseAgents(args: ParsedArgs): AgentName[] {
  const rawAgents = optionValues(args.options, "agent")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean);

  const selected = new Set<AgentName>();
  for (const raw of rawAgents) {
    if (raw === "all") {
      selected.add("pi");
      selected.add("codex");
    } else if (raw === "pi" || raw === "codex") {
      selected.add(raw);
    } else {
      throw new CliError("--agent must be pi, codex, or all");
    }
  }

  return [...selected];
}

function installAgent(agent: AgentName, projectDir: string, force: boolean): JsonObject {
  const files = AGENT_FILES[agent].map((file) =>
    writeTemplateFile(projectDir, file, force),
  );

  if (agent === "codex") {
    files.push(ensureGitignoreEntry(projectDir, ".codex/hooks/.memosx-state/"));
  }

  return { agent, files };
}

function writeTemplateFile(
  projectDir: string,
  file: TemplateFile,
  force: boolean,
): JsonObject {
  const targetPath = path.join(projectDir, file.target);
  const content = readTemplate(file.template);
  const result = writeManagedFile(targetPath, content, force);

  if (file.executable && result.action !== "skipped") {
    fs.chmodSync(targetPath, 0o755);
  }

  return {
    path: file.target,
    action: result.action,
    reason: result.reason,
  };
}

function writeManagedFile(
  targetPath: string,
  content: string,
  force: boolean,
): { action: InstallAction; reason?: string } {
  if (fs.existsSync(targetPath)) {
    const current = fs.readFileSync(targetPath, "utf8");
    if (current === content) return { action: "unchanged" };
    if (!force) {
      return {
        action: "skipped",
        reason: "file exists; pass --force to overwrite",
      };
    }
    fs.writeFileSync(targetPath, content, "utf8");
    return { action: "updated" };
  }

  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.writeFileSync(targetPath, content, "utf8");
  return { action: "created" };
}

function ensureGitignoreEntry(projectDir: string, entry: string): JsonObject {
  const gitignorePath = path.join(projectDir, ".gitignore");
  if (!fs.existsSync(gitignorePath)) {
    fs.writeFileSync(gitignorePath, `${entry}\n`, "utf8");
    return { path: ".gitignore", action: "created", entry };
  }

  const current = fs.readFileSync(gitignorePath, "utf8");
  const lines = current.split(/\r?\n/u).map((line) => line.trim());
  if (lines.includes(entry)) {
    return { path: ".gitignore", action: "unchanged", entry };
  }

  const prefix = current.endsWith("\n") || current.length === 0 ? "" : "\n";
  fs.appendFileSync(gitignorePath, `${prefix}${entry}\n`, "utf8");
  return { path: ".gitignore", action: "updated", entry };
}

function readTemplate(relativePath: string): string {
  const templatePath = fileURLToPath(
    new URL(`../templates/${relativePath}`, import.meta.url),
  );
  return fs.readFileSync(templatePath, "utf8");
}
