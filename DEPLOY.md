# 双人待办协同工具 — 部署指南

## 部署方案对比

| 方案 | 难度 | 效果 | 推荐场景 |
|------|------|------|----------|
| **方案 A：Railway 一体化部署** | 简单 | 前端+WebSocket 同一 URL，全部功能可用 | ✅ 推荐 |
| **方案 B：分离部署** | 中等 | 前端在 CloudStudio，WebSocket 在 Railway | 已有前端托管 |
| **方案 C：本地运行** | 最简 | 仅局域网可用 | 开发测试 |

---

## 方案 A：Railway 一体化部署（推荐）

Railway 提供免费额度，支持 Docker 部署，5 分钟搞定。

### 步骤

1. **推送代码到 GitHub**
   ```bash
   cd duo-todo
   git init
   git add .
   git commit -m "duo-todo ready for deployment"
   ```
   然后在 GitHub 创建仓库并推送。

2. **在 Railway 部署**
   - 打开 [railway.app](https://railway.app)，用 GitHub 登录
   -点击 **New Project** → **Deploy from GitHub repo**
   - 选择你的 duo-todo 仓库
   - Railway 会自动检测 `Dockerfile` 和 `railway.json`，自动构建
   - 等待构建完成（约 2-3 分钟）

3. **配置公网域名**
   - 在 Railway 项目设置中，进入 **Networking**
   - 点击 **Generate Domain**
   - 获得公网 URL，如 `https://duo-todo-production.up.railway.app`

4. **分享给朋友**
   - 直接分享这个 URL
   - 朋友打开后设置昵称，创建项目或通过邀请链接加入
   - 手机、电脑、任何设备都能实时协同

### 费用
- Railway 免费额度：每月 $5 信用额度，足够个人使用
- 也可选择 Render.com 作为替代（操作类似）

---

## 方案 B：分离部署

前端已托管在 CloudStudio，只需单独部署 WebSocket 服务器。

### 1. 部署 WebSocket 服务器到 Railway
- 只推送 `server/` 目录和 `Dockerfile.server`（见下方）
- 或者直接用方案 A，更简单

### 2. 配置前端连接
分享链接时加上 `?server=` 参数：
```
https://你的cloudstudio地址?server=wss://你的railway地址/ws
```
参数会被自动存入 localStorage，后续访问无需再带参数。

---

## 方案 C：本地运行（开发测试）

```bash
# 构建前端
npm run build

# 启动服务器（同时提供前端 + WebSocket）
node server/index.js

# 访问 http://localhost:3000
# 同一 WiFi 下其他设备访问 http://你的局域网IP:3000
```

---

## Docker 本地测试

```bash
# 构建镜像
docker build -t duo-todo .

# 运行容器
docker run -p 3000:3000 duo-todo

# 访问 http://localhost:3000
```

---

## 技术架构

```
┌─────────────┐     WebSocket      ┌──────────────┐
│  用户 A 手机  │ ←─────────────────→ │              │
│  (浏览器)    │                     │  Node.js     │
└─────────────┘                     │  服务器       │
                                    │  (端口 3000)  │
┌─────────────┐     WebSocket      │              │
│  用户 B 电脑  │ ←─────────────────→ │  - HTTP 静态  │
│  (浏览器)    │                     │  - WebSocket  │
└─────────────┘                     │  - 数据持久化  │
                                    └──────────────┘
```

- **前端**：Vite + React + TypeScript + Tailwind CSS
- **后端**：Node.js + ws 库（单进程）
- **同步**：WebSocket 实时双向通信
- **持久化**：服务器端 data.json + 客户端 localStorage
- **降级**：WebSocket 不可用时回退 BroadcastChannel（仅同浏览器）
