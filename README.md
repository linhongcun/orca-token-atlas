<div align="center">
  <img src="icon.png" alt="" width="76" height="76">
  <h1>Token Atlas for Orca</h1>
  <p>在 Orca 里查看今天用了多少 Token、哪些模型最贵、哪些请求命中了缓存。</p>
  <p><a href="#安装">安装</a> · <a href="#数据来源">数据来源</a> · <a href="#费用怎么算">费用怎么算</a> · <a href="#隐私与权限">隐私与权限</a> · <a href="LICENSE">MIT</a></p>
</div>

**v2.0 默认直接读取本机会话，无需安装或启动 Magpie。** 需要 macOS、Orca 桌面版和系统 Python 3。

| 在哪里看 | 能看到什么 |
| --- | --- |
| 状态栏 | 今天的 Token 总量和预估美元费用 |
| 侧栏 | 今天、昨天、近 7 天、近 30 天、近一年的趋势和排行 |
| 完整看板 | 按模型、Agent 和来源对比用量，查看缓存命中率、首字耗时、请求明细，按筛选结果导出 CSV |

## 安装

1. 安装 [Orca 桌面版](https://www.onorca.dev/) **1.4.313 或更高版本**，应用路径为 `/Applications/Orca.app`。
2. 在终端运行 `/usr/bin/python3 --version`，确认 Python 3.9 或更高版本可用。若系统提示缺少开发工具，请先安装 Apple 命令行工具。插件使用 Python 标准库，无需安装 pip 或 npm 包。
3. 在 Orca 打开 **设置 → 插件 → 添加插件 → 从 Git URL 安装**，粘贴下面的仓库地址。

```text
https://github.com/linhongcun/orca-token-atlas
```

4. 核对发布者 `linhongcun`、版本和[权限](#隐私与权限)，确认信任后安装并启用。在当前工作区的标签页 **＋** 菜单选择 **Token Atlas 用量看板**，无需保存文件。在看板或侧栏勾选工具，点击「允许读取」。授权前不会主动扫描本地会话。

下载 ZIP 后也可以解压，在 Orca 选择从本地目录安装，选中包含 `orca-plugin.json` 的目录。

也可以使用 [Orca 的插件安装流程](https://api.onorca.dev/docs/plugins/overview)从命令行安装最新发布版。

```sh
orca plugin install linhongcun/orca-token-atlas --json
```

首次安装会返回 `approval_required`。检查来源和权限后，按 Orca 本次返回的命令确认。更新时可在设置中检查更新，或运行 `orca plugin update linhongcun.token-atlas --json`。

> 从本地目录安装时，插件标识是 `local.token-atlas`。GitHub 版的标识是 `linhongcun.token-atlas`，设置、自定义单价与缓存分开保存。已有本地版的用户建议只启用其中一个，避免重复采集。

## 数据来源

在 **设置 → 插件 → Token Atlas → 数据来源** 中选择模式。新安装默认使用 **本地直读**。在侧栏展开「本地来源」，或点击看板右上角的更新时间，再选择「管理本地来源」。仅勾选你允许读取的工具，取消全选并保存即可停止本地读取。

| 工具 | 本地直读的记录 | 统计规则 |
| --- | --- | --- |
| Devin | 默认目录与 Orca 当前配置中已登记的托管账号，支持 SQLite 和文件会话 | 按请求 ID 去重，优先归到托管账号。按每次生成的模型和时间统计 |
| Codex | 本地与 Orca 的会话及归档，包含运行环境支持的 Zstandard 压缩日志 | 区分单次用量与累计量，从输入中扣除已统计的缓存 |
| Antigravity CLI | CLI、ACP 和 Orca 会话的日志与对应数据库 | 从日志提取 Token，按步骤匹配实际模型和计时 |
| Claude Code | 本地项目和 Orca 管理的配置目录 | 合并同一条回复的重复内容块，区分不同请求 ID |
| Pi | `~/.pi/agent/sessions` 的会话文件 | 统计回复和带有用量的摘要，跳过可识别的分叉前记录 |

只统计本机可以读取的记录。自定义数据目录、云端专有记录和未支持的客户端可能缺失。缺少计时时显示「—」，缺少可靠模型名时保留「未知模型」。读取 Codex 的 `.jsonl.zst` 使用 Orca 的 Node 运行时，若缺少 Zstandard 支持会提示压缩记录未计入。

### 从 1.x 升级

1. 在原有安装来源更新插件，保留自定义价格和原有快照。若曾固定旧来源，更新后在插件设置改选「本地直读」。
2. 在侧栏或看板选择工具并确认。首次读取会建立本地索引，历史较多时可能需要几分钟，完成后自动显示。切换勾选范围会使用对应的独立快照。
3. 需要旧版统计口径时，切回原来的兼容模式即可查看对应缓存。兼容模式包括「Magpie 和 Orca 托管的 Devin」「仅 Magpie 默认来源」「Magpie 读取托管 Devin」。刷新兼容模式才需要安装 [Magpie](https://usemagpie.ai/) 到 `/Applications/magpie.app`，并在其中允许读取对应会话。

本地直读与兼容模式分开统计。部分通过网关的调用也会出现在本地日志，直接相加会重复计数。网关独有的拒绝、路由、账号及失败信息可能没有对应的本地记录。更换模式后，两边的请求数与费用可能不同。切换模式不会改变任何 Agent 的登录或代理配置。

### 查询近一年

在侧栏或完整看板里选择 **近一年**。也可以在完整看板点击日历，直接选择过去 365 天内的任意日期。按北京时间计算，含今天和前 364 个自然日。

首次查询会读取当前来源可导出的历史。30 天内没有调用时也可以从空白页选择「查询近一年」。加载期间可先查看今天。完成后，点击月份可查看对应请求，按模型或来源筛选后也可以导出 CSV。完整看板的 31 至 90 天趋势按自然周汇总，超过 90 天按自然月汇总，首尾只计算选中部分。跨年时可能有 13 个自然月。

可查范围取决于本机仍保留的记录。看板会标出最早可用记录的日期，无法补回上游已清除的记录。仅兼容模式的年度查询需要 Magpie 支持 `usage --csv --days 365`。超出单份快照容量时会提示切换到单一来源。单次 CSV 导出上限为 64 MiB，大范围可分段导出。

### 刷新规则

- 默认按北京时间显示今天，每 5 分钟自动更新。可改为仅手动、10、15、30 或 60 分钟。
- 每个来源组合初始读取近 30 天，成功查询近一年后会保留 365 天的快照。普通刷新只重读今天，复用此前的历史记录。
- 在自动模式下，启动、跨天或检测到托管来源变化时会核对整个缓存时段。切换来源后会重新采集。查看历史日期时刷新会核对已加载日期。按住 **Shift** 点击刷新或执行「重新核对用量」可绕过原生索引重读所选来源，耗时较长。
- 原生索引按文件签名或 Devin 会话的行数、末行及活动时间复用。遇到部分文件读取失败时保留上次完整快照。若上游改写旧内容后未刷新，可按住 **Shift** 点击刷新。

## 费用怎么算

优先使用可用的会话费用或兼容模式导出的费用。兼容模式明确记录的零费用会保留，Pi 日志的零值可能是占位值，按缺价处理。缺价时先用自定义单价，再匹配 SWE-2.1 专用规则或本地直读的内置价表。点击完整看板的 **预估费用** 即可修改。金额旁的 `+` 表示部分请求未计价。

SWE-2.1 默认按每百万新输入 **$2**、输出 **$10**、缓存读取 **$0.20** 折算模型价值。Pro、Max、Teams 套餐中的本地使用可能免额外费用，也可切换为套餐内免费、试用或企业 ACU 规则。Ultrafast、云端、网关及存在未定价缓存写入的请求不套用该本地规则。

内置价表采用公开 API 标准价估算模型价值，所有历史请求使用同一版价表。支持的 GPT 模型按单次总输入（含缓存）是否超过 272,000 Token 切换长上下文价格，缓存写入采用短期费率。DeepSeek Flash 统一按峰时价估算。订阅减免、折扣、不同的缓存时长及工具附加费可能影响实际账单。无法可靠计价的请求单列为「未计价」，可点击模型旁的「设置单价」自行补充。

具体单价可查 [pricing.js](editor/pricing.js)，参考 [OpenAI](https://developers.openai.com/api/docs/pricing)、[Google](https://ai.google.dev/gemini-api/docs/pricing)、[Anthropic](https://platform.claude.com/docs/en/about-claude/pricing)、[DeepSeek](https://api-docs.deepseek.com/quick_start/pricing) 和 [Grok](https://docs.x.ai/developers/models/grok-4.5) 的公开价格。

SWE 单价来自 [Devin 模型文档](https://docs.devin.ai/desktop/models)，于 2026-12-18 核对。规则保存在代码中，优惠期按美国太平洋时间判断。插件不会查询套餐或账单，实际扣费以服务商账单为准。

## 隐私与权限

- Orca 会请求批准 `trusted-worker`。后台 Node 进程以当前 macOS 用户权限运行，可以访问本机文件和启动程序。请在信任源码与发布者后授权。声明的 Orca API 权限仅有 `settings:own` 和 `storage:own`，它们限定插件使用的宿主接口。
- 插件用系统 Python 只读解析所选工具的会话文件，文件可能含对话内容，统计仅提取用量元数据。读取压缩归档时可调用内置 Node，兼容模式会调用 Magpie 导出。打开侧栏或看板时会调用 Orca CLI。插件不上传用量、不调用模型、不更改登录与账号切换策略。
- 本地缓存位于 `~/Library/Application Support/Token Atlas/Orca/` 下，按安装来源和 Orca 配置区分。快照包含时间、模型、Token、费用、匿名会话编号及可能出现的账号标识末六位。索引使用带本地随机密钥的摘要代替文件路径、请求 ID 和会话 ID。不会缓存对话正文或登录凭据。停止读取不会删除已生成的索引或快照。**分享 CSV 或截图前请检查账号标识和用量信息。**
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
