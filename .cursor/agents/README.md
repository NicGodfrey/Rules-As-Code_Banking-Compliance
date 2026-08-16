# 自动继承子代理（Auto / inherit）

本目录定义 **10 个项目级自定义子代理**，全部 `model: inherit`。

## 为什么是 inherit，不是 auto

Cursor 子代理 frontmatter 的 `model` **只接受**：

- `inherit` — 使用与父 agent **相同**的模型（复制当前会话属性）
- 具体模型 ID — 例如 `claude-opus-5-thinking-max-fast`

**没有** `auto` / `default` 这种合法取值。  
因此「auto 子代理 + 复制我当前的属性」在仓库里的正确写法就是：`model: inherit`。父会话若在 Auto / 某固定模型上，子代理会跟着走。

这与 `.cursor/model-lock.json` 的允许列表一致（`inherit` 在白名单内）。

## 10 个角色（面向抖音超休闲小游戏并发开发）

| 文件 | name | 职责 |
| --- | --- | --- |
| `dy-01-architect.md` | `dy-01-architect` | 目录骨架、模块边界、共享类型 |
| `dy-02-engine.md` | `dy-02-engine` | 主循环、时钟、场景状态机 |
| `dy-03-input.md` | `dy-03-input` | 触控 / 滑动 / 点击输入 |
| `dy-04-entities.md` | `dy-04-entities` | 实体与碰撞 |
| `dy-05-spawn.md` | `dy-05-spawn` | 刷怪 / 节奏曲线 |
| `dy-06-score.md` | `dy-06-score` | 分数、连击、结算 |
| `dy-07-ui.md` | `dy-07-ui` | 菜单、HUD、结算页 |
| `dy-08-audio.md` | `dy-08-audio` | 音效与静音 |
| `dy-09-douyin.md` | `dy-09-douyin` | 抖音小游戏 `tt` API 适配层 |
| `dy-10-fx.md` | `dy-10-fx` | 粒子、反馈、动效抛光 |

均设置 `is_background: true`，便于父 agent 一次并行拉起。

## 使用方式

在 Agent 对话里直接委托，例如：「用 `dy-02-engine` 实现主循环」。  
父 agent 也可通过 Task 工具按 `name` 委托；只要父会话模型与锁定一致，子代理经 hook 校验后会以 `inherit` 通过。

## 注意

若父会话实际模型 ≠ `.cursor/model-lock.json` 的 `lockedModel`，按硬规则应先对齐模型或由你显式豁免，再启动这些子代理去做实质性开发。
