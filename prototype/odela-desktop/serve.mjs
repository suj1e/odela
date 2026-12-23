import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST = path.join(__dirname, 'dist')
const HOST = '127.0.0.1'
const PORT = Number(process.env.PORT || 4317)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
}

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${HOST}:${PORT}`)
    let rel = decodeURIComponent(url.pathname)
    if (rel === '/') rel = '/index.html'
    const filePath = path.normalize(path.join(DIST, rel))
    if (!filePath.startsWith(DIST)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    let target = filePath
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) {
      // SPA fallback
      target = path.join(DIST, 'index.html')
    }
    const data = fs.readFileSync(target)
    const ext = path.extname(target).toLowerCase()
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
    })
    res.end(data)
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Internal error: ' + String(err))
  }
})

server.listen(PORT, HOST, () => {
  console.log(`odela prototype serving ${DIST} at http://${HOST}:${PORT}`)
})
