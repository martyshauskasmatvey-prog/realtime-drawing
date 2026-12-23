import test from 'node:test'
import assert from 'node:assert/strict'
import { RoomManager } from '../server/rooms.js'

function fakeSocket() {
  return { readyState: 1, messages: [], send(raw) { this.messages.push(JSON.parse(raw)) }, last() { return this.messages.at(-1) } }
}

test('join sends welcome with history and notifies others', () => {
  const manager = new RoomManager()
  const a = fakeSocket()
  manager.join('team', { clientId: 'a', name: 'Аня', color: '#ff0000' }, a)
  assert.equal(a.last().type, 'welcome')
  assert.equal(a.last().clientId, 'a')
  assert.equal(a.last().color, '#ff0000')

  manager.handle('team', 'a', { type: 'stroke_start', strokeId: 's1', x: 10, y: 20, width: 5 })
  manager.handle('team', 'a', { type: 'stroke_point', strokeId: 's1', x: 30, y: 40 })
  manager.handle('team', 'a', { type: 'stroke_end', strokeId: 's1' })

  const b = fakeSocket()
  manager.join('team', { clientId: 'b', name: 'Боря' }, b)
  assert.equal(b.last().type, 'welcome')
  assert.equal(b.last().strokes.length, 1)
  assert.equal(b.last().strokes[0].points.length, 2)
})

test('stroke events are broadcast to other room members only', () => {
  const manager = new RoomManager()
  const a = fakeSocket(), b = fakeSocket()
  manager.join('r', { clientId: 'a' }, a)
  manager.join('r', { clientId: 'b' }, b)
  a.messages.length = 0
  b.messages.length = 0

  manager.handle('r', 'a', { type: 'stroke_start', strokeId: 's1', x: 1, y: 2 })
  assert.equal(a.messages.length, 0)
  assert.equal(b.last().type, 'stroke_start')
  assert.equal(b.last().strokeId, 's1')

  manager.handle('r', 'a', { type: 'stroke_point', strokeId: 's1', x: 5, y: 6 })
  assert.equal(b.last().point.x, 5)
})

test('undo removes last own stroke and clear empties room', () => {
  const manager = new RoomManager()
  const a = fakeSocket(), b = fakeSocket()
  manager.join('r', { clientId: 'a' }, a)
  manager.join('r', { clientId: 'b' }, b)
  manager.handle('r', 'a', { type: 'stroke_start', strokeId: 's1', x: 1, y: 1 })
  manager.handle('r', 'b', { type: 'stroke_start', strokeId: 's2', x: 2, y: 2 })

  manager.handle('r', 'b', { type: 'undo' })
  assert.equal(manager.getRoom('r').strokes.has('s2'), false)
  assert.equal(a.last().strokeId, 's2')

  manager.handle('r', 'a', { type: 'clear' })
  assert.equal(manager.getRoom('r').strokes.size, 0)
  assert.equal(b.last().type, 'cleared')
})

test('leave removes user and cleans empty room', () => {
  const manager = new RoomManager()
  manager.join('r', { clientId: 'a' }, fakeSocket())
  manager.leave('r', 'a')
  assert.equal(manager.rooms.has('r'), false)
})
