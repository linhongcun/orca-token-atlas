<div align="center">
  <img src="icon.png" width="64" height="64" alt="">
  <h1>Token Atlas for Orca</h1>
  <p>在 Orca 里按 Bot 和模型比较 Token 用量、输出速度与预估费用。</p>
  <p><strong>macOS</strong> · 本地直读 · 无需 Magpie · 最长可查 365 天</p>
  <p><a href="https://orca.dev/plugins/linhongcun/orca-token-atlas">Orca 插件目录</a> · <a href="#安装">安装</a> · <a href="#查看输出速度">输出速度</a> · <a href="#按-bot-查看用量">Bot 排行</a> · <a href="#查询近一年">年度趋势</a> · <a href="#费用怎么算">模型费用</a> · <a href="#隐私与权限">隐私与权限</a> · <a href="https://github.com/linhongcun/orca-token-atlas/releases/latest">最新版本</a></p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/screenshots/overview-dark.png">
  <img src="docs/screenshots/overview-light.png" width="100%" alt="今日用量概览，顶部显示 Token、请求、费用、缓存命中率、首字耗时和输出速度，下方按小时和模型拆分用量">
</picture>

<p align="center">
  <a href="docs/screenshots/overview-light.png">浅色看板</a> · <a href="docs/screenshots/overview-dark.png">深色看板</a> · 所有截图均使用模拟数据
</p>

