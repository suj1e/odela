# 0003 多 harness 适配器架构

- 日期：2026-11-20
- 状态：已采纳

## 背景

产品要同时支持 OMP 和 Pi 两种 agent harness，后续还会加。两者都有原生 RPC，但协议不同：

- OMP：`omp --mode rpc-ui`，先发 `ready`，v1/v2 可协商，`session_settled`，`ask` 要显式开启。
- Pi：`pi --mode rpc`，无 `ready`，`agent_settled`，命令与 session entry 形状不同。
- OMP 文档明确写了与 Pi 只是部分 wire-compatible。

如果上层直接对接某一种协议，或为了统一降到 ACP，会丢掉原生能力，并且每加一个 harness 就要改一遍 UI。

## 选项

1. 单协议：所有 harness 通过 ACP 或统一代理接入。新增 harness 成本低，但 `ask`、host tools、subagents、voice 等原生能力覆盖不全。
2. 每个 harness 直接接 UI：实现快，但协议差异扩散到 desktop / mobile，新增 harness 等于新增一套客户端逻辑。
3. 每 harness 一个 adapter，向上归一成 workspace 模型：多一层翻译，但客户端只认一种模型。

## 结论

选 3。core 持有 harness 进程，`HarnessAdapter` 负责编码命令、解码帧、映射 transcript、声明能力；上层只消费 workspace 事件。

首批 adapter：OMP、Pi。ACP 仅作为「没有原生 RPC」的第三方 harness 的 fallback，不作为首选。

## 复审条件

- 某个 harness 没有可用的原生 RPC，且 ACP 能覆盖其核心能力。
- adapter 维护成本超过直接接 ACP 的收益。
- workspace 模型连续两次无法表达新 harness 的必要能力。

## 后果

- 每个 harness 需要一套 adapter 与 conformance fixture；CI 用 fake harness，不依赖真实模型。
- native session 文件是事实源，core 的 transcript 只是可重建缓存。
- relay 不需要理解 harness 协议，只转发 workspace 流量。
- 新增 harness 的改动范围限定在 `core` 的 adapter 与能力表，不动 desktop / mobile。
