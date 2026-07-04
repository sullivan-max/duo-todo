# Duo Todo 跨设备实时同步架构设计

## Part A: System Design

### 1. Implementation Approach

#### 核心技术挑战

| 挑战 | 解决方案 |
|------|----------|
| 跨设备实时同步 | WebSocket 全双工通信替代 BroadcastChannel |
| 多项目隔离 | Room 机制：每个 projectId 对应一个 WebSocket room，消息按房间路由 |
| 新设备首次加入 | 服务器维护项目状态快照，客户端 join-room 时下发 `sync-project` |
| 数据持久化 | 服务器内存 + `data.json` 文件备份；客户端 localStorage 作为本地缓存 |
| 移动端兼容 | WebSocket 在 iOS Safari / Android Chrome 上原生支持，无需 polyfill |
| 网络不稳定 | 指数退避自动重连 + 消息队列（断线期间缓存发送） |
| 部署简单 | 单 Node.js 进程同时提供 WebSocket 服务 + 静态文件托管 |

#### 框架与库选型

| 组件 | 选型 | 理由 |
|------|------|------|
| WebSocket 服务端 | `ws@^8.16.0` | Node.js 最轻量 WebSocket 库，无额外依赖，API 简洁 |
| HTTP 静态文件 | Node.js 内置 `http` + `fs` | 零依赖，避免引入 express |
| 前端 WebSocket | 浏览器原生 `WebSocket` API | 无需额外库 |
| 数据备份 | `fs.writeFile` (JSON) | 简单可靠，debounce 1s 写入 |

#### 架构模式

```
┌──────────────────────────────────────────────────────────┐
│                    Node.js Server (:3000)                │
│                                                          │
│  ┌─────────────┐        ┌──────────────────────────┐    │
│  │  HTTP Server │        │   WebSocketServer (/ws)  │    │
│  │  (dist/ 静态) │        │                          │    │
│  └─────────────┘        │  ┌──────────────────┐    │    │
│                         │  │  ProjectStore     │    │    │
│                         │  │  (Map<id,Project>) │    │    │
│                         │  └────────┬─────────┘    │    │
│                         │           │              │    │
│                         │  ┌────────▼─────────┐    │    │
│                         │  │  RoomManager      │    │    │
│                         │  │  (Map<id,Set<ws>>) │    │    │
│                         │  └──────────────────┘    │    │
│                         └──────────────────────────┘    │
│                         ┌──────────────────────────┐    │
│                         │  data.json (持久化备份)    │    │
│                         └──────────────────────────┘    │
└──────────────────────────────────────────────────────────┘
         ▲                              ▲
         │ WebSocket (/ws)              │ WebSocket (/ws)
         │                              │
┌────────┴────────┐           ┌────────┴────────┐
│   Client A (PC)  │           │  Client B (手机) │
│                  │           │                  │
│  ┌────────────┐  │           │  ┌────────────┐  │
│  │ SyncClient │  │           │  │ SyncClient │  │
│  └─────┬──────┘  │           │  └─────┬──────┘  │
│        │         │           │        │         │
│  ┌─────▼──────┐  │           │  ┌─────▼──────┐  │
│  │ TodoStore  │  │           │  │ TodoStore  │  │
│  └─────┬──────┘  │           │  └─────┬──────┘  │
│        │         │           │        │         │
│  ┌─────▼──────┐  │           │  ┌─────▼──────┐  │
│  │ localStorage│  │           │  │ localStorage│  │
│  └────────────┘  │           │  └────────────┘  │
└──────────────────┘           └──────────────────┘
```

### 2. File List

#### 新建文件

| 文件路径 | 说明 |
|----------|------|
| `server/index.js` | WebSocket 服务器 + HTTP 静态文件托管 + Room 管理 + JSON 持久化 |
| `server/package.json` | 服务器依赖声明（ws） |
| `server/.gitignore` | 忽略 node_modules、data.json |
| `src/sync.ts` | WebSocket 客户端封装（自动重连、心跳、消息队列、Room 管理） |

