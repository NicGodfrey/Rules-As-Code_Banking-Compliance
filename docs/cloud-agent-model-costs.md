# Cloud Agent 各模型调用成本（2026-08-16）

本文整理 **Cursor Cloud Agents**（原 Background Agents）按所选模型计费的现行费率。价格来自 Cursor 官方文档，单位均为 **美元 / 百万 token（$/1M tokens）**。

官方口径：

> Cloud Agents 按所选模型的 API 定价收费。你可以选择上下文窗口大小；更大的窗口会增加 token 用量和成本。首次使用时需要设置支出上限。

- 没有单独的 VM / 桌面 / Computer Use 按时计费。
- [Builds](https://cursor.com/docs/cloud-agent/builds.md)（预构建环境快照）**不另收费**。
- Cloud Agents 与 IDE Agent / Chat **共用同一套用量池和同一张价目表**。
- Cloud Agents 只提供 **精选模型子集**；完整可选列表以 `GET https://api.cursor.com/v1/models` 为准。
- Automations 会创建 Cloud Agent，按同样费率计费，且 **始终使用该模型的最大上下文窗口**（没有窗口开关）。

主价目表：[Models & Pricing](https://cursor.com/docs/models-and-pricing.md)  
中文版：[模型与价格](https://cursor.com/cn/docs/models-and-pricing.md)  
Cloud Agent 计费：[Cloud Agents](https://cursor.com/docs/cloud-agent.md#billing)

---

## 1. 怎么计费

### 1.1 两个用量池（每月随账单周期重置）

| 用量池 | 覆盖模型 | 计费方式 |
| --- | --- | --- |
| **Cursor Models** | Grok 4.6、Grok 4.5、Composer 2.5 | 套餐内额度更宽；超额按下列第一方费率 |
| **Other Models** | 第三方模型（Anthropic / OpenAI / Google / Moonshot / Z.ai 等） | 按该模型 API 价从该池扣减 |

未用完的额度 **不结转**。

### 1.2 个人套餐含第三方额度

| 套餐 | 月费 | Other Models 含额 | Cursor Models | Cloud Agents |
| --- | ---: | ---: | --- | --- |
| Hobby | 免费 | 有限 | 有限 / Composer | 不可用（需付费套餐） |
| Start（仅印度） | ₹649/月（含税） | **$0** | 充足（仅非 Fast，Grok 固定 medium） | 可用（仅 Cursor 模型） |
| Pro | $20 | $20 | 充足 | 可用 |
| Pro Plus | $60 | $70 | 充足 | 可用 |
| Ultra | $200 | $400 | 充足 | 可用 |

超额后可开 **按需用量（on-demand）**，费率与上表相同，质量和速度不会降级。个人套餐官方表述为「按 API 价、无加价」。

### 1.3 Teams / Enterprise 额外项

| 项目 | 金额 | 说明 |
| --- | ---: | --- |
| Teams Standard | $40/席/月 | 席位内含两池额度；按需默认开启 |
| Teams Premium | $120/席/月 | Agent 限额为 Standard 的 **5 倍** |
| **Cursor Token Rate** | **$0.25 / 1M tokens** | 仅第三方模型；叠加在 API 价上（含 included / on-demand / BYOK；input + output + cache 都算） |
| 美国数据驻留 | 符合条件的模型 **+10%** | 见 [Privacy and Data Governance](https://cursor.com/docs/enterprise/privacy-and-data-governance.md) |

**免收 Token Rate**：Auto Cost，以及第一方 Grok 4.6 / Grok 4.5 / Composer 2.5。

额度按席位分配，**成员之间不共享**。Enterprise 可买合同期内的池化用量。

### 1.4 Cloud Agent 特有的成本杠杆

1. **上下文窗口**：Cloud 可选窗口；窗口越大，每轮 input / cache 越多。
2. **Automations = 最大窗口**，没有开关。
3. **Fast / 高 effort**（如 Grok `xhigh`、thinking 变体）会显著增加 output token。
4. **子代理**：Explore / Bash / Browser 会自动选模型；自定义子代理默认 `inherit` 父模型。
5. **CI autofix**（Teams）：Agent 自己开的 PR 失败时可能再跑最多约 10 次 follow-up。
6. 首次使用 Cloud Agent 必须设支出上限；硬上限下大约还要留 **~$2** 余量，否则新 run 可能起不来。
7. 官方提到过环境 **首次 setup 有促销免费次数**（论坛说明，非正式价目表）。

用量查询：`GET /v1/agents/{id}/usage` 返回 `inputTokens` / `outputTokens` / `cacheWriteTokens` / `cacheReadTokens`。

---

## 2. 一眼看档位（按 output 价）

长会话里 output 通常是最贵的一项。下表按 **标准档 output** 分组（Fast / 长上下文另算）。

| 档位 | 代表模型 | Output $/1M | 用量池 |
| --- | --- | ---: | --- |
| 极低 | GPT-5.6 Luna、GPT-5.4 Nano、GPT-5 Mini | 1.20–2.00 | Other |
| 低（第一方） | **Composer 2.5** | **2.50** | Cursor |
| 低（第三方） | Gemini 2.5/3/3.7 Flash、Haiku 4.5、Kimi K2.7 | 2.50–5.00 | Other |
| 中（第一方） | **Grok 4.5 / 4.6**、Auto Cost | **6.00** | Cursor / 固定价 |
| 中（第三方） | Sonnet 5、Terra、Gemini Pro、Kimi K3、Sonnet 4.x | 10–15 | Other |
| Fast 第一方 | Grok Fast 12；Composer Fast 15 | 12–15 | Cursor |
| 前沿 | Opus 4.x / 5、GPT-5.5、GPT-5.6 Sol | 25–30 | Other |
| 高价 | Claude Fable 5、Opus 5 Fast | 50 | Other |
| 极高 | Claude Opus 4.7 Fast | 150 | Other |

---

## 3. Cursor 第一方模型（Cloud Agent 常用）

免 Token Rate。Fast 是 Pro 及以上的产品默认速度档（Start 强制非 Fast）。

| 模型 | Input | Cache write | Cache read | Output | 备注 |
| --- | ---: | ---: | ---: | ---: | --- |
| Composer 2.5 | 0.50 | — | 0.20 | 2.50 | 第一方最便宜；适合日常 Cloud 任务 |
| Composer 2.5 Fast | 3.00 | — | 0.50 | 15.00 | 产品默认 Fast；比多数同类 Fast 便宜 |
| Grok 4.5 | 2.00 | — | 0.50 | 6.00 | 与 4.6 标准档同价 |
| Grok 4.5 Fast | 4.00 | — | 1.00 | 12.00 | 帮助页曾写 output $18，**以价目表 $12 为准** |
| Grok 4.6 | 2.00 | — | 0.50 | 6.00 | 2026-08-12 起一周 **5 折** |
| Grok 4.6 Fast | 4.00 | — | 1.00 | 12.00 | 同上 5 折；Pro+ 默认 Fast |

**Grok 4.6 首周折扣（仍有效到约 2026-08-19）**

| 档位 | 原价 Input / Cache read / Output | 5 折后 |
| --- | --- | --- |
| Standard | 2.00 / 0.50 / 6.00 | **1.00 / 0.25 / 3.00** |
| Fast | 4.00 / 1.00 / 12.00 | **2.00 / 0.50 / 6.00** |

博客同时写过首周 **2× included usage**。两则促销并行，均从 8 月 12 日起算一周。

Grok 4.6 effort：`xhigh` / `high`（默认）/ `medium` / `low`。更高 effort = 更多思考时间与更多 output。本仓库近期 Cloud Agent 常见模型 ID：`cursor-grok-4.6-xhigh-fast`（Fast + 最高 effort，折扣期内约等于标准档标价）。

Start 方案：Grok 固定 medium、非 Fast；Grok 消耗 Cursor 池大约是 Composer 2.5 的 **3 倍**。

---

## 4. Auto（Cursor Router）

| 模式 | 计费 | Token Rate |
| --- | --- | --- |
| **Auto Cost** | 固定：Input **1.25**、Cache write **1.25**、Cache read **0.25**、Output **6.00** | 免收 |
| **Auto Balance** | 按实际路由到的模型 API 价 | 第三方加收 |
| **Auto Intelligence** | 同上，通常路由到更贵模型 | 第三方加收 |

官方：Balance / Intelligence 平均大约是旧 Auto 的 **2 倍**，视模式最高约 **2–4 倍**。

Router 当前面向 Teams / Enterprise（企业默认关闭，需管理员开启）。个人套餐「上线数月后」才有。路由池：GPT-5.5、Claude Opus 5、Grok 4.5、Claude Fable 5；**必须保留 Grok 4.5**，否则 Router 不可用。

---

## 5. 第三方模型价目

Teams / Enterprise 在下列 API 价上再加 **$0.25 / 1M**（所有 token 类型）。个人套餐不加这层。

「—」表示官方主表未单列该项。

### 5.1 Anthropic

| 模型 | Input | Cache write | Cache read | Output | 关键倍率 |
| --- | ---: | ---: | ---: | ---: | --- |
| Claude 4.5 Haiku | 1.00 | 1.25 | 0.10 | 5.00 | Bedrock/Vertex 区域端点 +10% |
| Claude Sonnet 5 | 2.00 | 2.50 | 0.20 | 10.00 | 新 tokenizer，同样文本可能更多 token；1M 上下文无长上下文加价 |
| Claude 4 / 4.5 / 4.6 Sonnet | 3.00 | 3.75 | 0.30 | 15.00 | 4.5+ 最高 1M，无长上下文加价 |
| Claude 4 Sonnet 1M | 6.00 | 7.50 | 0.60 | 22.50 | **input > 200k 时整单 2×**；大窗口很容易贵 |
| Claude 4.5 / 4.6 / 4.7 Opus、Opus 4.8、**Opus 5** | 5.00 | 6.25 | 0.50 | 25.00 | 最高 1M，无长上下文加价 |
| Claude Opus 5 Fast | 10.00 | — | — | 50.00 | `claude-opus-5-fast` |
| Claude Fable 5 | 10.00 | 12.50 | 1.00 | 50.00 | 约 2× Opus 5；需数据留存同意；触发安全护栏会改走 Opus |
| Claude Opus 4.7 Fast | 30.00 | 37.50 | 3.00 | 150.00 | 研究预览；Cloud 上应尽量避开 |

### 5.2 OpenAI

| 模型 | Input | Cache write | Cache read | Output | 关键倍率 |
| --- | ---: | ---: | ---: | ---: | --- |
| GPT-5.6 Luna | 0.20 | 0.25 | 0.02 | 1.20 | Fast = **2×** |
| GPT-5.4 Nano | 0.20 | — | 0.02 | 1.25 | 缓存 input 再打 90% 折 |
| GPT-5 Mini / 5.1 Codex Mini | 0.25 | — | 0.025 | 2.00 | |
| GPT-5.4 Mini | 0.75 | — | 0.075 | 4.50 | 缓存 90% 折 |
| GPT-5 / 5-Codex / 5.1 Codex / 5.1 Codex Max | 1.25 | — | 0.125 | 10.00 | GPT-5 Fast = **2×** |
| GPT-5.2 / 5.2 Codex / 5.3 Codex | 1.75 | — | 0.175 | 14.00 | |
| GPT-5.6 Terra | 2.00 | 2.50 | 0.20 | 12.00 | Fast = **2×** |
| GPT-5.4 | 2.50 | — | 0.25 | 15.00 | Fast = **2×**；长上下文最高 1M，**input 2×** |
| GPT-5.5 / **GPT-5.6 Sol** | 5.00 | 6.25* | 0.50 | 30.00 | Sol Fast = **2×**；Sol **input > 272k：input 2×、output 1.5×**；5.5 长上下文 input 2× |

\*主表给 5.6 系列列了 cache write；5.5 主表只列 cache read。

### 5.3 Google / 其他

| 模型 | Input | Cache read | Output | 备注 |
| --- | ---: | ---: | ---: | --- |
| Gemini 2.5 Flash | 0.30 | 0.03 | 2.50 | |
| Gemini 3 Flash | 0.50 | 0.05 | 3.00 | |
| Gemini 3.7 Flash | 0.75 | 0.075 | 3.50 | |
| Gemini 3.6 Flash | 1.50 | 0.15 | 7.50 | |
| Gemini 3.5 Flash | 1.50 | 0.15 | 9.00 | |
| Gemini 3 / 3.1 Pro | 2.00 | 0.20 | 12.00 | 3.1 Pro：input > 200k 有长上下文加价 |
| Gemini 3 Pro Image | 文本同 3 Pro | 0.20 | 文本 12；**图像输出 120** | 约 $0.134 / 1K–2K 图，$0.24 / 4K 图 |
| GLM 5.2 | 1.40 | 0.26 | 4.40 | |
| Kimi K2.7 Code | 0.95 | 0.19 | 4.00 | |
| Kimi K3 | 3.00 | 0.30 | 15.00 | 1M 上下文，无 cache-write 费，无长上下文加价 |
| Composer 1（旧） | 1.25 | 0.125 | 10.00 | Teams 表仍列出，默认隐藏 |

---

## 6. 同一工作量对比（方便选模型）

假设一次中等 Cloud Agent 会话：

- 未命中缓存 input **1.0M**
- cache read **4.0M**
- output **0.2M**
- 个人套餐、无数据驻留、无长上下文加价、未计 cache write

| 模型 | 估算 | 相对 Composer 2.5 |
| --- | ---: | ---: |
| GPT-5.6 Luna | $0.52 | 0.3× |
| Gemini 3.7 Flash | $1.75 | 1.0× |
| **Composer 2.5** | **$1.80** | **1.0×** |
| Auto Cost | $3.45 | 1.9× |
| Claude Sonnet 5 | $4.80 | 2.7× |
| Grok 4.6 标准 / Terra | $5.20 | 2.9× |
| Grok 4.6 Fast（现价，含 5 折） | $5.20 | 2.9× |
| Claude 4.6 Sonnet | $7.20 | 4.0× |
| Composer 2.5 Fast | $8.00 | 4.4× |
| Grok 4.6 Fast（折扣结束后） | $10.40 | 5.8× |
| Claude Opus 5 | $12.00 | 6.7× |
| GPT-5.6 Sol | $13.00 | 7.2× |
| Fable 5 / Opus 5 Fast | $24.00 | 13.3× |
| Opus 4.7 Fast | $66.00 | 36.7× |

公式：`cost = input_M × in_rate + cache_read_M × cr_rate + output_M × out_rate`。

真实 Cloud 会话往往 **首轮 cache write 很大**，后续轮次以 cache read 为主。窗口开到 1M、或 Automations 锁死最大窗口时，上表会明显偏低。

Teams 用第三方时，再给全部 token 加 `$0.25 / 1M`。上例 5.2M tokens ≈ **+$1.30**。

---

## 7. 选模型建议（只谈成本）

| 目标 | 更合适 | 原因 |
| --- | --- | --- |
| 控制 Cloud 账单 | Composer 2.5（非 Fast） | 第一方最低价，走宽裕的 Cursor 池 |
| 要快、仍走 Cursor 池 | Composer 2.5 Fast 或 Grok Fast | Fast 大约 4–6× 标准 Composer；Grok Fast 折扣期内接近标准 Grok |
| 难任务、仍走 Cursor 池 | Grok 4.6（按需再开 Fast / xhigh） | 与 Composer 同池；effort 越高 output 越多 |
| 日常第三方 | Sonnet 5、GPT-5.6 Terra、Gemini 3.7 Flash | 比 Opus / Sol 便宜一截 |
| 最强推理 | Opus 5 或 GPT-5.6 Sol | output 约 $25–30/1M；先用标准档，少开 Fast |
| 尽量避开 | Fable 5、Opus 5 Fast、Opus 4.7 Fast、Sonnet 1M 且 input>200k | 单价或倍率过高 |
| Teams 省 Token Rate | 第一方或 Auto Cost | 第三方每百万再 +$0.25 |

本仓库当前这个 run 用的是 **`cursor-grok-4.6-xhigh-fast`**：Fast + 最高 effort。折扣期内单价接近标准 Grok；折扣结束后 Fast 约为标准档的 2 倍，再加上 xhigh 的额外 output。

---

## 8. 和 IDE 的差别（计费相关）

| | IDE Agent / Chat | Cloud Agents |
| --- | --- | --- |
| 单价 | 上表 API 价 | **同一张表** |
| 用量池 | Cursor + Other | 同一套 |
| 上下文 | 模型默认 / 旧套餐 Max Mode | 可选窗口；越大越贵 |
| 模型范围 | 完整选择器（视套餐） | **精选子集** |
| 支出控制 | Dashboard 限额 | 另需首次 Cloud 支出上限 |
| Automations | 不适用 | 最大窗口，按 Cloud 用量计 |
| Builds / VM | 无 | **不另收费** |
| Max Mode | 仅旧「按请求」套餐：API **+20%** | 现行用量套餐没有 Max Mode |

BYOK（自带密钥）文档写的是 IDE Chat；**未写 Cloud Agents 能否用 BYOK**。Teams/Enterprise 对第三方 BYOK 仍收 Token Rate。

Bugbot 是另一套按次计费（大约 $1.00–$1.50 / 次），不是 Cloud Agent 模型价。

---

## 9. 近期价格变动

| 时间 | 内容 |
| --- | --- |
| 2026-08-12 | Grok 4.6 上线。标价 $2 / $6，Fast 2×。首周 5 折，且 included usage 2× |
| 2026-08-13 | Cloud Agent Builds **不另收费** |
| 2026-07-28 | Cursor Start（印度）₹649；含 Cloud Agents；无 Other Models / 按需 / Auto / Automations |
| 2026-07-22 | Auto 拆成 Cost / Balance / Intelligence；后两者大约 2×（最高约 2–4×）旧 Auto |
| Composer 2.5 上线 | $0.50 / $2.50，Fast $3 / $15 |
| 2026-05–06 | Bugbot 从按席改为按次 |
| 进行中 | 旧「按请求」套餐（Max Mode +20%）迁到用量计费 |

---

## 10. 来源

- [Models & Pricing](https://cursor.com/docs/models-and-pricing.md)
- [模型与价格（中文）](https://cursor.com/cn/docs/models-and-pricing.md)
- [Cloud Agents · Billing](https://cursor.com/docs/cloud-agent.md#billing)
- [Cloud Agents Help](https://cursor.com/help/ai-features/cloud-agents.md)
- [Teams Pricing](https://cursor.com/docs/account/teams/pricing.md)
- [Pricing and plans](https://cursor.com/help/account-and-billing/pricing.md)
- [Available models](https://cursor.com/help/models-and-usage/available-models.md)
- [Grok 4.6](https://cursor.com/docs/models/grok-4-6.md)
- [Composer 2.5](https://cursor.com/docs/models/cursor-composer-2-5.md)
- [Claude Opus 5](https://cursor.com/docs/models/claude-opus-5.md)
- [GPT-5.6 Sol](https://cursor.com/docs/models/gpt-5-6-sol.md)
- [Automations · Billing](https://cursor.com/docs/cloud-agent/automations.md#billing)
- [Builds](https://cursor.com/docs/cloud-agent/builds.md)
- [Cloud Agent API · usage / models](https://cursor.com/docs/cloud-agent/api/endpoints.md)
- [Pricing Policy](https://cursor.com/terms/pricing)

费率以官方价目表为准，可能随时调整。Cloud 实际可选模型以 `GET /v1/models` 和产品选择器为准，不必等于 IDE 全量列表。
