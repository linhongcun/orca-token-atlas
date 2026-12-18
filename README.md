<div align="center">
  <img src="icon.png" alt="" width="76" height="76">
  <h1>Token Atlas for Orca</h1>
  <p>在 Orca 里查看今天用了多少 Token、哪些模型最贵、哪些请求命中了缓存。</p>
  <p><a href="#安装">安装</a> · <a href="#数据来源">数据来源</a> · <a href="#费用怎么算">费用怎么算</a> · <a href="#隐私与权限">隐私与权限</a> · <a href="LICENSE">MIT</a></p>
</div>

**需要 macOS、Orca 桌面版、Magpie 和系统 Python 3。** 所有实时用量均由本机 Magpie 导出，包括 Orca 托管的 Devin 账号。插件不会安装这些依赖。

| 在哪里看 | 能看到什么 |
| --- | --- |
| 状态栏 | 今天的 Token 总量和预估美元费用 |
| 侧栏 | 今天、昨天、近 7 天、近 30 天、近一年的趋势和排行 |
| 完整看板 | 按模型、Agent 和来源对比用量，查看缓存命中率、首字耗时、请求明细，按筛选结果导出 CSV |

## 安装

1. 安装 [Orca 桌面版](https://www.onorca.dev/) **1.4.313 或更高版本**和 [Magpie](https://usemagpie.ai/)。把两个应用都放在 macOS 的「应用程序」文件夹。当前版本使用 `/Applications/Orca.app` 与 `/Applications/magpie.app`。
2. 打开 Magpie，确认用量页能显示所需来源。要读取本地会话，请在 Magpie 里允许读取对应 Agent。Orca 托管的 Devin 账号请参见[数据来源](#数据来源)。
3. 在终端运行 `/usr/bin/python3 --version`，确认 Python 3.9 或更高版本可用。若系统提示缺少开发工具，请先安装 Apple 命令行工具。插件使用 Python 标准库，无需安装 pip 或 npm 包。
4. 在 Orca 打开 **设置 → 插件 → 添加插件 → 从 Git URL 安装**，粘贴下面的仓库地址。

```text
https://github.com/linhongcun/orca-token-atlas
```

5. 核对发布者 `linhongcun`、版本和[权限](#隐私与权限)，确认信任后安装并启用。在当前工作区的标签页 **＋** 菜单选择 **Token Atlas 用量看板**，无需保存文件。首次读取近 30 天的记录可能需要约一分钟。

也可以使用 [Orca 的插件安装流程](https://api.onorca.dev/docs/plugins/overview)从命令行安装指定版本。

```sh
orca plugin install linhongcun/orca-token-atlas --json
```

首次安装会返回 `approval_required`。检查来源和权限后，按 Orca 本次返回的命令确认。更新时可在设置中检查更新，或运行 `orca plugin update linhongcun.token-atlas --json`。

> 从本地目录安装时，插件标识是 `local.token-atlas`。GitHub 版的标识是 `linhongcun.token-atlas`，设置、自定义单价与缓存分开保存。已有本地版的用户建议只启用其中一个，避免重复采集。

## 数据来源

在 **设置 → 插件 → Token Atlas → 数据来源** 中选择。

| 选项 | 采集范围 |
| --- | --- |
| Magpie 和 Orca 托管的 Devin（默认） | Magpie 默认来源，加上获准读取的托管账号。没有托管账号也可以使用 |
| 仅 Magpie 默认来源 | Magpie 导出的本地会话与网关记录，覆盖范围取决于版本、授权及本机已有记录 |
| 仅 Orca 托管的 Devin | 仍需 Magpie，逐个读取 Orca 管理的 Devin 本地会话库 |

如果 Codex 等来源有数据，Orca 里的 Devin 却没有，请在 Magpie 中允许读取 Devin 会话，再按住 **Shift** 点击刷新。插件在当前 Orca 配置目录的 `managed-data-accounts/devin` 下发现会话库，按账号分组，使用独立临时目录调用 Magpie。无需切换系统默认账号或启用网关。

同一数据库只读取一次。默认来源与托管来源存在重叠时，插件按可识别的会话、时间、模型及 Token 计数排除重复项。使用系统登录的 Devin 会话可能显示在 **Devin Local** 下。没有足够信息识别的模型保留为「未知模型」。

### 查询近一年

在侧栏或完整看板里选择 **近一年**。也可以在完整看板点击日历，直接选择过去 365 天内的任意日期。按北京时间计算，含今天和前 364 个自然日。

首次查询会读取当前来源可导出的历史。30 天内没有调用时也可以从空白页选择「查询近一年」。加载期间可先查看今天。完成后，点击月份可查看对应请求，按模型或来源筛选后也可以导出 CSV。完整看板的 31 至 90 天趋势按自然周汇总，超过 90 天按自然月汇总，首尾只计算选中部分。跨年时可能有 13 个自然月。

可查范围取决于本机仍保留的记录。看板会标出最早可用记录的日期，无法补回上游已清除的记录。年度查询需要 Magpie 支持 `usage --csv --days 365`。超出单份快照容量时会提示切换到单一来源。单次 CSV 导出上限为 64 MiB，大范围可分段导出。

### 刷新规则

- 默认按北京时间显示今天，每 5 分钟自动更新。可改为仅手动、10、15、30 或 60 分钟。
- 每个来源组合初始读取近 30 天，成功查询近一年后会保留 365 天的快照。普通刷新只重读今天，复用此前的历史记录。
- 在自动模式下，启动、跨天或检测到托管来源变化时会核对整个缓存时段。切换来源后会重新采集。查看纯历史日期时点击刷新，或按住 **Shift** 点击刷新，也会核对全部已加载日期。完整核对会比日常更新耗时更长。
- 导出失败会显示提示并保留最近一次成功的快照。首次没有数据时，先检查 Magpie 用量页、会话读取权限和应用安装路径。开发时验证过的 Magpie 版本为 `0.1.6651`，需要支持 `usage --csv today` 和 `usage --csv 30d`。

## 费用怎么算

每次请求先用 Magpie 导出的美元金额，包括明确记录的零费用。缺价时优先使用用户填写的单价，再尝试匹配 Devin 本地标准版 SWE-2.1 的规则。点击完整看板的 **预估费用** 即可修改。金额旁的 `+` 表示部分请求未计价。

SWE-2.1 默认按每百万新输入 **$2**、输出 **$10**、缓存读取 **$0.20** 折算模型价值。Pro、Max、Teams 套餐中的本地使用可能免额外费用，也可切换为套餐内免费、试用或企业 ACU 规则。Ultrafast、云端、网关及存在未定价缓存写入的请求不套用该本地规则。

单价来自 [Devin 模型文档](https://docs.devin.ai/desktop/models)，于 2026-12-18 核对。规则保存在代码中，优惠期按美国太平洋时间判断。插件不会查询套餐或账单，实际扣费以服务商账单为准。

## 隐私与权限

- Orca 会请求批准 `trusted-worker`。后台 Node 进程以当前 macOS 用户权限运行，可以访问本机文件和启动程序。请在信任源码与发布者后授权。声明的 Orca API 权限仅有 `settings:own` 和 `storage:own`，它们限定插件使用的宿主接口。
- 插件在本机调用系统 Python 和 Magpie 的用量导出命令。打开侧栏或看板时会调用 Orca CLI。插件不上传用量、不调用模型、不读取会话正文进行统计，也不修改账号或切换策略。
- 本地缓存位于 `~/Library/Application Support/Token Atlas/Orca/` 下，按安装来源和 Orca 配置区分。快照包含时间、模型、Token、费用、匿名会话编号及可能出现的账号标识末六位。缓存不保存会话正文、密钥或原始会话 ID。**分享 CSV 或截图前请检查账号标识和用量信息。**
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

这是独立社区插件。许可证为 [MIT](LICENSE)，不包含 Orca 或 Magpie 应用本身。
