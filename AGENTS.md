# AGENTS.md

> This repository enforces a **model lock**. The full rules live in
> `.cursor/rules/00-model-lock.mdc`; the authoritative policy value lives in
> `.cursor/model-lock.json`; operator notes are in `.cursor/README.md`.

## 硬规则：模型锁定

锁定模型：**`claude-opus-5-thinking-max-fast`**（以 `.cursor/model-lock.json` 的 `lockedModel` 为准）。

完整规则见 `.cursor/rules/00-model-lock.mdc`（R1–R8）。最关键的四条：

1. **全程锁定模型。** 每一次会话、每一轮对话、每一个子任务都用锁定模型。上下文压缩、新建会话、任务切换都不是换模型的理由。
2. **禁止降智。** 不得因省钱、提速、限流、上下文过长或"任务看起来简单"而换用更弱的模型；同一模型下擅自降低 reasoning effort、跳过验证、不读文件就猜，同样违规。
3. **子 agent 一律 `model: inherit`。** 不得把需要推理的工作外包给默认使用快模型的子 agent。`subagentStart` 钩子会按 `.cursor/model-lock.json` 做实际拦截；被拦截后应改用 `inherit` 重派或自己动手，而不是去放宽策略。
4. **先声明，不一致就叫停。** 每个会话首次回复必须声明当前实际模型（云端用 `run-info` 核实，核实不了要直说）。一旦发现与锁定模型不一致，立即停止实质性工作并告知用户，等待指示。

未经用户明确指示，不得修改 `.cursor/model-lock.json`、`.cursor/hooks.json`、`.cursor/hooks/model_lock_guard.py` 或上述规则文件。

## 自定义子代理

`.cursor/agents/` 下有 10 个抖音小游戏并发开发角色（`dy-01`…`dy-10`）。子代理 `model` **没有** `auto` 取值；「复制当前属性」的正确写法是 `model: inherit`。说明见 `.cursor/agents/README.md`。

## 关于本项目

Python 项目，把《National Consumer Credit Protection Act 2009》(Cth) 第三章的部分条文规则化。入口是 `Evaluation.py`；`NCCPA.py` 是条文实现，`Definitions.py` 是法律概念与实体，`Unit_Testing.py` 是测试。唯一的非标准库依赖是 `tribool`。

改动法条相关逻辑时，请同步 `Unit_Testing.py`，并留意 README 中"仅供学术与测试用途"的免责声明。