#### 修改文件

| 文件路径 | 修改内容 |
|----------|----------|
| `src/types.ts` | 扩展 `SyncMessage` 类型，新增 `hello` / `welcome` / `join-room` / `leave-room` / `sync-project` / `error` 消息 |
| `src/store.ts` | 移除 BroadcastChannel 逻辑，集成 `SyncClient`；新增服务器状态合并逻辑 |
| `package.json` | 新增 `dev:server` / `start` 脚本 |
| `vite.config.ts` | 新增 `/ws` 代理到 `ws://localhost:3000`（开发模式） |
| `tsconfig.json` | 排除 `server/` 目录（纯 JS，不参与 TS 编译） |

### 3. Data Structures and Interfaces

```mermaid
classDiagram
    class TodoStore {
        -projects: Project[]
        -currentUser: User|null
        -activeProjectId: string|null
        -syncClient: SyncClient
        -listeners: Set~Listener~
        -patCallbacks: Set~PatCallback~
        -presenceMap: Map~string,PresenceInfo~
        -version: number
        +subscribe(listener) () => void
        +getVersion() number
        +getCurrentUser() User|null
        +setUser(user: User) void
        +switchUser() void
        +getActiveProjectId() string|null
        +setActiveProject(projectId: string|null) void
        +getProjects() Project[]
        +getProject(id: string) Project|undefined
        +createProject(title, desc, color) Project
        +deleteProject(id: string) void
        +joinProject(id: string) string
        +getInviteLink(project: Project) string
        +addTodo(projectId, title, desc, priority) void
        +toggleTodo(projectId, todoId) void
        +setTodoStatus(projectId, todoId, status) void
        +deleteTodo(projectId, todoId) void
        +addReply(projectId, todoId, emoji) void
        +sendPat(projectId, toUserId) void
        +onPat(callback) () => void
        +isUserOnline(userId) boolean
        +getOnlineMembers(projectId) User[]
        -handleSyncMessage(msg: SyncMessage) void
        -sendToServer(msg: SyncMessage) void
        -mergeServerProjects(projects: Project[]) void
        -notify() void
    }

    class SyncClient {
        -ws: WebSocket|null
        -url: string
        -reconnectAttempts: number
        -maxReconnectAttempts: number
        -reconnectDelay: number
        -messageQueue: string[]
        -joinedRooms: Set~string~
        -onMessage: (msg) => void
        -onConnect: () => void
        -onDisconnect: () => void
        -heartbeatTimer: number|null
        +send(msg: SyncMessage) void
        +joinRoom(projectId: string) void
        +leaveRoom(projectId: string) void
        +disconnect() void
        +isConnected() boolean
        -connect() void
        -handleOpen() void
        -handleMessage(data: string) void
        -handleClose() void
        -scheduleReconnect() void
        -startHeartbeat() void
        -flushQueue() void
    }

    class ServerProjectStore {
        -projects: Map~string,Project~
        -dataFile: string
        -saveTimer: number|null
        +getProject(id: string) Project|undefined
        +getAllProjects() Project[]
        +upsertProject(project: Project) void
        +deleteProject(id: string) void
        +load() void
        -scheduleSave() void
        -save() void
    }

    class ServerRoomManager {
        -rooms: Map~string,Set~WebSocket~~
        -connections: Map~WebSocket,ConnectionMeta~
        +join(ws: WebSocket, projectId: string) void
        +leave(ws: WebSocket, projectId: string) void
        +broadcast(projectId: string, msg: SyncMessage, exclude?: WebSocket) void
        +removeConnection(ws: WebSocket) void
        +getRoomMembers(projectId: string) WebSocket[]
    }

    class ConnectionMeta {
        +user: User|null
        +rooms: Set~string~
    }

    class Project {
        +id: string
        +title: string
        +description: string
        +color: string
        +inviteCode: string
        +members: User[]
        +todos: Todo[]
        +createdAt: number
        +createdBy: string
    }

    class User {
        +id: string
        +nickname: string
        +avatar: string
    }

    class Todo {
        +id: string
        +title: string
        +description: string
        +priority: Priority
        +status: TodoStatus
        +createdBy: string
        +createdAt: number
        +completedBy: string
        +completedAt: number
        +replies: EmojiReply[]
    }

    TodoStore --> SyncClient : owns
    SyncClient ..> WebSocketServer : connects via WebSocket
    ServerRoomManager --> ConnectionMeta : tracks per-connection
    ServerProjectStore --> Project : stores
    TodoStore --> Project : manages
    Project --> User : members
    Project --> Todo : todos
    Todo --> EmojiReply : replies
```

