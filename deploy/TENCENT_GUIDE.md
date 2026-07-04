# 腾讯云轻量服务器部署指南

## 概述

将 Duo Todo 双人待办协同工具部署到腾讯云轻量应用服务器，获得公网访问地址，分享给朋友跨设备使用。

**预计耗时**：30-40 分钟（含购买服务器时间）
**月费**：约 24 元（2 核 2G 入门套餐）

---

## 第一步：购买腾讯云轻量应用服务器

1. 打开 **https://cloud.tencent.com/product/lighthouse**
2. 点击「立即购买」
3. 配置选择：
   - **地域**：选离你最近的（如广州、上海、北京）
   - **镜像**：Ubuntu 22.04 LTS（系统镜像）
   - **套餐**：2 核 2G（入门级，够用）
   - **时长**：按需（建议先买 1 个月试水）
4. 付款完成后，进入 **[轻量服务器控制台](https://console.cloud.tencent.com/lighthouse)**

## 第二步：配置防火墙（开放端口）

1. 在控制台点击你的服务器实例
2. 左侧菜单 → 「防火墙」
3. 点击「添加规则」
   - 应用类型：自定义
   - 协议：TCP
   - 端口：`3000`
   - 策略：允许
4. 保存

> 这一步必须做，否则外部无法访问 3000 端口

## 第三步：连接服务器

### 方式 A：使用控制台 WebShell（最简单）

1. 在服务器实例页面，点击右上角「登录」
2. 选择「标准登录方式」→ 输入密码（购买时设置的）
3. 进入终端

### 方式 B：使用本地 SSH

```bash
ssh root@你的服务器IP
```

输入购买时设置的密码

## 第四步：一键部署

在服务器终端中执行：

```bash
# 下载并运行部署脚本
curl -sL https://raw.githubusercontent.com/sullivan-max/duo-todo/main/deploy/setup.sh | bash
```

> 如果 GitHub 下载慢，可以先在本地下载脚本，然后手动粘贴到服务器执行

脚本会自动完成：
1. ✅ 安装 Node.js 22
2. ✅ 安装 pm2 进程管理
3. ✅ 克隆代码仓库
4. ✅ 构建前端
5. ✅ 安装服务器依赖
6. ✅ 启动服务

## 第五步：验证部署

部署脚本完成后会显示访问地址，格式为：

```
http://你的服务器IP:3000
```

- 在电脑浏览器打开 → 应看到 Duo Todo 页面
- 在手机浏览器打开 → 同样可以访问
- 把地址发给朋友 → 朋友也能打开

## 第六步：测试双人协同

1. **你**：浏览器打开 `http://服务器IP:3000` → 设置昵称 → 创建项目
2. **复制邀请链接**：项目详情页 → 点「复制邀请链接」
3. **朋友**：手机打开邀请链接 → 设置不同昵称 → 自动加入项目
4. 两人创建待办、勾选完成、发 emoji、拍一拍 → 实时同步

---

## 进阶配置（可选）

### 配置域名 + HTTPS（推荐长期使用）

裸 IP 地址不好记，且部分手机浏览器对 HTTP WebSocket 有限制。配置域名 + HTTPS 后更稳定。

1. **购买域名**：在腾讯云购买域名（约 20-50 元/年）
2. **备案**：国内服务器需要 ICP 备案（约 7-15 天）
   - 腾讯云控制台 → 网站备案 → 按指引提交
3. **解析域名**：域名解析 → 添加 A 记录 → 指向服务器 IP
4. **申请 SSL 证书**：腾讯云 → SSL 证书 → 免费证书 → 申请
5. **配置 Nginx 反向代理**：

```bash
# 安装 nginx
apt update && apt install -y nginx

# 配置反向代理
cat > /etc/nginx/sites-available/duo-todo << 'EOF'
server {
    listen 80;
    server_name 你的域名.com;
    # HTTP 重定向到 HTTPS
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name 你的域名.com;

    ssl_certificate     /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }

    location /ws {
        proxy_pass http://127.0.0.1:3000/ws;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
    }
}
EOF

ln -s /etc/nginx/sites-available/duo-todo /etc/nginx/sites-enabled/
nginx -t && systemctl reload nginx
```

6. 配置完成后用 `https://你的域名.com` 访问

### 更新代码

当 GitHub 仓库有更新时，在服务器上执行：

```bash
cd /opt/duo-todo
git pull
npm install
npm run build
cd server && npm install --omit=dev && cd ..
pm2 restart duo-todo
```

### 查看运行日志

```bash
pm2 logs duo-todo          # 实时日志
pm2 logs duo-todo --lines 100  # 最近 100 行
```

---

## 常见问题

### Q: 手机打不开页面？
检查腾讯云防火墙是否开放了 3000 端口（第二步）

### Q: 页面打开了但邀请朋友加入不了？
WebSocket 连接可能被防火墙拦截。确认 3000 端口的 TCP 入站规则已添加。

### Q: 服务器重启后服务没了？
部署脚本已配置 pm2 开机自启。如果没生效，手动执行：
```bash
pm2 startup
pm2 save
```

### Q: 朋友在国内访问慢？
选择离你和朋友最近的地域。如果朋友在北方，选北京；南方选广州。

### Q: 不想用了怎么清理？
```bash
pm2 delete duo-todo        # 停止服务
rm -rf /opt/duo-todo       # 删除代码
```
服务器可以在腾讯云控制台退订。
