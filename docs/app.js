const canvas = document.getElementById('canvas')
const ctx = canvas.getContext('2d')
const cursorsEl = document.getElementById('cursors')
const roomInput = document.getElementById('room')
const nameInput = document.getElementById('name')
const colorInput = document.getElementById('color')
const widthInput = document.getElementById('width')
const widthValue = document.getElementById('widthValue')
const statusEl = document.getElementById('status')
const usersEl = document.getElementById('users')

const params = new URLSearchParams(location.search)
let clientId = localStorage.getItem('drawing.clientId')
if (!clientId) {
  clientId = `u-${Math.random().toString(36).slice(2, 10)}`
  localStorage.setItem('drawing.clientId', clientId)
}
roomInput.value = params.get('room') || 'default'
nameInput.value = localStorage.getItem('drawing.name') || ''
colorInput.value = localStorage.getItem('drawing.color') || '#38bdf8'

const strokes = new Map() // strokeId -> stroke
const users = new Map() // clientId -> { name, color }
const remoteCursors = new Map() // clientId -> { name, color, point, el }

let ws = null
let activeStroke = null
let lastPointSent = 0
let lastCursorSent = 0

function send(message) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message))
}

function viewRect() {
  const rect = canvas.getBoundingClientRect()
  const scale = Math.min(rect.width / canvas.width, rect.height / canvas.height)
  return {
    left: rect.left + (rect.width - canvas.width * scale) / 2,
    top: rect.top + (rect.height - canvas.height * scale) / 2,
    scale,
  }
}

function toLogical(clientX, clientY) {
  const { left, top, scale } = viewRect()
  return {
    x: Math.round((clientX - left) / scale),
    y: Math.round((clientY - top) / scale),
  }
}

function toScreen(point) {
  const { left, top, scale } = viewRect()
  return { x: left + point.x * scale, y: top + point.y * scale }
}

function drawSegment(stroke, fromIndex = 0) {
  const pts = stroke.points
  if (!pts.length) return
  ctx.strokeStyle = stroke.color
  ctx.fillStyle = stroke.color
  ctx.lineWidth = stroke.width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (pts.length === 1) {
    ctx.beginPath()
    ctx.arc(pts[0].x, pts[0].y, stroke.width / 2, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  const start = Math.max(0, fromIndex - 1)
  ctx.beginPath()
  ctx.moveTo(pts[start].x, pts[start].y)
  for (let i = start + 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y)
  ctx.stroke()
}

function renderAll() {
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (const stroke of strokes.values()) drawSegment(stroke)
}

function renderUsers() {
  usersEl.innerHTML = ''
  for (const [id, user] of users) {
    const li = document.createElement('li')
    const dot = document.createElement('span')
    dot.className = 'dot'
    dot.style.background = user.color
    li.append(dot, document.createTextNode(user.name + (id === clientId ? ' (вы)' : '')))
    usersEl.append(li)
  }
}

function updateCursor(clientId, color, name, point) {
  let entry = remoteCursors.get(clientId)
  if (!entry) {
    const el = document.createElement('div')
    el.className = 'cursor'
    el.style.background = color
    cursorsEl.append(el)
    entry = { el }
    remoteCursors.set(clientId, entry)
  }
  entry.el.textContent = name
  entry.el.style.background = color
  const { x, y } = toScreen(point)
  entry.el.style.left = `${x}px`
  entry.el.style.top = `${y}px`
}

function removeStaleCursors() {
  for (const [id, entry] of remoteCursors) {
    if (!users.has(id) || id === clientId) {
      entry.el.remove()
      remoteCursors.delete(id)
    }
  }
}

const OFFLINE_DEMO = location.hostname.endsWith('.github.io')

function connect() {
  if (OFFLINE_DEMO) {
    statusEl.textContent = 'Автономный демо-режим (локальный холст)'
    users.set(clientId, { clientId, name: nameInput.value.trim() || 'Аноним (вы)', color: colorInput.value })
    renderUsers()
    return
  }
  const room = roomInput.value.trim() || 'default'
  const name = nameInput.value.trim() || 'Аноним'
  const color = colorInput.value
  localStorage.setItem('drawing.name', nameInput.value)
  localStorage.setItem('drawing.color', color)
  statusEl.textContent = `Подключение к «${room}»…`

  const proto = location.protocol === 'https:' ? 'wss' : 'ws'
  ws = new WebSocket(
    `${proto}://${location.host}/ws?room=${encodeURIComponent(room)}` +
    `&clientId=${encodeURIComponent(clientId)}&name=${encodeURIComponent(name)}&color=${encodeURIComponent(color)}`,
  )

  ws.addEventListener('open', () => { statusEl.textContent = `Комната: ${room} · онлайн` })
  ws.addEventListener('close', () => {
    statusEl.textContent = 'Соединение потеряно, переподключение…'
    strokes.clear()
    users.clear()
    renderAll()
    renderUsers()
    setTimeout(connect, 1500)
  })
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data)
    switch (msg.type) {
      case 'welcome':
        strokes.clear()
        for (const s of msg.strokes) strokes.set(s.id, s)
        users.clear()
        for (const u of msg.users) users.set(u.clientId, u)
        renderAll()
        renderUsers()
        removeStaleCursors()
        break
      case 'users':
        users.clear()
        for (const u of msg.users) users.set(u.clientId, u)
        renderUsers()
        removeStaleCursors()
        break
      case 'stroke_start':
        strokes.set(msg.strokeId, {
          id: msg.strokeId,
          ownerId: msg.clientId,
          color: msg.color,
          width: msg.width,
          points: msg.points || [],
        })
        renderAll()
        break
      case 'stroke_point': {
        const stroke = strokes.get(msg.strokeId)
        if (!stroke) break
        const prevLen = stroke.points.length
        stroke.points.push(msg.point)
        drawSegment(stroke, prevLen)
        break
      }
      case 'stroke_removed':
        strokes.delete(msg.strokeId)
        renderAll()
        break
      case 'cleared':
        strokes.clear()
        renderAll()
        break
      case 'cursor':
        updateCursor(msg.clientId, msg.color, users.get(msg.clientId)?.name || 'Гость', msg.point)
        break
      case 'error':
        statusEl.textContent = msg.message
        break
    }
  })
}