### 4. Program Call Flow

#### 4.1 应用启动 + 连接建立

```mermaid
sequenceDiagram
    participant C as Client (TodoStore)
    participant S as SyncClient
    participant WSS as WebSocket Server
    participant Store as ServerProjectStore

    C->>C: constructor() - load localStorage
    C->>S: new SyncClient(url, onMessage, onConnect)
    S->>S: connect() - new WebSocket(url)
    S->>WSS: WS handshake
    WSS-->>S: connection open
    S->>S: handleOpen() - flushQueue()
    S->>C: onConnect()
    C->>S: send({ type: 'hello', user: currentUser })
    S->>WSS: { type: 'hello', user: {...} }
    WSS->>WSS: Store user in ConnectionMeta
    WSS->>Store: getAllProjects()
    Store-->>WSS: Project[]
    WSS-->>S: { type: 'welcome', projects: [...] }
    S->>C: onMessage({ type: 'welcome', projects })
    C->>C: mergeServerProjects() - merge into localStorage
    Note over C: If activeProjectId set, auto join-room
```

#### 4.2 加入项目房间 + 状态同步

```mermaid
sequenceDiagram
    participant C as Client
    participant S as SyncClient
    participant WSS as WebSocket Server
    participant Room as RoomManager
    participant Store as ServerProjectStore

    C->>C: setActiveProject(projectId)
    C->>S: joinRoom(projectId)
    S->>S: joinedRooms.add(projectId)
    S->>WSS: { type: 'join-room', projectId }
    WSS->>Room: join(ws, projectId)
    Room->>Room: rooms.get(projectId).add(ws)
    WSS->>Store: getProject(projectId)
    Store-->>WSS: Project
    WSS-->>S: { type: 'sync-project', project: {...} }
    S->>C: onMessage({ type: 'sync-project', project })
    C->>C: Replace local project with server version
    C->>C: saveProjects() - persist to localStorage
    C->>C: notify() - trigger React re-render
```

#### 4.3 创建待办 (跨设备同步)

```mermaid
sequenceDiagram
    participant A as User A (Client)
    participant SA as SyncClient A
    participant WSS as WebSocket Server
    participant Room as RoomManager
    participant Store as ServerProjectStore
    participant SB as SyncClient B
    participant B as User B (Client)

    A->>A: addTodo(projectId, title, desc, priority)
    A->>A: Update local projects array
    A->>A: saveProjects() - localStorage
    A->>SA: send({ type: 'project-update', project })
    SA->>WSS: { type: 'project-update', project: {...} }
    WSS->>Store: upsertProject(project)
    Store->>Store: scheduleSave() - debounce 1s
    WSS->>Room: broadcast(projectId, msg, exclude=A)
    Room->>Room: Find all ws in room except sender
    Room->>SB: { type: 'project-update', project: {...} }
    SB->>B: onMessage({ type: 'project-update', project })
    B->>B: Replace local project
    B->>B: saveProjects() - localStorage
    B->>B: notify() - React re-render
```

#### 4.4 拍一拍通知

```mermaid
sequenceDiagram
    participant A as User A
    participant WSS as WebSocket Server
    participant Room as RoomManager
    participant B as User B

    A->>WSS: { type: 'pat', projectId, fromUser, toUserId }
    WSS->>Room: broadcast(projectId, msg)
    Room->>B: { type: 'pat', projectId, fromUser, toUserId }
    B->>B: Check toUserId === currentUser.id
    B->>B: Trigger patCallbacks -> PatAnimation
```

