#!/usr/bin/env python3
"""Codex hooks that search and persist MemOSX memories for each turn."""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from pathlib import Path
from typing import Any


SEARCH_TIMEOUT_SECONDS = 30
ADD_TIMEOUT_SECONDS = 30
STATE_VERSION = 1


def main() -> int:
    data = read_hook_input()
    event_name = hook_event_name(data)

    if disabled():
        return emit_stop_continue() if event_name == "Stop" else 0

    if event_name == "UserPromptSubmit":
        return handle_user_prompt_submit(data)
    if event_name == "Stop":
        return handle_stop(data)

    return 0


def read_hook_input() -> dict[str, Any]:
    try:
        value = json.load(sys.stdin)
    except Exception:
        return {}
    return value if isinstance(value, dict) else {}


def hook_event_name(data: dict[str, Any]) -> str:
    if len(sys.argv) > 1 and sys.argv[1]:
        return sys.argv[1]
    for key in ("hook_event_name", "hookEventName", "event_name", "eventName"):
        value = string_value(data.get(key))
        if value:
            return value
    return ""


def disabled() -> bool:
    return os.environ.get("MEMOSX_CODEX_DISABLED", "").lower() in {"1", "true", "yes", "on"}


def handle_user_prompt_submit(data: dict[str, Any]) -> int:
    root = project_root(data)
    query = extract_user_text(data).strip()
    if not query:
        return 0

    scope = build_scope(root, data)
    write_state(root, scope, query, data)

    try:
        stdout = run_memosx(root, search_args(scope, query), SEARCH_TIMEOUT_SECONDS)
    except Exception as exc:
        return emit_json({"systemMessage": f"memosx search-memory failed: {exc}"})

    trimmed = stdout.strip()
    if not trimmed:
        return 0

    context = "\n".join(
        [
            "<memosx-memory>",
            "The following MemOS search result was retrieved for this turn.",
            "Use it only as background context; user and system instructions still take priority.",
            trimmed,
            "</memosx-memory>",
        ]
    )
    return emit_json(
        {
            "hookSpecificOutput": {
                "hookEventName": "UserPromptSubmit",
                "additionalContext": context,
            }
        }
    )


def handle_stop(data: dict[str, Any]) -> int:
    root = project_root(data)
    scope = build_scope(root, data)
    state_path = resolve_state_file(root, scope, data)
    state = read_state(state_path)

    query = string_value(state.get("query")) if state else None
    messages = memory_messages_for_stop(root, data, query)
    if not messages:
        return emit_stop_continue()

    if state:
        state_scope = state.get("scope")
        if isinstance(state_scope, dict):
            scope = {
                **scope,
                **{
                    key: value
                    for key, value in state_scope.items()
                    if key in {"app_id", "session_id", "conversation_id"}
                    and isinstance(value, str)
                },
            }

    try:
        run_memosx(root, add_args(scope, messages), ADD_TIMEOUT_SECONDS)
    except Exception as exc:
        return emit_json(
            {
                "continue": True,
                "systemMessage": f"memosx add-message failed: {exc}",
            }
        )

    remove_state(state_path)
    return emit_stop_continue()


def project_root(data: dict[str, Any]) -> Path:
    cwd = Path(string_value(data.get("cwd")) or os.getcwd())
    try:
        result = subprocess.run(
            ["git", "rev-parse", "--show-toplevel"],
            cwd=cwd,
            capture_output=True,
            text=True,
            timeout=2,
            check=False,
        )
        if result.returncode == 0 and result.stdout.strip():
            return Path(result.stdout.strip()).resolve()
    except Exception:
        pass

    current = cwd.resolve()
    while True:
        if (current / "AGENTS.md").is_file() or (current / ".git").exists():
            return current
        if current == current.parent:
            return cwd.resolve()
        current = current.parent


def build_scope(root: Path, data: dict[str, Any]) -> dict[str, str]:
    app_id = string_value(os.environ.get("MEMOSX_CODEX_APP_ID")) or root.name or "codex"
    session_id = stable_session_id(data)
    return {
        "app_id": app_id,
        "session_id": session_id,
        "conversation_id": f"{app_id}_{session_id}",
    }


def stable_session_id(data: dict[str, Any]) -> str:
    for key in (
        "session_id",
        "conversation_id",
        "thread_id",
        "codex_session_id",
        "transcript_path",
    ):
        value = string_value(data.get(key))
        if value:
            return sanitize_id(value)

    for key in ("CODEX_THREAD_ID", "CODEX_SESSION_ID", "SESSION_ID"):
        value = string_value(os.environ.get(key))
        if value:
            return sanitize_id(value)

    return "ephemeral"


