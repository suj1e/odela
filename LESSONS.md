# 教训

一条事故一个块，五段缺一不可。没有证据的猜测不记。

## 格式

```md
**<一句话规则>**
- 事故：<commit / issue / PR>，后果是 <用户看到什么>
- 修复：<commit>
- 做对的样子：<commit>（可选）
- Seen N× (YYYY-MM-DD, YYYY-MM-DD)
```

同一类问题在不同日期出现 3 次，升级进 `docs/coding-standard.md` 或 CI，原处留索引。升级不是加文档，是加闸。

## 在册

**本地协议标识不要绑定网站域名**
- 事故：`fa1db08`，contract schema 的 `$id` 一度写成 `odela.dev` / `odela.beer`，后果是把本地协议和无关域名绑在一起，冻结后还要迁移。
- 修复：`d32cd02`，全部改成 `urn:odela:contracts:...`。
- Seen 1× (2026-11-20)

**跨文件 `oneOf` 先 bundle 再 codegen**
- 事故：contracts 初版直接把外部 `oneOf` 喂给 `oapi-codegen`，后果是生成失败或类型塌成不可用。
- 修复：`fa1db08`，`redocly bundle` 内联后再生成；examples 同时校验。
- Seen 1× (2026-11-20)

**同一事实只写一个源**
- 事故：`f773a92`，scope / roadmap / milestones 曾各写一份范围，后果是 agent 会读到互相矛盾的结论。
- 修复：`f773a92`，按 `docs/README.md` 的地图收敛；其他文档只链接。
- Seen 1× (2026-11-20)
