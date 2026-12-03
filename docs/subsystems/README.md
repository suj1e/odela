# 子系统契约

每个应用一页，固定四段：职责边界 / 状态与数据 / 会怎么坏 / 怎么验证。

| 应用 | 页面 | 状态 |
| --- | --- | --- |
| desktop | `desktop.md` | 初版 |
| core | `core.md` | 初版（含 harness adapter 方案） |
| mobile | [`../../apps/mobile/README.md`](../../apps/mobile/README.md) | M2 MVP 已并入 main |
| relay | [`../../apps/relay/README.md`](../../apps/relay/README.md) | M2 MVP 已并入 main |

规则：

- 改接口、状态迁移、失败行为，必须同 PR 改对应页。
- 页面只写契约与验证命令，不抄实现。
- 一页一屏；写不下说明边界没切干净。

## 模板

```md
# <应用>

## 职责边界

## 状态与数据

## 会怎么坏

## 怎么验证
```
