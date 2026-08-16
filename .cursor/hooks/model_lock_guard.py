#!/usr/bin/env python3
"""Enforce the repository model lock defined in .cursor/model-lock.json.

Wired into Cursor's sessionStart and subagentStart hooks by .cursor/hooks.json.
See .cursor/rules/00-model-lock.mdc for the rules this script backs.

Cursor hooks fail open: if this script is missing, crashes, or the interpreter
is unavailable, the action proceeds unblocked. Any unreadable policy is
therefore treated as "no policy" rather than "deny everything".
"""

from __future__ import annotations

import fnmatch
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

POLICY_PATH = Path(__file__).resolve().parent.parent / "model-lock.json"

DEFAULT_POLICY = {
    "lockedModel": "",
    "mode": "enforce",
    "allowedSubagentModels": ["inherit"],
    "allowUnverifiableSubagentModel": False,
    "logFile": None,
}


def emit(payload: dict) -> None:
    json.dump(payload, sys.stdout, ensure_ascii=False)
    sys.stdout.write("\n")
    sys.exit(0)


def load_policy() -> dict | None:
    try:
        raw = json.loads(POLICY_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(raw, dict):
        return None
    policy = dict(DEFAULT_POLICY)
    policy.update(raw)
    return policy


def read_event_input() -> dict:
    try:
        payload = json.loads(sys.stdin.read() or "{}")
    except ValueError:
        return {}
    return payload if isinstance(payload, dict) else {}


def log(policy: dict, message: str) -> None:
    destination = policy.get("logFile")
    if not destination:
        return
    try:
        stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
        with open(destination, "a", encoding="utf-8") as handle:
            handle.write(f"{stamp} {message}\n")
    except OSError:
        pass


def handle_session_start(policy: dict) -> None:
    locked = str(policy.get("lockedModel") or "").strip()
    if not locked:
        emit({})
    emit(
        {
            "additional_context": (
                f"【硬规则·模型锁定】本仓库锁定模型为 {locked}"
                "（见 .cursor/rules/00-model-lock.mdc 与 .cursor/model-lock.json）。"
                "本次会话及后续所有轮次必须使用该模型；禁止切换到更弱/更快/更便宜的模型；"
                "禁止降低 reasoning effort 或跳过验证；子 agent 一律 model: inherit。"
                "首次回复必须声明当前实际模型（云端用 cursor-cloud run-info 核实，无法核实要直说）；"
                "若与锁定模型不一致，立即停止实质性工作并告知用户。"
            ),
            "env": {"CURSOR_LOCKED_MODEL": locked},
        }
    )


def handle_subagent_start(policy: dict, event: dict) -> None:
    model = str(event.get("subagent_model") or "").strip()
    subagent_type = str(event.get("subagent_type") or "unknown")
    allowed = policy.get("allowedSubagentModels") or ["inherit"]
    enforcing = str(policy.get("mode") or "enforce") == "enforce"

    if model and any(fnmatch.fnmatch(model, pattern) for pattern in allowed):
        emit({"permission": "allow"})

    if not model and policy.get("allowUnverifiableSubagentModel"):
        emit({"permission": "allow"})

    reported = model or "(未上报 / not reported)"
    log(policy, f"subagentStart type={subagent_type} model={reported} enforcing={enforcing}")

    if not enforcing:
        emit({"permission": "allow"})

    locked = policy.get("lockedModel") or "未设置"
    emit(
        {
            "permission": "deny",
            "user_message": (
                f"模型锁定拦截：子 agent「{subagent_type}」将使用的模型为 {reported}，"
                f"不在允许列表 {allowed} 内（锁定模型：{locked}）。\n"
                "处理方式：\n"
                "  1. 以 model: inherit 重新派发该子 agent；或\n"
                "  2. 由主 agent 自己完成这项工作，不要外包；或\n"
                f"  3. 若确认 {reported} 不算降级，由用户把它加入 "
                ".cursor/model-lock.json 的 allowedSubagentModels。"
            ),
        }
    )


def parse_event(argv: list[str]) -> str:
    for index, token in enumerate(argv):
        if token == "--event" and index + 1 < len(argv):
            return argv[index + 1]
        if token.startswith("--event="):
            return token.split("=", 1)[1]
    return ""


def main() -> None:
    # Cursor reads exit code 2 as "block the action", so every unexpected path
    # here must end in an explicit allow rather than an interpreter error.
    event = parse_event(sys.argv[1:])
    if event not in ("session-start", "subagent-start"):
        emit({"permission": "allow"})

    policy = load_policy()
    if policy is None:
        emit({} if event == "session-start" else {"permission": "allow"})

    if event == "session-start":
        handle_session_start(policy)
    else:
        handle_subagent_start(policy, read_event_input())


if __name__ == "__main__":
    try:
        main()
    except Exception:  # a bug in the guard must never block the agent
        emit({"permission": "allow"})
