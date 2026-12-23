// Package daemontest 提供测试专用的 fake odela daemon（本地 socket JSON-RPC 服务端）。
package daemontest

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
)

// RPCError 是 fake daemon 返回的 JSON-RPC 错误。
type RPCError struct {
	Code    int               `json:"code"`
	Message string            `json:"message"`
	Data    map[string]string `json:"data,omitempty"`
}

// Request 是 fake daemon 收到的一条 JSON-RPC 请求。
type Request struct {
	ID     json.RawMessage
	Method string
	Params json.RawMessage
}

// Handler 处理请求并返回 result 或错误；返回 nil 错误时 result 可为 nil。
type Handler func(req Request) (any, *RPCError)

// Server 是监听本地 unix socket 的 fake JSON-RPC 服务端。
type Server struct {
	path     string
	listener net.Listener
	handler  Handler
	closed   chan struct{}
	wg       sync.WaitGroup
}

var socketSeq atomic.Int64

// StartTemp 在临时目录创建短路径 socket 并开始监听。
func StartTemp(handler Handler) (*Server, error) {
	dir := os.TempDir()
	path := filepath.Join(dir, fmt.Sprintf("odela-t-%d-%d.sock", os.Getpid(), socketSeq.Add(1)))
	_ = os.Remove(path)
	listener, err := net.Listen("unix", path)
	if err != nil {
		return nil, err
	}
	s := &Server{path: path, listener: listener, handler: handler, closed: make(chan struct{})}
	s.wg.Add(1)
	go s.acceptLoop()
	return s, nil
}

// SocketPath 返回 fake daemon 的 socket 路径。
func (s *Server) SocketPath() string { return s.path }

// Close 停止监听并删除 socket 文件。
func (s *Server) Close() {
	select {
	case <-s.closed:
		return
	default:
	}
	close(s.closed)
	_ = s.listener.Close()
	s.wg.Wait()
	_ = os.Remove(s.path)
}

func (s *Server) acceptLoop() {
	defer s.wg.Done()
	for {
		conn, err := s.listener.Accept()
		if err != nil {
			return
		}
		s.wg.Add(1)
		go func() {
			defer s.wg.Done()
			s.serveConn(conn)
		}()
	}
}

type wireRequest struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Method  string          `json:"method"`
	Params  json.RawMessage `json:"params"`
}

type wireResponse struct {
	JSONRPC string          `json:"jsonrpc"`
	ID      json.RawMessage `json:"id"`
	Result  any             `json:"result,omitempty"`
	Error   *RPCError       `json:"error,omitempty"`
}

func (s *Server) serveConn(conn net.Conn) {
	defer conn.Close()
	dec := json.NewDecoder(conn)
	for {
		var req wireRequest
		if err := dec.Decode(&req); err != nil {
			if err != io.EOF {
				return
			}
			return
		}
		result, rpcErr := s.handler(Request{ID: req.ID, Method: req.Method, Params: req.Params})
		resp := wireResponse{JSONRPC: "2.0", ID: req.ID, Error: rpcErr}
		if rpcErr == nil {
			resp.Result = result
		}
		data, err := json.Marshal(resp)
		if err != nil {
			return
		}
		if _, err := conn.Write(append(data, '\n')); err != nil {
			return
		}
	}
}
