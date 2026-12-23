# 贡献

## 分支与提交

- 分支：`feat/<主题>`、`fix/<主题>`、`docs/<主题>`、`chore/<主题>`，小写连字符。
- 提交：`<type>: <一句话>`，type 用 `feat` / `fix` / `docs` / `refactor` / `test` / `chore`。
- 一个 PR 一个目标；两件事就拆两个 PR。

## PR 必须写

1. 改了什么、为什么。
2. 怎么验证：在哪个 head 上跑了什么，结果如何；至少包含 `just check`。
3. 没验证什么。
4. 职责与文件边界：有没有重复造框架/工具已有的轮子、新增依赖的理由、需要拆分的文件。
5. 影响的契约与文档：`contracts/`（`openrpc.json` + `schemas/`）、相关 docs / 应用 README；没有就写「无」。
6. 回退方式。

## 停审条件

出现任一条，评审直接停下，不进入细节讨论：

- CI 未绿，或验证写在别的 commit 上。
- 改了 `contracts/` 或接口行为，但没有同 PR 更新 `contracts/` 文档与相关 docs（`just check-contracts` 必须绿）。
- PR 混入范围外文件。
- 引入密钥、令牌、真实用户数据。
- 没有回退方式，或回退会丢数据。

## 合并

- 评审通过后，在审过的 head 上合并：`gh pr merge <n> --squash --match-head-commit <sha>`。
- head 变了就重新评审，不绕过。
- 合并后确认 `main` 的 CI 仍绿。