Token Atlas 直接读取你授权的 **Devin、Codex、Antigravity CLI、Claude Code 和 Pi** 本地会话，包括 Orca 托管的 Devin 账号。还可以按模型查看 [Cursor 用户请求](#查看-cursor-请求)。无需切换账号或改动现有的自动切换策略。

- **状态栏**显示今天的 Token 总量和预估费用。悬停查看输出速度，点击打开侧栏查看用量高峰和模型排行。
- **完整看板**默认显示今天，每 5 分钟刷新。点选图表中的某个时段，可查看对应请求，按 Bot、来源和模型筛选后导出 CSV。
- **模型图标**表示开发该模型的厂商。悬停查看厂商名，或打开「全部模型」搜索厂商，例如输入 `OpenAI` 查找 GPT 和 Codex 型号。图例旁的色条与图表中的型号对应。
- **主题**默认跟随 Orca。右上角可切换浅色或深色，侧栏和其他看板标签页同步更新。

<details>
<summary>查看侧栏截图 · 今天的模型用量与近 7 天的 Bot 排行</summary>

<p align="center">
  <img src="docs/screenshots/sidebar-light.png" width="300" alt="浅色侧栏，显示今日用量高峰和模型排行">
  <img src="docs/screenshots/sidebar-dark.png" width="300" alt="深色侧栏，显示近 7 天的趋势和各 Bot 的用量占比">
</p>

</details>

## 安装

需要 macOS、[Orca 桌面版](https://orca.dev/) **1.4.313 或更高版本**和系统 **Python 3.9 或更高版本**。Orca 应安装到 `/Applications/Orca.app`。可运行 `/usr/bin/python3 --version` 检查 Python，若系统提示缺少开发工具，请先安装 Apple 命令行工具。无需安装 pip 或 npm 包。

1. 打开 [Token Atlas 社区插件页](https://orca.dev/plugins/linhongcun/orca-token-atlas)，点击 **Open in Orca**。如果目录仍显示旧版，也可以在 Orca 打开 **设置 → 插件 → 添加插件 → 从 Git URL 安装**，粘贴仓库地址。

   ```text
   https://github.com/linhongcun/orca-token-atlas
   ```

2. 核对发布者 `linhongcun`、版本和[权限](#隐私与权限)。插件的后台进程以当前 macOS 用户权限运行，确认信任后安装并启用。
3. 在工作区的标签页 **＋** 菜单选择 **Token Atlas 用量看板**，或打开 Token Atlas 侧栏。勾选需要统计的工具，点击「允许读取」。授权前不会扫描本地会话。

<details>
<summary>查看首次授权界面 · 示例中只选择 Devin 和 Codex</summary>

<p align="center">
  <img src="docs/screenshots/first-run.png" width="440" alt="本地直读授权，工具和日汇总补录可以单独勾选，本例勾选了 Devin 和 Codex">
</p>

</details>

<details>
<summary>通过命令行或 ZIP 安装</summary>

使用 [Orca CLI](https://orca.dev/docs/plugins/overview) 安装最新发布版。

```sh
orca plugin install linhongcun/orca-token-atlas --json
```

首次安装会返回 `approval_required`。检查安装来源和权限后，按 Orca 本次返回的命令确认。

也可以从 [GitHub Releases](https://github.com/linhongcun/orca-token-atlas/releases/latest) 下载 `Token-Atlas-Orca-*.zip`。解压后在 Orca 选择从本地目录安装，选中包含 `orca-plugin.json` 的目录。

从本地目录安装的插件标识为 `local.token-atlas`，GitHub 版为 `linhongcun.token-atlas`。两者分别保存设置、自定义单价和缓存，建议只启用其中一个，避免重复采集。

</details>

### 升级到 v2.8

已安装的用户请在 **设置 → 插件** 中检查更新。通过 GitHub 安装的用户也可运行 `orca plugin update linhongcun.token-atlas --json`。从原安装来源更新会沿用已授权的工具、刷新频率、外观和自定义价格。

v2.8 的[内置价表](#内置价表)支持按厂商、型号和别名搜索。已有快照会在升级后按新价表重新估算，不需要重新导入或授权。

v2.7 新增可选的 [Cursor 请求统计](#查看-cursor-请求)。原有工具与 [Claude Code 历史补录](#补录-claude-code-历史) 的选择保持不变。升级后需要在本地来源中勾选 Cursor 才会读取。

v2.5 在看板和侧栏加入模型厂商图标。图标取自 [Lobe Icons](https://github.com/lobehub/lobe-icons)，随插件离线提供。厂商按模型名识别，与调用工具、账号和实际计费渠道分开显示。例如，在 Devin 里使用 Claude 时，模型厂商显示 Anthropic，来源仍为 Devin。无法确认的型号保留原名。无需重新授权或额外采集。

v2.3 统一使用本地直读，移除了「数据来源」下拉框和三种 Magpie 兼容模式。插件设置只保留「自动刷新」和「今日状态栏」。

- **已使用本地直读**的用户无需重新选择工具。
- **此前只用过兼容模式**的用户，请先在看板或侧栏[选择工具](#数据来源)。首次建立索引可能需要几分钟。旧快照文件会保留，实时看板不会把旧缓存与本地记录相加。仅在 Magpie 网关中记录的调用不计入，显示的总量和费用可能变化。

## 查看输出速度

点击 **用量概览 → 输出速度**，查看分时速度和模型排行。鼠标移到柱形上可查看该时段的速度和样本数，点击可进入请求明细。先筛选 Bot、来源或模型，就能只看对应的记录。

![深色输出速度面板，分别展示扣除首字等待和含等待估算的速度，使用模拟数据](docs/screenshots/speed-dark.png)

**Token/s** 表示每秒输出多少 Token。看板只统计正常完成、有输出且总耗时至少 0.5 秒的有效记录。

- **扣除首字等待**。用这组请求的输出 Token 总数除以各次首字后耗时之和。例如两次分别用 1 秒输出 150 个、3 秒输出 90 个，合计每秒输出 60 个。
- **含等待估算（≈）**。缺少首字计时，或首字后不足 0.5 秒时，短时间内集中返回的内容会让速度虚高。这些请求单独按输出 Token 总数除以总耗时估算。某个分组没有第一类样本时，概览和表格才回退到估算值。
- **无有效计时（—）**。缺少总耗时、首字计时不早于结束时间、无输出、失败或取消的请求不参与速度汇总。原有用量和费用统计不受影响。

模型、Bot、来源对比和请求明细均可按输出速度排序。CSV 包含「输出速度 (Token/s)」和「速度口径」，无有效计时时留空。部分工具（如 Codex）的耗时可能包含工具执行或等待时间。比较模型时，建议选择相同来源和计时口径，结合样本数一起看。

## 按 Bot 查看用量

两个 Bot 共用一个 Devin 账号时，也能分别查看各自的消耗。插件按会话和派工记录判断归属，同一请求只计一次。

![深色 Bot 用量页，按近 7 天的 Token 总量排列 4 个 Bot，并单列未归属的请求](docs/screenshots/bots-dark.png)

例如，图中「研发助手」占近 7 天总用量的 **36.2%**。点击这一行的「看模型」可查看它使用了哪些模型，点击「明细」可查看每次请求。要比较多个 Bot，点击「多选对比」选择 2 至 4 个分组。

- **全部 Bot** 包含全局请求。选择「仅看 Bot」可排除未归属的请求，也可只选一个 Bot。导出 CSV 会保留筛选范围并附上 Bot 名称。
- **未归属**包括普通会话、缺少关联信息或归属有冲突的请求。上图中这部分用量占 9.1%。插件不会根据模型、目录或共用账号猜测归属。
- **看不到 Bot 用量页时**，请先启用本地来源并完成刷新。检测到 Orca Bot 后才会显示该页。统计范围包括本机 Bot 的直接会话和有明确派工关系的会话。远程会话、已删除的 Bot 和较早的记录可能缺少关联。Bot 改名后，历史记录按当前名称展示。

<details>
<summary>查看单次请求 · 研发助手的 99,144 Token 是怎么组成的？</summary>

在「请求明细」里打开一条记录。这次 SWE-2.1 请求包含 4,923 个新输入、91,837 个缓存读取和 2,384 个输出 Token。三项的单价不同，详情顶部显示按标准价折算的预估费用。

![深色请求详情，显示研发助手通过 Devin 使用 SWE-2.1 的预估费用、Token 构成、缓存命中率和耗时](docs/screenshots/detail-dark.png)

</details>

## 数据来源

在侧栏展开「本地来源」，或点击看板右上角的更新时间，选择「管理本地来源」。勾选允许读取的工具并确认。取消全选并保存即可停止读取。看板顶部的「全部来源」只筛选已统计的记录，不会更改授权。

| 工具 | 本地直读的记录 | 统计规则 |
| --- | --- | --- |
| Devin | 默认目录与 Orca 当前配置中已登记的托管账号，支持 SQLite 和文件会话 | 按请求 ID 去重，优先归到托管账号。按每次生成的模型和时间统计 |
| Codex | 本地与 Orca 的会话及归档，包含运行环境支持的 Zstandard 压缩日志 | 区分单次用量与累计量，从输入中扣除已统计的缓存 |
| Antigravity CLI | CLI、ACP 和 Orca 会话的日志与对应数据库 | 从日志提取 Token，按步骤匹配实际模型和计时 |
| Claude Code | 本地项目和 Orca 管理的配置目录 | 合并同一条回复的重复内容块，区分不同请求 ID |
| Pi | `~/.pi/agent/sessions` 的会话文件 | 统计回复和带有用量的摘要，跳过可识别的分叉前记录 |
| Cursor（可选） | 桌面端的 `~/Library/Application Support/Cursor/User/globalStorage/state.vscdb` | 只统计带请求 ID 的本地用户请求，支持按所选模型、日期查看 |
| CC Switch 历史补录（可选） | 本机 CC Switch 的 Claude Code 会话日汇总 | 补录昨天及以前缺少明细的日期和模型，只读会话统计 |

只统计本机可以读取的记录。自定义数据目录、云端专有记录和未支持的客户端可能缺失。缺少计时时显示「—」，缺少可靠模型名时保留「未知模型」。读取 Codex 的 `.jsonl.zst` 使用 Orca 的 Node 运行时，若缺少 Zstandard 支持会提示压缩记录未计入。

- 部分旧版 Codex 子会话会复制父会话的历史用量并改写时间。看板会核对分叉关系和父会话中已计入的请求。子会话开头至少有两组不同的累计用量和单次用量分别吻合时，才排除匹配的无名副本。独立调用和未匹配记录会保留。
- Codex 的压缩记录有时先于模型信息写入。看板可用同一轮次中唯一明确的型号补全。Claude Code 生成的零用量认证失败占位记录仍保留在失败请求中，标明未调用模型。

### 查看 Cursor 请求

1. 打开「管理本地来源」，勾选 **Cursor** 并保存。查早期记录时选择「近一年」。
2. 点击「查看 Cursor」或在「全部来源」选择 Cursor。看板会切到请求数，展示模型分布、时间趋势、活跃天数和去重会话数。单击某个月份可以查看请求明细。
3. 在「请求明细」按状态「仅请求」筛选。导出的 CSV 保留时间、模型和本次快照内的匿名会话编号，缺少的计量字段留空。

本机按请求 ID 去重，模型取自用户发起该次请求时的记录。一次用户请求可能触发多次模型调用。Cursor Premium 或 Auto 只代表选项，无法确认实际执行模型。工具回复、会话默认模型和上下文窗口大小都不能推算消耗。插件不读取登录凭据，也不连接 Cursor 账号。

Cursor 记录计入请求数和会话数。Token、价格、成功状态和计时缺失时以 **—** 或「仅请求」表示，不按零值计算，也不套用单价。混合来源的 Token 合计带 **+** 时，表示只汇总了有用量的部分。单次 Token 的分母不含 Cursor 用户请求。

<details>
<summary>查看 Cursor 请求趋势（模拟数据）</summary>

![Cursor 请求趋势、会话数、活跃天数和单日峰值](docs/screenshots/cursor-light.png)

</details>

### 补录 Claude Code 历史

Claude Code 的旧会话可能已被[自动清理](https://code.claude.com/docs/en/settings-reference#cleanupperioddays)。如果本机 CC Switch 还保留日汇总，可以补回按天、按模型的请求数和 Token。其他来源无需安装 CC Switch。

1. 在侧栏展开「本地来源」，或点看板右上角的更新时间 →「管理本地来源」。
2. 保留已有选择，另勾选「CC Switch 历史补录」并确认。只勾选这一项也可以单独查看归档。
3. 选择「近一年」，按 Claude Code 或具体模型筛选。点击「查看日汇总」核对日期、模型、请求数、成功数和 Token。取消勾选并保存即可停止补录。

<details>
<summary>查看历史补录效果（模拟数据）</summary>

![按天显示 Claude Code 补录用量，顶部可查看日汇总](docs/screenshots/ccswitch-light.png)

</details>

插件只读查询 `~/.cc-switch/cc-switch.db` 中的 `usage_daily_rollups` 表，限定 `app_type = 'claude'` 和 `provider_id = '_session'`。不读取代理日志、其他工具的汇总、对话、密钥或账号设置。仅使用本机留存的记录，未安装、数据库格式不兼容或记录已清除时无法补录。

- 按保存的日期对应北京时间自然日。若已读取同日、同型号且有 Token 的 Claude Code 会话，整组采用明细，避免重复相加。明细仅剩一部分时可能低估。恢复会话后重新核对历史即可替换日汇总。
- 汇总没有逐次时间、Bot、会话或速度。含补录的短时段按天显示，汇总计入「未归属」，不参与小时、速度或首字耗时统计。状态筛选中的「日汇总」可单独查看。导出混合数据时，CSV 按日、模型各占一行汇总，请按「请求数」列求和。
- 费用按日汇总的四类 Token 和自定义或内置单价估算，不根据日总量推断单次长上下文加价。缺价时显示未计价。

### 查询近一年

在侧栏或完整看板里选择 **近一年**。也可以在完整看板点击日历，直接选择过去 365 天内的任意日期。按北京时间计算，含今天和前 364 个自然日。

首次查询会读取已授权工具在本机保留的历史记录。30 天内没有调用时也可以从空白页选择「查询近一年」。加载期间可先查看今天。完成后，点击月份可查看对应请求，按模型或来源筛选后也可以导出 CSV。完整看板的 31 至 90 天趋势按自然周汇总，超过 90 天按自然月汇总，首尾只计算选中部分。跨年时可能有 13 个自然月。

**逐月回顾模型**时，将鼠标移到趋势图的某个月，可按当月 Token、请求数或预估费用查看实际用过的模型。模型分布保留所有型号，点击「按月查看」并选择月份可浏览完整排名，再点击模型查看该月的请求。原始记录中无法确认型号的用量会单独列为「未知模型」。

**调用热力图**在「近一年」下展示完整的 365 天，每格代表一天。悬停可查看日期、Token、请求数与预估费用，点击有记录的日期可查看当天明细，返回「用量概览」可继续查看全年。图表跟随当前指标及 Bot、来源和模型筛选。窄窗口会分两排展示。

自定义范围超过 90 天时也按日显示。7 天以内按日期和小时展示，8 至 90 天按星期和小时累计。

可查范围取决于本机仍保留的记录。看板会标出最早可用记录的日期，所有已选来源都未保留的记录无法找回。若超出单份快照容量，可在「本地来源」里减少勾选的工具。单次 CSV 导出上限为 64 MiB，大范围可分段导出。

<details>
<summary>查看年度趋势和每日调用热力图</summary>

![浅色近一年看板，按月显示各模型的 Token 用量，按日显示 365 天的调用热力图](docs/screenshots/year-light.png)

</details>

### 刷新规则

- 默认按北京时间显示今天，每 5 分钟自动更新。可改为仅手动、10、15、30 或 60 分钟。
- 默认首次读取近 30 天。如果仅选了 Cursor 或 CC Switch 历史来源，可直接载入近一年。成功查询近一年后会保留 365 天的快照。普通刷新只重读今天，复用此前的历史记录。
- 在自动模式下，启动、跨天或检测到托管来源、Bot 名单或历史归属变化时会核对整个缓存时段。更改授权的工具后会重新采集。查看历史日期时刷新会核对已加载日期。按住 **Shift** 点击刷新或执行「重新核对用量」可绕过原生索引重读所选来源，耗时较长。
- 原生索引按文件签名或 Devin 会话的行数、末行及活动时间复用。遇到部分文件读取失败时保留上次完整快照。若上游改写旧内容后未刷新，可按住 **Shift** 点击刷新。

## 费用怎么算

在「模型对比」中切换到 **费用**，可以按预估费用排序。下图中，GPT-6.3 Astra 和 SWE-2.1 的 Token 总量很接近，前者的预估费用约为后者的 3.2 倍。点击「看来源」可以继续查看各工具或账号的用量。

![浅色模型对比页，近 30 天的预估费用排行、每日趋势和模型费用占比](docs/screenshots/models-light.png)

**预估费用用于比较模型消耗，实际扣费以服务商账单为准。** 点击「费用明细与单价」可查看计价依据、切换 SWE-2.1 的计价方式或填写自定义单价。金额旁的 `+` 表示部分请求未计价，费用占比只统计已计价的请求。

插件优先使用会话中记录的费用。Pi 日志中的零值可能是占位值，按缺价处理。缺价时先使用自定义单价，再匹配 SWE-2.1 专用规则或内置价表。

SWE-2.1 默认按每百万新输入 **$2**、输出 **$10**、缓存读取 **$0.20** 折算模型价值。Pro、Max、Teams 套餐中的本地使用可能免额外费用，也可切换为套餐内免费、试用或企业 ACU 规则。Ultrafast、云端、网关及存在未定价缓存写入的请求不套用该本地规则。

### 内置价表

在 **费用明细与单价 → 查看内置价表** 中可以搜索厂商、型号或别名。即使还没用过某个型号，也能查询它的公开单价。价表随插件发布，在本机离线计算。以下截图使用模拟快照。

![搜索模型单价，查看不同输入长度对应的新输入、输出和缓存价格](docs/screenshots/prices-dark.png)

截至 2026-12-22，内置价表覆盖 11 家厂商的 114 个型号。按每百万 Token 的美元标准价估算模型价值。别名只参与匹配，不合并历史标签，也不重复统计。短期缓存写入、隐式缓存读取和文本输入按相应厂商的公开口径估算。横线表示缺少该项公开报价。记录有该项用量时整条保留为未计价，除非存在会话报价或自定义单价。

v2.8.1 新增 [Claude Opus 5.6 和 Sonnet 5.6](https://www.anthropic.com/claude-opus-5-6-and-sonnet-5-6) 的标准 API 价格。[缓存写入](https://platform.claude.com/docs/en/build-with-claude/prompt-caching)按 5 分钟估算。以下均为美元 / 百万 Token。

| 模型 | 新输入 | 输出 | 缓存读取 | 缓存写入 |
| --- | ---: | ---: | ---: | ---: |
| Claude Opus 5.6 | 4 | 20 | 0.20 | 5 |
| Claude Sonnet 5.6 | 2 | 10 | 0.10 | 2.50 |

| 厂商与官方来源 | 估算规则 |
| --- | --- |
| [OpenAI](https://developers.openai.com/api/docs/pricing) · [Codex](https://developers.openai.com/api/docs/models/gpt-5-codex) | 支持长上下文档的 GPT 型号在单次输入超过 272,000 时整次切档。短期写入按 30 分钟。 |
| [Anthropic](https://platform.claude.com/docs/en/about-claude/pricing) | Fable、Mythos、Opus、Sonnet、Haiku。Haiku 5.5 输入超过 100,000 时整次按 5 倍计，缓存写入按 5 分钟。 |
| [Google](https://aistudio.google.com/docs/pricing) · [Argon](https://blog.google/innovation-and-ai/models-and-research/gemini-models/gemini-4-argon/) · [缓存变更](https://aistudio.google.com/docs/caching#gemini-4-caching-pricing-changes) | Gemini 3.1 Pro Preview 输入超过 200,000 时切档。Argon 含 Trial，2026-11-30 及以前按首发价。3.6 和 3.8 Flash 从 2027-01-01 调价。2027-01-12 起现有 Gemini 4 系列含 Helium 按新规则处理单列的缓存写入。 |
| [xAI](https://docs.grok.com/developers/pricing) | Grok 4.3、4.5、4.6、4.7 的输入达到 200,000 时按 2 倍计，4.7 Fast 按 1.5 倍。 |
| [Cognition](https://docs.devin.ai/desktop/models) | SWE-2.1 标准版保留套餐选项。Ultrafast 单列。 |
| [DeepSeek](https://api-docs.deepseek.com/quick_start/pricing/) | Flash 和 V4 Pro 统一按峰时价折算，不推测实际折扣。 |
| [Z.ai](https://docs.z.ai/guides/overview/pricing) | GLM 系列采用国际 API 价格，免费型号单列为零。 |
| [Moonshot AI](https://www.kimi.ai/resources/model-api) · [Kimi Code 别名](https://www.kimi.ai/help/kimi-code/models) | K3 系列按 5 分钟缓存写入。k3 和 k3-256k 按 Kimi K3 折算。 |
| [MiniMax](https://platform.minimax.io/docs/pricing/overview) | 采用国际标准端点价格，M3 输入超过 512,000 时切档。 |
| [阿里云](https://docs.qwencloud.com/developer-guides/getting-started/pricing) · [Qwen3.8 Max](https://www.qwencloud.com/models/qwen3.8-max) | 采用新加坡国际区价格。缓存读写按隐式读取和短期写入估算。 |
| [Mistral AI](https://docs.mistral.ai/inference/pricing) | 采用全球端点标准价，不含地区附加费。 |

分档按每次请求的输入总量（含缓存）判断，日汇总无法还原单次长度，使用基础档。价表展示快照日期对应的单价。除已注明的时间规则外，历史记录按本版单价折算。Google 的日期变更以 UTC 零点为估算边界。套餐减免、缓存时长、批处理和工具附加费可能影响实际账单。

Codex Auto Review、GPT-5.3 Codex Spark、Compactor 和 SWE-2 Lightning 等缺少可核实独立报价的标签仍显示未计价，可单独设置价格。Cursor 仅请求记录不参与费用估算。

各档单价见 [rateCards.js](editor/rateCards.js)，计价顺序和套餐规则见 [pricing.js](editor/pricing.js)。

SWE 单价来自 [Devin 模型文档](https://docs.devin.ai/desktop/models)，于 2026-12-20 核对。规则保存在代码中，优惠期按美国太平洋时间判断。插件不会查询你的套餐或账单。

## 隐私与权限

- Orca 会请求批准 `trusted-worker`。后台 Node 进程以当前 macOS 用户权限运行，可以访问本机文件和启动程序。请在信任源码与发布者后授权。声明的 Orca API 权限仅有 `settings:own` 和 `storage:own`，它们限定插件使用的宿主接口。
- 插件用系统 Python 只读解析所选工具的会话文件，文件可能含对话内容，统计仅提取用量元数据。读取压缩归档时可调用内置 Node。打开侧栏或看板时会调用 Orca CLI。插件不上传用量、不调用模型、不更改登录与账号切换策略。
- 插件还会只读查询 Orca 当前配置中的 Bot 名单、工作区标识、会话与派工关系。用工具类型及会话标识匹配用量，快照中只增加 Bot 显示名与匿名标识。Bot 名称会显示在看板、侧栏及导出的 CSV 中。
- 本地缓存位于 `~/Library/Application Support/Token Atlas/Orca/` 下，按安装来源和 Orca 配置区分。快照包含时间、模型、Token、费用、匿名会话编号及可能出现的账号标识末六位。索引使用带本地随机密钥的摘要代替文件路径、请求 ID 和会话 ID。不会缓存对话正文或登录凭据。停止读取不会删除已生成的索引或快照。**分享 CSV 或截图前请检查 Bot 名称、账号标识和用量信息。**
- 禁用插件或退出 Orca 后停止采集。可在 Orca 的已安装插件列表中卸载。清理本地数据时，请在退出插件后仅删除上面目录中对应配置的缓存，保留仍在使用的其他配置。

## 开发与验证

仓库根目录就是插件，无需构建。以下命令在仓库根目录运行，测试使用合成数据，无需登录任何模型账号。

```sh
/usr/bin/python3 -B -m unittest discover -s tests
orca plugin validate . --json
orca plugin test . --json
orca plugin check . --json
orca plugin inspect . --json
```

原生采集参考了 [Magpie 的会话解析实现](https://github.com/yetone/magpie/tree/main/internal/sessions)，感谢原作者。参见[第三方许可](THIRD_PARTY_NOTICES.md)。

这是独立社区插件。许可证为 [MIT](LICENSE)，不包含 Orca 或 Magpie 应用本身。
