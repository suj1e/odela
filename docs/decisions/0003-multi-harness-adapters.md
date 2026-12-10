# 0003 Harness adapter 边界

- 日期：2026-11-20
- 状态：已采纳；0017 将产品范围收敛为 Pi-only

## 背景

Pi 是当前唯一产品 harness。Pi 有原生 RPC，但协议细节不应扩散到 desktop / mobile；未来若新增 harness，也不应重写客户端。

如果上层直接对接 Pi 协议，或为了统一降到 ACP，会丢掉 Pi 原生能力，并且每加一个 harness 就要改一遍 UI。

## 选项

1. 单协议：所有 harness 通过 ACP 或统一代理接入。新增 harness 成本低，但原生能力覆盖不全。
2. 每个 harness 直接接 UI：实现快，但协议差异扩散到 desktop / mobile，新增 harness 等于新增一套客户端逻辑。
3. 每个 harness 一个 adapter，向上归一成 workspace 模型：多一层翻译，但客户端只认一种模型。

## 结论

选 3。core 持有 harness 进程，`HarnessAdapter` 负责编码命令、解码帧、映射 transcript、声明能力；上层只消费 workspace 事件。

当前产品只注册 Pi adapter。ACP 仅作为「没有原生 RPC」的第三方 harness 的 fallback，不作为首选。

## 复审条件

- 某个 harness 没有可用的原生 RPC，且 ACP 能覆盖其核心能力。
- adapter 维护成本超过直接接 ACP 的收益。
- workspace 模型连续两次无法表达新 harness 的必要能力。

## 后果

- Pi adapter 需要 conformance fixture；测试使用 core 内部 test harness，不依赖真实模型。
- native session 文件是事实源；core 不保存第二份 transcript，展示从原生文件重建。
- relay 不需要理解 harness 协议，只转发 workspace 流量。
- 未来新增 harness 的改动范围限定在 `core` 的 adapter 与能力表，不动 desktop / mobile。