#### 4.5 在线状态 + 心跳

```mermaid
sequenceDiagram
    participant A as User A
    participant WSS as WebSocket Server
    participant B as User B

    loop Every 3s
        A->>WSS: { type: 'presence', userId, nickname, avatar, projectId }
        WSS->>B: broadcast to room
        B->>B: Update presenceMap - lastSeen = now
    end

    loop Every 2s (client-side check)
        B->>B: Check presenceMap for stale entries (>8s)
        B->>B: Remove stale -> notify()
    end
end
```

#### 4.6 断线重连

```mermaid
sequenceDiagram
    participant C as Client
    participant S as SyncClient
    participant WSS as WebSocket Server

    Note over S,WSS: Connection drops
    S->>S: handleClose() - onDisconnect()
    S->>S: reconnectAttempts = 1
    S->>S: setTimeout(reconnect, 1000ms)
    S->>C: onDisconnect() - UI shows "reconnecting"
    S->>WSS: new WebSocket(url)
    alt Reconnect success
        WSS-->>S: connection open
        S->>S: flushQueue() - send buffered messages
        S->>C: onConnect()
        C->>S: send({ type: 'hello', user })
        S->>S: Re-join all rooms from joinedRooms set
        Note over S: reconnectAttempts reset to 0
    else Reconnect fail
        S->>S: reconnectAttempts++
        S->>S: delay = min(1000 * 2^attempts, 10000)
        S->>S: setTimeout(reconnect, delay)
    end
```

#### 4.7 用户离开

```mermaid
sequenceDiagram
    participant C as Client
    participant S as SyncClient
    participant WSS as WebSocket Server
    participant Room as RoomManager

    C->>S: disconnect() (on beforeunload)
    S->>WSS: { type: 'presence-leave', userId, projectId }
    WSS->>Room: broadcast to room
    S->>WSS: ws.close()
    WSS->>WSS: ws 'close' event
    WSS->>Room: removeConnection(ws)
    Room->>Room: Remove ws from all rooms
    WSS->>WSS: Broadcast presence-leave to affected rooms
```

### 5. Anything UNCLEAR

| # | 待明确事项 | 当前假设 |
|---|-----------|----------|
| 1 | 服务器部署环境（VPS / Docker / 内网）？ | 假设 VPS，直接 `node index.js` 运行，端口 3000 |
| 2 | 是否需要 HTTPS/WSS？ | 生产环境建议反向代理（nginx）处理 TLS，应用层不处理 |
| 3 | 多个服务器实例间的数据同步？ | 单实例，不考虑水平扩展（双人应用足够） |
| 4 | 用户身份认证？ | 无认证，用户 ID 在客户端生成（同现有逻辑），服务器信任客户端 |
| 5 | 项目数据保留策略？ | 服务器 data.json 永久保留，除非手动删除 |
| 6 | 旧版 BroadcastChannel 是否保留？ | **保留作为降级方案**：WebSocket 连接失败时回退到 BroadcastChannel，保证同浏览器多标签页仍可用 |

---

## Part B: Task Decomposition

### 6. Required Packages

#### 服务器端 (`server/package.json`)

```
- ws@^8.16.0: WebSocket 服务器实现
```

#### 前端（无新增依赖）

```
- react@^18.3.1: 已有
- react-dom@^18.3.1: 已有
- 浏览器原生 WebSocket API: 无需安装
```

### 7. Task List

#### T01: WebSocket 服务器端实现

