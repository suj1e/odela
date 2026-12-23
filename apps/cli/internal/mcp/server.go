// Package mcp 把 odela 的 8 个 MCP 工具接到官方 Go SDK（stdio NDJSON 传输），
// 工具调用转成 daemon JSON-RPC。
package mcp

import (
	"context"
	"io"

	sdk "github.com/modelcontextprotocol/go-sdk/mcp"

	"github.com/suj1e/odela/apps/cli/internal/rpc"
	appVersion "github.com/suj1e/odela/apps/cli/internal/version"
)

const serverName = "odela"

// Server 包装官方 MCP Go SDK server；defaultBotID 来自 ODELA_BOT_ID。
type Server struct {
	sdk          *sdk.Server
	client       *rpc.Client
	defaultBotID string
}

// NewServer 创建 MCP server 并注册 8 个工具；defaultBotID 用于省略 bot 时自动归属。
func NewServer(client *rpc.Client, defaultBotID string) *Server {
	s := &Server{client: client, defaultBotID: defaultBotID}
	s.sdk = sdk.NewServer(&sdk.Implementation{Name: serverName, Version: appVersion.Version}, nil)
	s.registerTools()
	return s
}

// Serve 在传入的 stdio 流上运行 MCP server（官方 SDK IOTransport，换行分隔 JSON）。
func (s *Server) Serve(ctx context.Context, in io.Reader, out io.Writer) error {
	transport := &sdk.IOTransport{
		Reader: io.NopCloser(in),
		Writer: nopWriteCloser{Writer: out},
	}
	return s.sdk.Run(ctx, transport)
}

type nopWriteCloser struct {
	io.Writer
}

func (nopWriteCloser) Close() error { return nil }
