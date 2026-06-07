export function helpText(): string {
  return `Usage: memosx <command> [options]

MemOS OpenMem API CLI

Commands:
  init                 Write ~/.config/memosx/config.json and optional agent hooks
  config show|get|set  Manage local config
  add-message          Add message(s) via POST /add/message
  search-memory        Search memories via POST /search/memory
  get-memory           Get memories via POST /get/memory
  get-user-profile     Get consolidated user profile via POST /get/memory
  delete-memory        Delete memories via POST /delete/memory
  add-feedback         Add feedback via POST /add/feedback
  create-kb            Create knowledgebase via POST /create/knowledgebase
  remove-kb            Remove knowledgebase via POST /delete/knowledgebase
  add-kb-doc           Add KB document via POST /add/knowledgebase-file
  get-kb-doc           Get KB documents via POST /get/knowledgebase-file
  delete-kb-doc        Delete KB documents via POST /delete/knowledgebase-file

Core options:
  init
    --agent pi|codex|all --project-dir PATH --force
  add-message MESSAGE|JSON
    --message TEXT --messages JSON_ARRAY --role ROLE --conversation-id ID
    --agent-id ID --app-id ID --tags CSV --info JSON --allow-public BOOL
    --allow-knowledgebase-ids CSV --async-mode BOOL --input-file PATH
  search-memory QUERY
    --query TEXT --conversation-id ID --filter JSON --knowledgebase-ids CSV
    --memory-limit-number N --include-preference BOOL
    --preference-limit-number N --include-tool-memory BOOL
    --tool-memory-limit-number N --include-skill BOOL
    --skill-limit-number N --relativity NUMBER
  get-memory [USER_ID]
    --user-id ID --page N --size N --filter JSON
    --include-preference BOOL --include-tool-memory BOOL
  get-user-profile [USER_ID]
    --user-id ID --include-preference BOOL --include-tool-memory BOOL
    --current N --size N
  delete-memory [MEMORY_ID...]
    --memory-id ID --memory-ids CSV --user-id ID
  add-feedback CONTENT
    --content TEXT --feedback-content TEXT --conversation-id ID
    --feedback-time TEXT --agent-id ID --app-id ID --allow-public BOOL
    --allow-knowledgebase-ids CSV

Knowledgebase options:
  create-kb NAME
    --knowledgebase-name TEXT --name TEXT
    --knowledgebase-description TEXT --description TEXT
  remove-kb KNOWLEDGEBASE_ID
    --knowledgebase-id ID
  add-kb-doc KNOWLEDGEBASE_ID
    --knowledgebase-id ID --file PATH --file-json JSON_ARRAY
    --content TEXT --name TEXT --type document|skill
  get-kb-doc [KNOWLEDGEBASE_ID]
    --knowledgebase-id ID --type document|skill --page N --page-size N
    --file-id ID --file-ids CSV
  delete-kb-doc [FILE_ID...]
    --file-id ID --file-ids CSV

Global options:
  --api-key TEXT       Override MEMOS_API_KEY/config api_key
  --base-url TEXT      Override API base URL
  --config PATH        Override config path
  --format FORMAT      agent, json, markdown, or table (default: agent)
  --detail LEVEL       simple or detail (default: simple)
  --dry-run            Print request payload without calling API
  --help               Show help
`;
}