| 字段 | 内容 |
|------|------|
| **Task ID** | T01 |
| **Task Name** | WebSocket 服务器端实现（静态托管 + Room 路由 + 持久化） |
| **Source Files** | `server/index.js`（新建）, `server/package.json`（新建）, `server/.gitignore`（新建） |
| **Dependencies** | 无 |
| **Priority** | P0 |
| **Description** | 实现完整的服务器端：<br>1. HTTP 服务器托管 `../dist/` 静态文件（SPA fallback 到 index.html）<br>2. WebSocketServer 挂载在 `/ws` 路径，使用 `ws` 库<br>3. RoomManager：`Map<projectId, Set<WebSocket>>`，消息按房间广播（排除发送者）<br>4. ServerProjectStore：`Map<projectId, Project>` 内存存储 + `data.json` debounce 持久化（1s）<br>5. 启动时从 `data.json` 加载项目数据<br>6. 消息处理：`hello` → 返回 `welcome` + 所有项目；`join-room` → 加入房间 + 返回 `sync-project`；`project-update` → 存储 + 广播；`project-delete` → 删除 + 广播；`presence` / `presence-leave` / `pat` → 直接广播到对应房间<br>7. 连接断开：从所有 room 移除，广播 `presence-leave`<br>8. 端口通过 `PORT` 环境变量配置，默认 3000 |

#### T02: 前端同步协议与传输层改造

| 字段 | 内容 |
|------|------|
| **Task ID** | T02 |
| **Task Name** | 同步协议扩展 + SyncClient 传输层 + Store 改造 |
| **Source Files** | `src/types.ts`（修改）, `src/sync.ts`（新建）, `src/store.ts`（修改） |
| **Dependencies** | T01（需要服务器端进行联调，但可先独立编码） |
| **Priority** | P0 |
| **Description** | **`src/types.ts`**：扩展 `SyncMessage` 联合类型，新增 `hello` / `welcome` / `join-room` / `leave-room` / `sync-project` / `error` 六种消息类型，保留原有五种。<br><br>**`src/sync.ts`**（新建）：封装 `SyncClient` 类——WebSocket 连接管理、指数退避自动重连（1s → 2s → 4s → ... → 10s 上限，最多 10 次）、消息队列（断线缓存、重连后 flush）、joinRoom/leaveRoom 房间管理、心跳检测（30s ping）、连接状态回调。URL 自动判断：dev 模式走 Vite 代理 `/ws`，prod 模式同源 `/ws`。<br><br>**`src/store.ts`**：移除 `BroadcastChannel` 相关代码（`initChannel` / `broadcast` / `channel` 属性），替换为 `SyncClient` 实例。`broadcast()` 方法改为 `sendToServer()`，委托给 `SyncClient.send()`。`handleSyncMessage` 新增 `welcome` / `sync-project` 分支。`setActiveProject` 时调用 `syncClient.joinRoom()` / `leaveRoom()`。`constructor` 中初始化 `SyncClient` 并在 `onConnect` 回调中发送 `hello` + 重新加入房间。`switchUser` 中发送 `presence-leave` 后断开重连。保留 `localStorage` 作为本地缓存，服务器数据合并时以服务器为准。保留 BroadcastChannel 作为降级 fallback（WebSocket 连接失败时启用）。 |

#### T03: 开发与部署配置

| 字段 | 内容 |
|------|------|
| **Task ID** | T03 |
| **Task Name** | Vite 代理配置 + 脚本配置 + TS 配置 |
| **Source Files** | `package.json`（修改）, `vite.config.ts`（修改）, `tsconfig.json`（修改） |
| **Dependencies** | T01, T02 |
| **Priority** | P1 |
| **Description** | **`package.json`**：新增 scripts——`"dev:server": "cd server && node index.js"`、`"start": "cd server && node index.js"`。保留原有 `dev` / `build` / `preview`。<br><br>**`vite.config.ts`**：在 `server` 配置中新增 `proxy`，将 `/ws` 代理到 `ws://localhost:3000`（`ws: true`），开发模式下前端 WebSocket 请求自动转发到服务器。<br><br>**`tsconfig.json`**：在 `exclude` 中添加 `"server"` 目录，避免 TypeScript 编译器检查纯 JS 服务器代码。 |

### 8. Shared Knowledge

#### WebSocket 消息类型枚举

