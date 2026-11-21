# 0004 M1 性能基线

## 问题

M1 的 desktop 在真实机器上的启动成本是多少？现有控件能否支撑长列表和流式 Markdown，哪些还没有压测？

## 环境

| 项 | 值 |
| --- | --- |
| 机器 | Apple M1 Max |
| 系统 | macOS 27.2 |
| Go / MyGo | Go 1.27.4 / MyGo 0.10.0 |
| 构建 | `just package`（darwin universal / windows amd64 / linux amd64） |

## 测量

### 启动到 control ready

每次先退出 app，删除 `control.sock`，再从 app bundle 启动，轮询 socket 出现：

```text
startup_1=0.340s
startup_2=0.311s
startup_3=0.348s
```

这是 core 已在运行、app 进程启动到本地 control server 可接管的耗时；不含首次 core 冷启动与 OMP 会话 spawn。

### 产物

| 产物 | 大小 |
| --- | --- |
| `odela.app`（universal） | 53.9 MB |
| `odela-0.1.0.dmg` | 21.3 MB |
| `odela-setup-0.1.0-amd64.exe` | 11.0 MB |
| `odela-0.1.0-linux-amd64.tar.gz` | 13.6 MB |

### 控件预算（MyGo 官方基准，见 `docs/subsystems/desktop.md`）

- 1,000 个静态标签约 397 µs/帧。
- 3,000 行 `List` 中一行变化约 0.2 ms。
- 50 KB Markdown 约 1.3 ms/帧。
- 流式 Markdown 每帧 16 字节约 0.8 ms。

## 结论

- 启动到 control ready 约 0.31–0.35s，满足本地工具的即时感。
- 长列表/流式文本使用 `List`/`Table` 与 `ui/markdown`，沿用官方预算。
- **未压测**：真实仓库 3,000+ 文件树、50 KB 历史 transcript、多个 WebView 标签同时存在、长时间会话的内存增长。发布前补一次真实数据压测。
