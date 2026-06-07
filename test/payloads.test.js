import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { parseArgv } from "../dist/args.js";
import {
  buildAddKbDocPayload,
  buildAddPayload,
  buildDeletePayload,
  buildFeedbackPayload,
  buildGetKbDocPayload,
  buildSearchPayload,
  buildUserProfilePayload,
} from "../dist/payloads.js";
import { formatOutput } from "../dist/format.js";

const config = {
  baseUrl: "https://memos.memtensor.cn/api/openmem/v1",
  configPath: "/tmp/memosx-test.json",
  defaults: {
    userId: "u1",
    conversationId: "c1",
    asyncMode: true,
    allowPublic: false,
  },
};

test("add-message maps a JSON messages array to /add/message payload defaults", () => {
  const args = parseArgv([
    "add-message",
    '[{"role":"user","content":"q"},{"role":"assistant","content":"a"}]',
  ]);
  const payload = buildAddPayload(args, config);
  assert.equal(payload.user_id, "u1");
  assert.equal(payload.conversation_id, "c1");
  assert.equal(payload.async_mode, true);
  assert.equal(payload.allow_public, false);
  assert.deepEqual(payload.messages, [
    { role: "user", content: "q" },
    { role: "assistant", content: "a" },
  ]);
});

test("search-memory uses official API fields without requiring conversation_id", () => {
  const args = parseArgv([
    "search-memory",
    "typescript",
    "--include-skill",
    "true",
    "--skill-limit-number",
    "5",
  ]);
  const payload = buildSearchPayload(args, {
    ...config,
    defaults: { ...config.defaults, conversationId: undefined },
  });
  assert.equal(payload.query, "typescript");
  assert.equal(payload.include_skill, true);
  assert.equal(payload.skill_limit_number, 5);
  assert.equal(payload.conversation_id, undefined);
});

test("delete-memory accepts official memory_ids field", () => {
  const args = parseArgv(["delete-memory", "--memory-ids", "mem1,mem2"]);
  assert.deepEqual(buildDeletePayload(args), { memory_ids: ["mem1", "mem2"] });
});

test("get-user-profile maps MCP profile defaults to /get/memory payload", () => {
  const args = parseArgv([
    "get-user-profile",
    "--include-tool-memory",
    "true",
    "--current",
    "2",
    "--size",
    "50",
  ]);
  assert.deepEqual(buildUserProfilePayload(args, config), {
    user_id: "u1",
    include_preference: true,
    include_tool_memory: true,
    current: 2,
    size: 50,
  });
});

test("get-user-profile rejects size above API max", () => {
  const args = parseArgv(["get-user-profile", "--size", "51"]);
  assert.throws(() => buildUserProfilePayload(args, config), /50 or less/);
});

test("add-feedback does not include add-message-only fields", () => {
  const args = parseArgv(["add-feedback", "good", "--feedback-time", "2026-06-06"]);
  const payload = buildFeedbackPayload(args, config);
  assert.equal(payload.feedback_content, "good");
  assert.equal(payload.feedback_time, "2026-06-06");
  assert.equal(payload.allow_public, false);
  assert.equal(payload.async_mode, undefined);
  assert.equal(payload.tags, undefined);
  assert.equal(payload.info, undefined);
});

test("add-kb-doc reads file content with document default type", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "memosx-kb-"));
  const filePath = path.join(dir, "note.md");
  fs.writeFileSync(filePath, "hello kb\n", "utf8");

  const args = parseArgv(["add-kb-doc", "kb1", "--file", filePath]);
  const payload = buildAddKbDocPayload(args);
  assert.equal(payload.knowledgebase_id, "kb1");
  assert.deepEqual(payload.file, [
    { name: "note.md", type: "document", content: "hello kb\n" },
  ]);
});

test("get-kb-doc rejects knowledgebase_id with file_ids", () => {
  const args = parseArgv(["get-kb-doc", "--knowledgebase-id", "kb1", "--file-ids", "file1"]);
  assert.throws(
    () => buildGetKbDocPayload(args),
    /either knowledgebase_id or file_ids/,
  );
});

test("agent formatter emits synthetic API records as background-only context", () => {
  const result = {
    code: 0,
    data: {
      memory_detail_list: [
        {
          id: "mem_1",
          memory_value: "fixture-memory-record-001: synthetic test data only",
          update_time: "2026-06-06",
        },
      ],
    },
    message: "ok",
  };
  const output = formatOutput("search-memory", result, "agent", "simple");
  assert.match(output, /<retrieved_memories>/);
  assert.match(output, /fixture-memory-record-001: synthetic test data only/);
  assert.doesNotMatch(output, /memos-context-v1/);
  assert.doesNotMatch(output, /# Policy/);
  assert.doesNotMatch(output, /# Records/);
  assert.doesNotMatch(output, /- memory:/);
});