```
// Client → Server
'hello'          — 握手：{ type: 'hello', user: User }
'join-room'      — 加入房间：{ type: 'join-room', projectId: string }
'leave-room'     — 离开房间：{ type: 'leave-room', projectId: string }
'project-update' — 项目更新：{ type: 'project-update', project: Project }
'project-delete' — 项目删除：{ type: 'project-delete', projectId: string }
'presence'       — 在线心跳：{ type: 'presence', userId, nickname, avatar, projectId }
'presence-leave' — 离线通知：{ type: 'presence-leave', userId, projectId }
'pat'            — 拍一拍：{ type: 'pat', projectId, fromUser: User, toUserId: string }

// Server → Client
'welcome'        — 初始数据：{ type: 'welcome', projects: Project[] }
'sync-project'   — 房间同步：{ type: 'sync-project', project: Project }
'project-update' — 广播更新：{ type: 'project-update', project: Project }
'project-delete' — 广播删除：{ type: 'project-delete', projectId: string }
'presence'       — 广播在线：{ type: 'presence', userId, nickname, avatar, projectId }
'presence-leave' — 广播离线：{ type: 'presence-leave', userId, projectId }
'pat'            — 广播拍一拍：{ type: 'pat', projectId, fromUser: User, toUserId: string }
'error'          — 错误：{ type: 'error', message: string }
```

#### 项目房间机制

- 每个 `projectId` 对应一个 WebSocket room
- 客户端 `setActiveProject(id)` → 发送 `join-room`，`setActiveProject(null)` → 发送 `leave-room`
- 服务器收到 `join-room` 后：将连接加入 room Set + 返回 `sync-project`（当前项目状态）
- 服务器收到 `project-update` / `project-delete` / `presence` / `pat` 时：广播到对应 room 的所有连接（**排除发送者**）
- 连接断开时：从所有已加入的 room 中移除，并向受影响 room 广播 `presence-leave`

#### 重连策略

```
初始延迟: 1000ms
退避公式: delay = min(1000 * 2^attempts, 10000)
最大重试: 10 次
重试间隔: 1s → 2s → 4s → 8s → 10s → 10s → ... → 10s
重连成功: 重置 attempts=0，flush 消息队列，重新 hello + join-room
超过最大重试: 降级到 BroadcastChannel 模式（同浏览器多标签页仍可用）
```

#### 降级处理

| 场景 | 降级行为 |
|------|----------|
| WebSocket 连接失败 | 回退到 BroadcastChannel（同现有逻辑），UI 显示"离线模式" |
| 服务器重启后数据丢失 | 从 data.json 恢复；若 data.json 也不存在，项目数据仅存于客户端 localStorage |
| 消息发送时未连接 | 消息进入队列，重连后自动 flush |
| 客户端 localStorage 被清除 | 连接服务器后通过 `welcome` / `sync-project` 恢复 |

#### 跨文件约定

- 所有 WebSocket 消息为 JSON 字符串，结构遵循 `SyncMessage` 联合类型
- `project-update` 始终携带**完整 Project 对象**（含 todos、members），接收方直接替换本地副本
- 服务器是消息中继 + 状态快照，不是唯一数据源；客户端 localStorage 始终保持一份完整副本
- `User.id` 在客户端生成（`Date.now().toString(36) + random`），服务器不分配 ID
- 时间戳统一使用 `Date.now()` 毫秒数（与现有代码一致）
- 服务器端口默认 3000，可通过 `PORT` 环境变量覆盖
- 静态文件目录固定为 `../dist/`（相对于 `server/`）

### 9. Task Dependency Graph

```mermaid
graph TD
    T01[T01: WebSocket 服务器端实现]
    T02[T02: 前端同步协议与传输层改造]
    T03[T03: 开发与部署配置]

    T01 --> T02
    T01 --> T03
    T02 --> T03

    style T01 fill:#f9f,stroke:#333,stroke-width:2px
    style T02 fill:#bbf,stroke:#333,stroke-width:2px
    style T03 fill:#bfb,stroke:#333,stroke-width:2px
```

**关键路径**: T01 → T02 → T03

**并行可能性**: T01 和 T02 可并行编码（协议已定义），但联调需要 T01 先完成。T03 依赖 T01 和 T02 的产出。
