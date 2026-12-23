# Realtime Drawing — совместное рисование в реальном времени

[![CI](https://github.com/martyshauskasmatvey-prog/realtime-drawing/actions/workflows/ci.yml/badge.svg)](.github/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-20%2B-339933?logo=nodedotjs&logoColor=white)

![WebSocket](https://img.shields.io/badge/WebSocket-ws-4f46e5)
![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)

Клиент-серверная платформа для одновременного рисования на общем холсте: WebSocket-синхронизация мазков, комнаты, курсоры участников, история рисунка и переподключение.

## Возможности

- Комнаты по имени (`?room=team-a`), до 30 участников.
- Синхронизация мазков в реальном времени (`stroke_start/point/end`).
- История рисунка: новый участник сразу видит уже нарисованное.
- Курсоры участников с именами и цветами.
- Инструменты: цвет, толщина, ластик-эффект через цвет фона, отмена своего мазка, очистка комнаты.
- Лимиты на размер сообщений и историю (защита от переполнения).

## Скриншот

![Realtime Drawing — общий холст и участники комнаты](docs/screenshot.png)

**🌐 Онлайн-демо (автономный режим):** https://martyshauskasmatvey-prog.github.io/realtime-drawing/

## Стек

- **Server:** Node.js 20+, `ws`, встроенный `http` (статика + WS на одном порту).
- **Client:** HTML5 Canvas + Pointer Events + ванильный JS (без сборки).
- **Tests:** `node:test`.

## Запуск

**Windows (one command):** `start-dev.cmd`

```bash
npm install
npm start
```

Откройте http://localhost:3000 в двух вкладках. Комната: `http://localhost:3000/?room=team-a`.

## Протокол (WebSocket)

Клиент → сервер: `stroke_start`, `stroke_point`, `stroke_end`, `cursor`, `undo`, `clear`  
Сервер → клиент: `welcome` (state + users + strokes), трансляция мазков/курсоров, `stroke_removed`, `cleared`, `users`.

## Тесты

```bash
npm test
```

## Roadmap

- [ ] Фигуры (линия, прямоугольник, эллипс) и текст.
- [ ] Экспорт в PNG/SVG и сохранение комнат в Redis.
- [ ] Авторизация и права на комнату.
- [ ] Батчинг точек и оптимизация отрисовки больших холстов.

## Лицензия

[MIT](LICENSE).
