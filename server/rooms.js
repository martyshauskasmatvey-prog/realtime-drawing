const MAX_STROKES = 500
const MAX_POINTS_PER_STROKE = 5000
const MAX_USERS_PER_ROOM = 30
const MAX_CANVAS = 10000

const PALETTE = [
  '#f87171', '#fb923c', '#facc15', '#4ade80',
  '#38bdf8', '#818cf8', '#c084fc', '#f472b6',
]

function clamp(value, min, max) {
  const n = Number(value)
  if (!Number.isFinite(n)) return min
  return Math.max(min, Math.min(max, n))
}

function safeColor(value, fallback = PALETTE[0]) {
  return typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value
    : fallback
}

function safePoint(p) {
  return {
    x: Math.round(clamp(p?.x, 0, MAX_CANVAS)),
    y: Math.round(clamp(p?.y, 0, MAX_CANVAS)),
  }
}

export class RoomManager {
  constructor() {
    this.rooms = new Map()
  }

  getRoom(name) {
    const key = String(name || 'default').trim().slice(0, 40) || 'default'
    if (!this.rooms.has(key)) {
      this.rooms.set(key, {
        name: key,
        users: new Map(), // clientId -> { clientId, name, color, ws }
        strokes: new Map(), // strokeId -> { id, ownerId, color, width, points }
      })
    }
    return this.rooms.get(key)
  }

  _send(ws, message) {
    if (!ws || (ws.readyState !== undefined && ws.readyState !== 1)) return
    ws.send(JSON.stringify(message))
  }

  _broadcast(room, message, excludeId = null) {
    for (const [id, user] of room.users) {
      if (id !== excludeId) this._send(user.ws, message)
    }
  }

  _usersList(room) {
    return [...room.users.values()].map(({ clientId, name, color }) => ({
      clientId, name, color,
    }))
  }

  join(roomName, { clientId, name, color }, ws) {
    const room = this.getRoom(roomName)
    const id = String(clientId || `u-${Math.random().toString(36).slice(2, 10)}`)
    if (!room.users.has(id) && room.users.size >= MAX_USERS_PER_ROOM) {
      this._send(ws, { type: 'error', message: 'Комната заполнена' })
      return null
    }
    const displayName = String(name || 'Аноним').trim().slice(0, 24) || 'Аноним'
    const userColor = safeColor(color, PALETTE[room.users.size % PALETTE.length])

    room.users.set(id, { clientId: id, name: displayName, color: userColor, ws })

    this._send(ws, {
      type: 'welcome',
      clientId: id,
      color: userColor,
      users: this._usersList(room),
      strokes: [...room.strokes.values()],
    })
    this._broadcast(room, { type: 'users', users: this._usersList(room) }, id)
    return { room, id }
  }

  leave(roomName, clientId) {
    const room = this.rooms.get(String(roomName || 'default'))
    if (!room || !room.users.delete(clientId)) return
    this._broadcast(room, { type: 'users', users: this._usersList(room) })
    if (room.users.size === 0) this.rooms.delete(room.name)
  }

  handle(roomName, clientId, message) {
    const room = this.rooms.get(String(roomName || 'default'))
    if (!room || !room.users.has(clientId) || !message || typeof message !== 'object') return
    const user = room.users.get(clientId)

    switch (message.type) {
      case 'stroke_start': {
        const proposed = message.strokeId
        let id = typeof proposed === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(proposed)
          ? proposed
          : `${clientId}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
        if (room.strokes.has(id)) id = `${id}-${Math.random().toString(36).slice(2, 6)}`
        const stroke = {
          id,
          ownerId: clientId,
          color: user.color,
          width: clamp(message.width, 1, 64),
          points: [safePoint(message)],
        }
        if (room.strokes.size >= MAX_STROKES) {
          const oldest = room.strokes.keys().next().value
          room.strokes.delete(oldest)
        }
        room.strokes.set(id, stroke)
        this._broadcast(room, { type: 'stroke_start', strokeId: id, clientId, ...stroke }, clientId)
        break
      }
      case 'stroke_point': {
        const stroke = room.strokes.get(message.strokeId)
        if (!stroke || stroke.ownerId !== clientId) return
        if (stroke.points.length >= MAX_POINTS_PER_STROKE) return
        const point = safePoint(message)
        stroke.points.push(point)
        this._broadcast(room, { type: 'stroke_point', strokeId: stroke.id, clientId, point }, clientId)
        break
      }
      case 'stroke_end': {
        const stroke = room.strokes.get(message.strokeId)
        if (!stroke || stroke.ownerId !== clientId) return
        this._broadcast(room, { type: 'stroke_end', strokeId: stroke.id, clientId }, clientId)
        break
      }
      case 'cursor': {
        this._broadcast(
          room,
          { type: 'cursor', clientId, color: user.color, point: safePoint(message) },
          clientId,
        )
        break
      }
      case 'undo': {
        // Удаляем последний мазок этого пользователя
        for (const [id, stroke] of [...room.strokes].reverse()) {
          if (stroke.ownerId === clientId) {
            room.strokes.delete(id)
            this._broadcast(room, { type: 'stroke_removed', strokeId: id })
            break
          }
        }
        break
      }
      case 'clear': {
        room.strokes.clear()
        this._broadcast(room, { type: 'cleared' })
        break
      }
      default:
        break
    }
  }
}