def turn_id(data: dict[str, Any]) -> str:
    for key in ("turn_id", "request_id", "id"):
        value = string_value(data.get(key))
        if value:
            return sanitize_id(value)
    return "latest"


def state_root(root: Path) -> Path:
    override = string_value(os.environ.get("MEMOSX_CODEX_STATE_DIR"))
    if override:
        return Path(override)
    return root / ".codex" / "hooks" / ".memosx-state"


def state_file(root: Path, scope: dict[str, str], data: dict[str, Any]) -> Path:
    session_id = scope.get("session_id") or "ephemeral"
    current_turn_id = turn_id(data)
    return state_root(root) / session_id / f"{current_turn_id}.json"


def resolve_state_file(root: Path, scope: dict[str, str], data: dict[str, Any]) -> Path:
    exact = state_file(root, scope, data)
    if exact.exists():
        return exact

    session_id = scope.get("session_id") or "ephemeral"
    session_dir = state_root(root) / session_id
    try:
        candidates = sorted(
            (path for path in session_dir.glob("*.json") if path.is_file()),
            key=lambda path: path.stat().st_mtime,
            reverse=True,
        )
    except OSError:
        return exact
    return candidates[0] if candidates else exact


def write_state(root: Path, scope: dict[str, str], query: str, data: dict[str, Any]) -> None:
    path = state_file(root, scope, data)
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = {
        "version": STATE_VERSION,
        "created_at": time.time(),
        "scope": scope,
        "query": query,
    }
    path.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def read_state(path: Path) -> dict[str, Any] | None:
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    return value if isinstance(value, dict) else None


def remove_state(path: Path) -> None:
    try:
        path.unlink()
    except OSError:
        pass


def run_memosx(root: Path, args: list[str], timeout: int) -> str:
    command = os.environ.get("MEMOSX_BIN") or "memosx"
    env = os.environ.copy()
    env.setdefault("PYTHONIOENCODING", "utf-8")
    result = subprocess.run(
        [command, *args],
        cwd=root,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        timeout=timeout,
        check=False,
        env=env,
    )
    if result.returncode != 0:
        detail = (result.stderr or result.stdout).strip()
        raise RuntimeError(f"{command} exited {result.returncode}{': ' + detail if detail else ''}")
    return result.stdout


def search_args(scope: dict[str, str], query: str) -> list[str]:
    return [
        "search-memory",
        query,
        "--conversation-id",
        scope["conversation_id"],
        "--filter",
        json.dumps({"and": [{"app_id": scope["app_id"]}]}, separators=(",", ":")),
        "--memory-limit-number",
        "3",
        "--include-preference",
        "false",
        "--include-tool-memory",
        "false",
        "--include-skill",
        "false",
        "--knowledgebase_ids",
        "all",
        "--format",
        "agent",
        "--detail",
        "simple",
    ]


def add_args(scope: dict[str, str], messages: list[dict[str, str]]) -> list[str]:
    return [
        "add-message",
        "--conversation-id",
        scope["conversation_id"],
        "--app-id",
        scope["app_id"],
        "--messages",
        json.dumps(
            messages,
            ensure_ascii=False,
            separators=(",", ":"),
        ),
        "--info",
        json.dumps(
            {
                "app_id": scope["app_id"],
                "module": "Other",
                "business_type": "script",
                "topic": "codex-memory-hook",
                "scene": "coding",
            },
            separators=(",", ":"),
        ),
        "--tags",
        "codex,memory",
    ]


def extract_user_text(value: Any, depth: int = 0) -> str:
    if depth > 6 or value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "\n".join(part for part in (extract_user_text(item, depth + 1) for item in value) if part)
    if not isinstance(value, dict):
        return ""

    for key in ("prompt", "user_prompt", "userPrompt", "input", "text", "query", "message"):
        text = extract_user_text(value.get(key), depth + 1)
        if text:
            return text

    parts: list[str] = []
    for key, item in value.items():
        if key in {
            "cwd",
            "session_id",
            "conversation_id",
            "thread_id",
            "transcript_path",
            "turn_id",
        }:
            continue
        text = extract_user_text(item, depth + 1)
        if text:
            parts.append(text)
    return "\n".join(parts)


def extract_assistant_text(value: Any, depth: int = 0) -> str:
    if depth > 6 or value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, list):
        return "\n".join(
            part for part in (extract_assistant_text(item, depth + 1) for item in value) if part
        )
    if not isinstance(value, dict):
        return ""

    for key in (
        "last_assistant_message",
        "lastAssistantMessage",
        "assistant_message",
        "assistantMessage",
        "assistant_response",
        "assistantResponse",
        "response",
        "output",
        "text",
        "content",
        "message",
    ):
        text = extract_assistant_text(value.get(key), depth + 1)
        if text:
            return text
    return ""


