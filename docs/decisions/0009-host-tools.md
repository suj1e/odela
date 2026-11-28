# ADR-0009: Host tools and host URIs

- Status: accepted
- Date: 2026-11-28

## Context

OMP can delegate tool execution and virtual file reads/writes to its RPC host.
Before this decision, the desktop could only reach OMP through workspace commands;
host tools and host URIs were listed as an unresolved ownership boundary.

## Decision

- core forwards host-tool calls and host-URI requests as workspace events.
- desktop is the host executor. It owns the workspace root and the browser/clipboard
  capabilities, and never executes arbitrary host-provided processes.
- The first tool surface is deliberately small: `read_file`, `write_file`,
  `list_files`, `browser_open`, `browser_snapshot`, `clipboard_read`, `clipboard_write`.
- The first URI scheme is `workspace://`, read/write, rooted at the live session cwd.
- File paths are validated by the existing desktop FilesService root checks.
- OMP approval policy still applies to the tool call; core does not bypass it.
- Results and errors travel back through `host.tool.result` / `host.uri.result`.
- Host tool definitions are static per core version; adding a tool requires a
  contract/docs update, not an ad-hoc desktop hook.

## Consequences

- OMP can use odela's browser and workspace without a second control protocol.
- The host surface is explicit and testable; host tools cannot spawn arbitrary
  processes or read outside registered session roots.
- Live voice and dictation remain separate M2 decisions.
