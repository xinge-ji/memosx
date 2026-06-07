# memosx

TypeScript CLI for the MemOS OpenMem API.

The package exposes only one global command: `memosx`. It does not install or
shadow `memos`, and it does not provide alternate bin names.

Reference: https://memos-docs.openmem.net/cn/api_docs/start/overview

## Install

Install the global command directly from GitHub over HTTPS:

```bash
npm install -g https://github.com/xinge-ji/memosx/archive/refs/heads/main.tar.gz
```

For local development:

```bash
npm install
npm run build
npm link
```

Run locally before linking:

```bash
node dist/index.js --help
node dist/index.js search-memory "user preferences" --format agent --detail simple
```

## Configuration

Configuration is read from:

1. `MEMOS_CONFIG`
2. `$XDG_CONFIG_HOME/memosx/config.json`
3. `~/.config/memosx/config.json`
4. `~/.config/memos/config.json`
5. `~/.memos/config.yaml` from the existing MemOS CLI

Environment variables override file values:

- `MEMOS_API_KEY`
- `MEMOS_BASE_URL`
- `MEMOS_USER_ID`
- `MEMOS_CONVERSATION_ID`
- `MEMOS_SOURCE`
- `MEMOS_FRAMEWORK`
- `MEMOS_AGENT_ID`
- `MEMOS_APP_ID`

Create a config:

```bash
memosx init --api-key "$MEMOS_API_KEY" --user-id user_id --conversation-id memos-cli-default
```

## Agent Hooks

After `memosx` is available globally, run `init --agent` inside any project to
install project-local memory hooks and the matching skill:

```bash
cd /path/to/project
memosx init --agent pi
memosx init --agent codex
```

Use `all` to install both agents, or target another directory explicitly:

```bash
memosx init --agent all --project-dir /path/to/project
```

Installed files:

- Pi: `.pi/extensions/memosx-memory.ts` and `.pi/skills/memosx-cli/SKILL.md`
- Codex: `.codex/hooks.json`, `.codex/hooks/memosx_memory.py`, `.codex/skills/memosx-cli/SKILL.md`
- Codex also adds `.codex/hooks/.memosx-state/` to the project `.gitignore`

The hooks search memory before each user turn, inject the result as background
context, and persist the final user/assistant exchange with `add-message`.
Existing modified hook files are skipped by default; pass `--force` to replace
them with the packaged templates.

Default base URL:

```text
https://memos.memtensor.cn/api/openmem/v1
```

Default write behavior:

- `async_mode=true`
- `allow_public=false`

## API Commands

Core:

```bash
memosx add-message "User likes TypeScript" --format agent
memosx add-message '[{"role":"user","content":"question"},{"role":"assistant","content":"answer"}]'
memosx add-message --messages '[{"role":"user","content":"hello"}]'
memosx search-memory "TypeScript" --include-preference true --format agent --detail simple
memosx get-memory user_id --page 1 --size 10 --format json
memosx get-user-profile --include-tool-memory true --current 1 --size 20 --format agent
memosx delete-memory mem_123 --format json
memosx delete-memory --memory-ids mem_123,mem_456 --format json
memosx delete-memory --user-id user_id --format json
memosx add-feedback "good answer" --format json
```

Knowledgebase:

```bash
memosx create-kb "Docs" --description "Project docs"
memosx remove-kb kb_123
memosx add-kb-doc kb_123 --file README.md --type document
memosx add-kb-doc kb_123 --content "runbook text" --name runbook.md --type document
memosx get-kb-doc --knowledgebase-id kb_123 --type document --page 1 --page-size 20
memosx get-kb-doc --file-ids file_123,file_456
memosx delete-kb-doc file_123 file_456
```

Use `--dry-run --format json` to inspect the exact API payload without sending it.

## Command Map

- `add-message` -> `POST /add/message`
- `search-memory` -> `POST /search/memory`
- `get-memory` -> `POST /get/memory`
- `get-user-profile` -> `POST /get/memory`
- `delete-memory` -> `POST /delete/memory`
- `add-feedback` -> `POST /add/feedback`
- `create-kb` -> `POST /create/knowledgebase`
- `remove-kb` -> `POST /delete/knowledgebase`
- `add-kb-doc` -> `POST /add/knowledgebase-file`
- `get-kb-doc` -> `POST /get/knowledgebase-file`
- `delete-kb-doc` -> `POST /delete/knowledgebase-file`
