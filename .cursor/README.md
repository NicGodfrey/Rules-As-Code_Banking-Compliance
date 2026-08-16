# 任务分区：模型锁定（Model Lock）

这个分区只干一件事：让本仓库的每一次 agent 会话都跑在同一个模型上，不降级、不降智。

当前锁定模型：**`claude-opus-5-thinking-max-fast`**（来自第一轮会话的实际模型）。

## 文件构成

| 文件 | 作用 | 谁读它 |
| --- | --- | --- |
| `model-lock.json` | 唯一权威策略：锁定哪个模型、是否强制、子 agent 允许列表 | 守卫脚本 |
| `rules/00-model-lock.mdc` | 给 agent 看的硬规则 R1–R8，`alwaysApply: true`，每次会话都加载 | Cursor Agent / Chat |
| `hooks.json` | 把守卫脚本挂到 `sessionStart` 和 `subagentStart` 两个时机 | Cursor |
| `hooks/model_lock_guard.py` | 实际执行拦截与规则注入 | Cursor 调起 |
| `agents/*.md` | 10 个抖音小游戏角色子代理，全部 `model: inherit`（复制父会话属性） | Cursor Task / 自动委托 |
| `agents/README.md` | 子代理目录说明：为何是 inherit 而非 auto | 人 |
| `../AGENTS.md` | 仓库根部的入口说明，指向本分区 | Cursor / CLI / 其他 agent |

## 能强制什么，不能强制什么

这一节请务必看完，否则会误以为模型已经被彻底锁死。

**仓库层能真正做到的（已经生效）**

- **子 agent 的模型会被真拦截。** `subagentStart` 钩子拿得到 `subagent_model`，不在允许列表里就返回 `permission: "deny"`，子 agent 起不来。这挡住了最常见的降智路径——主模型没变，但真正干活的子 agent 悄悄换成了快模型（内置的 `explore` 等类型默认就是用更快的模型）。
- **每个新会话都会被注入规则。** `sessionStart` 钩子注入 `additional_context`，加上 `rules/00-model-lock.mdc` 的 `alwaysApply: true`，两条独立通道保证规则不会漏。

**仓库层做不到的（必须你自己在客户端做）**

**没有任何提交进仓库的文件能强制主 agent 的模型。** 模型选择发生在客户端 / 账号 / 团队层：`.mdc` 的 frontmatter 只有 `description`、`globs`、`alwaysApply` 三个字段，没有 model；`AGENTS.md` 是纯 markdown，没有元数据；`.cursor/environment.json` 的 schema 也不含 model 字段。所以规则文件只能约束 agent 的**行为**（发现不对就叫停、不许外包给弱模型、必须声明模型），锁不住模型本身。

要真正锁住主模型，你需要做下面几件事：

1. **关掉 Auto。** Auto 就是 Cursor Router，官方文档明确写了它是逐请求路由的：选了 Auto，"the specific model can vary between turns"——同一段对话里模型都会变。在 model picker 里直接选中 `claude-opus-5-thinking-max-fast`，这个选择会跨会话保持（`Cmd + /` 可以循环切换模型）。
2. **检查团队有没有开 Impose Auto。** 团队管理员有一个 Impose Auto 开关：Soft 会让每个新会话默认回到 Auto（你还能手动切回来），Hard 会把 picker 直接锁死在 Auto。如果是 Hard，本分区的规则再严也没用，必须让管理员关掉。两者默认都是关闭的。
3. **Cloud Agent 要在创建时就选对模型。** 模型是 create-time 决定的：API 的 `POST /v1/agents` 有 `model.id`，而追加消息的 `POST /v1/agents/{id}/runs` **没有** model 字段。所以同一个 run 里追问不会换模型，但**新开一个 run 就要重新选一次**。没显式指定时的解析顺序是：你的用户默认模型 → 团队默认模型 → 系统默认。建议把 dashboard 里的用户默认模型也设成锁定模型。
4. **确认这个模型在你的套餐和团队白名单里。** 以下三种情况 Cursor 会自行 fall back 到"compatible model"：管理员屏蔽了该模型、你的套餐不含该模型、legacy request-based 套餐下模型需要 Max Mode 而你没开。特别注意 legacy request-based 套餐且未开 Max Mode 时，子 agent 会无视任何 model 配置一律用 Composer。
5. **CLI 单独配。** cursor-agent CLI 用 `--model` 或 `/model`，且只能全局配置（`~/.cursor/cli-config.json`），项目级 CLI 配置只允许 permissions。

## 日常操作

**换锁定模型**：改 `model-lock.json` 的 `lockedModel` 和 `lockedAt`，同步更新 `rules/00-model-lock.mdc` 顶部的锁定模型，然后在客户端 picker 里也换成同一个。三处要一致。

**正常的子 agent 被误拦了**：拦截消息里会打印它实际上报的模型 id。如果确认那不是降级（比如只是 id 写法不同），把该 id 加进 `allowedSubagentModels`。这个列表支持通配符，默认已包含 `*opus-5*` 来兼容不同写法的 opus-5 模型 id。

**临时只想记录不想拦截**：把 `mode` 改成 `"warn"`，并给 `logFile` 填一个路径（例如 `"/tmp/model-lock.log"`），这样只记录不阻断。查完记得改回 `"enforce"`。

**收紧到只认一个 id**：把 `allowedSubagentModels` 缩成 `["inherit"]`。

## 故障与安全性

Cursor 的钩子默认 fail-open：脚本缺失、崩溃、`python3` 不在 PATH，都只是拦截失效，动作照常放行，不会把你的 Cursor 卡死。守卫脚本内部也做了同样的保守处理——策略文件读不出来或解析失败一律放行，任何未预期异常也返回 allow。

只有一个例外要留意：Cursor 把**退出码 2 当作"阻止该操作"**。脚本因此避免了任何会以退出码 2 结束的路径（比如参数解析失败），`--event` 传错也只会放行。改脚本时请保持这个性质。

**Windows**：`hooks.json` 里写的是 `python3`。如果你的机器上只有 `python`，把两条 `command` 改成 `python .cursor/hooks/model_lock_guard.py --event ...`。改之前它只是静默失效（fail-open），不会报错，所以别以为没提示就是生效了。

**验证是否生效**：让 agent 起一个内置 `explore` 子 agent。如果分区工作正常，你会看到一条中文拦截消息，而不是子 agent 正常跑起来。云端 run 可以用 Cursor Cloud MCP 的 `run-info`，看返回的 `originalModelName` 是不是锁定模型。
