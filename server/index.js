import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import { RoomManager } from './rooms.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const PUBLIC_DIR = path.resolve(__dirname, '../public')
const PORT = Number(process.env.PORT || 3000)
const MAX_PAYLOAD = 16 * 1024

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
}

const staticServer = http.createServer((req, res) => {
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ status: 'ok', rooms: rooms.rooms.size }))
    return
  }

  const urlPath = decodeURIComponent(new URL(req.url, `http://${req.headers.host}`).pathname)
  const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const filePath = path.resolve(PUBLIC_DIR, rel)
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403).end('Forbidden')
    return
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found')
      return
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' })
    res.end(data)
  })
})

const rooms = new RoomManager()
const wss = new WebSocketServer({ server: staticServer, path: '/ws', maxPayload: MAX_PAYLOAD })

wss.on('connection', (ws, req) => {
  const params = new URL(req.url, `http://${req.headers.host}`).searchParams
  const roomName = params.get('room') || 'default'
  const clientId = params.get('clientId') || null
  const name = params.get('name') || null
  const color = params.get('color') || null

  const joined = rooms.join(roomName, { clientId, name, color }, ws)
  if (!joined) {
    ws.close(4004, 'Room full')
    return
  }
  const { room, id } = joined

  ws.on('message', (raw) => {
    let msg
    try {
      msg = JSON.parse(raw.toString())
    } catch {
      return
    }
    rooms.handle(room.name, id, msg)
  })

  ws.on('close', () => rooms.leave(room.name, id))
  ws.on('error', () => rooms.leave(room.name, id))
})

staticServer.listen(PORT, () => {
  console.log(`Realtime Drawing: http://localhost:${PORT}`)
})