canvas.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.pointerType === 'mouse') return
  canvas.setPointerCapture(e.pointerId)
  const point = toLogical(e.clientX, e.clientY)
  activeStroke = {
    id: `${clientId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerId: clientId,
    color: colorInput.value,
    width: Number(widthInput.value),
    points: [point],
  }
  strokes.set(activeStroke.id, activeStroke)
  drawSegment(activeStroke)
  send({ type: 'stroke_start', strokeId: activeStroke.id, width: activeStroke.width, ...point })
})

canvas.addEventListener('pointermove', (e) => {
  const point = toLogical(e.clientX, e.clientY)
  const now = Date.now()
  if (now - lastCursorSent > 50) {
    send({ type: 'cursor', ...point })
    lastCursorSent = now
  }
  if (!activeStroke) return
  const prevLen = activeStroke.points.length
  activeStroke.points.push(point)
  drawSegment(activeStroke, prevLen)
  if (now - lastPointSent > 25) {
    send({ type: 'stroke_point', strokeId: activeStroke.id, ...point })
    lastPointSent = now
  }
})

function finishStroke() {
  if (!activeStroke) return
  send({ type: 'stroke_end', strokeId: activeStroke.id })
  activeStroke = null
}
canvas.addEventListener('pointerup', finishStroke)
canvas.addEventListener('pointercancel', finishStroke)

document.getElementById('undo').addEventListener('click', () => {
  for (const [id, stroke] of [...strokes].reverse()) {
    if (stroke.ownerId === clientId) {
      strokes.delete(id)
      renderAll()
      send({ type: 'undo' })
      break
    }
  }
})

document.getElementById('clear').addEventListener('click', () => {
  strokes.clear()
  renderAll()
  send({ type: 'clear' })
})

for (const el of [roomInput, nameInput]) {
  el.addEventListener('change', () => {
    if (OFFLINE_DEMO) {
      users.set(clientId, { clientId, name: nameInput.value.trim() || 'Аноним (вы)', color: colorInput.value })
      renderUsers()
      return
    }
    if (ws) ws.close()
    else connect()
  })
}
colorInput.addEventListener('change', () => {
  if (OFFLINE_DEMO) {
    users.set(clientId, { clientId, name: nameInput.value.trim() || 'Аноним (вы)', color: colorInput.value })
    renderUsers()
  }
})
widthInput.addEventListener('input', () => { widthValue.textContent = widthInput.value })

connect()
