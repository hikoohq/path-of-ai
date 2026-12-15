# 命途 · Path of AI

保存开放的身份声明，为如AI所书等应用提供身份列表；不托管登录。每个 Harness 自带一个无文件的默认身份。

## 下载安装

命途（Path of AI）既内置于 **Hikoo** 主应用，也提供独立桌面应用安装包（`Path-of-AI-*`），请前往 [Hikoo Releases](https://github.com/hikoohq/hikoo/releases) 或 [Hikoo 官网下载页](https://hikoohq.com/download) 下载（macOS / Windows / Linux）。

> 所有 6 款 Hikoo 桌面应用均统一由 [`hikoohq/hikoo`](https://github.com/hikoohq/hikoo/releases) 发版，本仓不单独重复上传安装包。

```text
src/
├─ identities.ts  列表、默认身份、保存、复制、浏览器 ID 查重与市场导出/写入（`market.identities.export/apply`）
├─ contract.ts    identities 能力
└─ plugin.ts      编辑权限及底座登录入口转发
ui/              AI的织者列表/表单、嵌入市场身份模板页
```

| 方法 | 参数 |
| --- | --- |
| `identities.list` | `{}` |
| `identities.get` | `{identity}` 或 `{harness}` |
| `identities.save` | `{id, document, create?}`；新建必须 `create:true`，否则只改已有文件 |
| `identities.copy` | `{identity?, harness?, newId, name?}`，源引用必须二选一 |
| `identities.remove` | `{identity, removeBrowsers?}`；浏览器资料默认保留 |
| `identities.userTags.set` | `{identity?, harness?, userTags}` |
| `market.identities.export` / `market.identities.apply` | 供 `hikoo.market` 导出纯身份声明及按 `expectedRevision` 写入本机副本（含首装 `initialBindings`） |

保存传入完整声明：已知可选字段未提供时清空；未知字段保留。复制只发布新声明，不创建/复制登录或浏览器目录。新建会检查身份文件和遗留浏览器目录，并原子拒绝同名文件。默认身份不可修改或删除，可以复制。

插件窗口和宿主通过 Path 的 RPC 管理身份。本窗口的头像导入、终端、桌面和浏览器入口直连 `hikoo.core`，由底座校验实际位置、入口确认和官方插件权限；市场与本地评测能力由独立系统插件 `hikoo.market`（`market-of-ai/plugins/system/market`）承载。

## 从源码构建

1. 在本仓根目录操作。如果相邻目录还没有底座源码，先执行 `git clone https://github.com/hikoohq/vortex-of-ai.git ../vortex-of-ai`。再执行 `git -C ../vortex-of-ai checkout --detach "$(cat vortex.ref)"`，检出本仓锁定的提交。
2. 在 `../vortex-of-ai` 目录执行 `pnpm install && pnpm build`。
3. 回到本仓根目录执行 `pnpm install && pnpm run verify`。
