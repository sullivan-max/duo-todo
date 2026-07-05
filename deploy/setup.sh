#!/bin/bash
# ============================================================
# Duo Todo 一键部署脚本 (腾讯云轻量服务器 - 国内优化版)
# 用法: bash setup.sh
# ============================================================

set -e

echo "=========================================="
echo "  Duo Todo 一键部署脚本"
echo "=========================================="
echo ""

# 1. 检查是否为 root
if [ "$EUID" -ne 0 ]; then
  echo "❌ 请使用 root 用户运行: sudo bash setup.sh"
  exit 1
fi

# 2. 安装 Node.js (如果未安装)
if ! command -v node &> /dev/null; then
  echo "📦 安装 Node.js 22..."
  apt-get update -qq
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
  echo "✅ Node.js 安装完成: $(node -v)"
else
  echo "✅ Node.js 已安装: $(node -v)"
fi

# 3. 配置 npm 国内镜像
echo "📦 配置 npm 国内镜像..."
npm config set registry https://registry.npmmirror.com
echo "✅ npm 镜像已配置"

# 4. 安装 pm2 (进程管理)
if ! command -v pm2 &> /dev/null; then
  echo "📦 安装 pm2..."
  npm install -g pm2
  echo "✅ pm2 安装完成"
else
  echo "✅ pm2 已安装"
fi

# 5. 安装 git (如果未安装)
if ! command -v git &> /dev/null; then
  echo "📦 安装 git..."
  apt-get update && apt-get install -y git
  echo "✅ git 安装完成"
else
  echo "✅ git 已安装"
fi

# 6. 克隆/更新代码（优先用 GitHub 直连，失败则用代理）
APP_DIR="/opt/duo-todo"
if [ -d "$APP_DIR" ]; then
  echo "📥 更新代码..."
  cd "$APP_DIR"
  git pull origin main 2>/dev/null || git pull origin master 2>/dev/null || echo "⚠️ git pull 失败，使用现有代码"
else
  echo "📥 克隆代码（尝试直连 GitHub）..."
  if git clone https://github.com/sullivan-max/duo-todo.git "$APP_DIR" 2>/dev/null; then
    echo "✅ GitHub 直连成功"
  else
    echo "⚠️ GitHub 直连失败，尝试代理..."
    git clone https://ghproxy.com/https://github.com/sullivan-max/duo-todo.git "$APP_DIR" || \
    git clone https://mirror.ghproxy.com/https://github.com/sullivan-max/duo-todo.git "$APP_DIR" || \
    { echo "❌ 代码克隆失败，请检查网络或手动下载代码"; exit 1; }
    echo "✅ 通过代理克隆成功"
  fi
  cd "$APP_DIR"
fi

# 7. 安装前端依赖并构建
echo "🔨 安装前端依赖并构建..."
npm install
npm run build
echo "✅ 前端构建完成"

# 8. 安装服务器依赖
echo "🔨 安装服务器依赖..."
cd server
npm install --omit=dev
cd ..
echo "✅ 服务器依赖安装完成"

# 9. 用 pm2 启动/重启服务
echo "🚀 启动服务..."
pm2 delete duo-todo 2>/dev/null || true
pm2 start server/index.js --name duo-todo
pm2 save
pm2 startup 2>/dev/null || true
echo "✅ 服务已启动"

# 10. 获取服务器公网 IP
PUBLIC_IP=$(curl -s http://metadata.tencentyun.com/latest/meta-data/public-ipv4 2>/dev/null || curl -s ifconfig.me 2>/dev/null || echo "服务器IP")

echo ""
echo "=========================================="
echo "  🎉 部署完成！"
echo "=========================================="
echo ""
echo "  访问地址: http://${PUBLIC_IP}:3000"
echo "  WebSocket: ws://${PUBLIC_IP}:3000/ws"
echo ""
echo "  分享给朋友: http://${PUBLIC_IP}:3000"
echo ""
echo "  管理命令:"
echo "    查看状态: pm2 status"
echo "    查看日志: pm2 logs duo-todo"
echo "    重启服务: pm2 restart duo-todo"
echo "    停止服务: pm2 stop duo-todo"
echo ""
echo "⚠️  请确保腾讯云控制台的防火墙已开放 3000 端口"
echo "   (轻量服务器 → 防火墙 → 添加规则 → TCP:3000)"
echo "=========================================="