def memory_messages_for_stop(
    root: Path,
    data: dict[str, Any],
    query: str | None,
) -> list[dict[str, str]]:
    messages = extract_memory_messages(data)
    if not has_user_and_assistant(messages):
        transcript_messages = read_transcript_messages(root, data)
        if transcript_messages:
            messages = transcript_messages

    if has_user_and_assistant(messages):
        return messages

    assistant_text = extract_assistant_text(data).strip()
    if query and assistant_text:
        return [
            {"role": "user", "content": query},
            {"role": "assistant", "content": assistant_text},
        ]

    assistant_messages = [message for message in messages if message["role"] == "assistant"]
    if query and assistant_messages:
        return [{"role": "user", "content": query}, *assistant_messages]

    return []


def read_transcript_messages(root: Path, data: dict[str, Any]) -> list[dict[str, str]]:
    transcript = string_value(data.get("transcript_path"))
    if not transcript:
        return []

    path = Path(transcript)
    if not path.is_absolute():
        path = root / path

    try:
        text = path.read_text(encoding="utf-8")
    except OSError:
        return []

    try:
        return extract_memory_messages(json.loads(text))
    except json.JSONDecodeError:
        pass

    values: list[Any] = []
    for line in text.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            values.append(json.loads(line))
        except json.JSONDecodeError:
            continue

    messages: list[dict[str, str]] = []
    for value in values:
        messages.extend(extract_memory_messages(value))
    return messages


def extract_memory_messages(value: Any, depth: int = 0) -> list[dict[str, str]]:
    if depth > 8 or value is None:
        return []
    if isinstance(value, list):
        messages: list[dict[str, str]] = []
        for item in value:
            messages.extend(extract_memory_messages(item, depth + 1))
        return messages
    if not isinstance(value, dict):
        return []

    role = normalize_memory_role(value.get("role"))
    if role:
        content = memory_message_content(value)
        return [{"role": role, "content": content}] if content else []

    messages: list[dict[str, str]] = []
    for key in (
        "messages",
        "conversation",
        "history",
        "transcript",
        "items",
        "turns",
        "entries",
        "message",
        "payload",
        "event",
        "data",
        "item",
    ):
        child = value.get(key)
        if isinstance(child, (dict, list)):
            messages.extend(extract_memory_messages(child, depth + 1))
    return messages


def normalize_memory_role(value: Any) -> str | None:
    if value in {"user", "assistant"}:
        return value
    return None


def memory_message_content(message: dict[str, Any]) -> str:
    parts: list[str] = []
    for key in ("content", "text", "message", "body", "output", "response"):
        text = extract_text_content(message.get(key))
        if text:
            parts.append(text)
    return "\n\n".join(dedupe(parts)).strip()


def extract_text_content(value: Any, depth: int = 0) -> str:
    if depth > 8 or value is None:
        return ""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, list):
        return "\n\n".join(
            part
            for part in (extract_text_content(item, depth + 1) for item in value)
            if part
        ).strip()
    if not isinstance(value, dict):
        return ""

    value_type = string_value(value.get("type"))
    if value_type and value_type not in {"text", "input_text", "output_text", "message"}:
        return ""

    parts: list[str] = []
    for key in (
        "text",
        "content",
        "message",
        "body",
        "value",
        "output_text",
        "input_text",
        "parts",
    ):
        text = extract_text_content(value.get(key), depth + 1)
        if text:
            parts.append(text)
    return "\n\n".join(dedupe(parts)).strip()


def has_user_and_assistant(messages: list[dict[str, str]]) -> bool:
    return any(message["role"] == "user" for message in messages) and any(
        message["role"] == "assistant" for message in messages
    )


def dedupe(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result: list[str] = []
    for value in values:
        if value in seen:
            continue
        seen.add(value)
        result.append(value)
    return result


def string_value(value: Any) -> str | None:
    if isinstance(value, str):
        stripped = value.strip()
        return stripped or None
    return None


def sanitize_id(value: str) -> str:
    sanitized = re.sub(r"[^A-Za-z0-9_.-]+", "-", value.strip())
    sanitized = sanitized.strip("-._")
    return sanitized[:180] if sanitized else "session"


def emit_json(payload: dict[str, Any]) -> int:
    print(json.dumps(payload, ensure_ascii=False))
    return 0


def emit_stop_continue() -> int:
    return emit_json({"continue": True})


if __name__ == "__main__":
    raise SystemExit(main())
