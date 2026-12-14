#!/usr/bin/env bash
# 服务器运维小工具（semgravio-eu-1；连接参数与 deploy/release.sh 同套默认，可同法覆盖；
# 本脚本只在本地拼命令，docker 一律在服务器侧执行）：
#   deploy/server.sh status     容器概览（travel-director ＋ semgravio-nginx/pg）＋本机 deploy/certs/ 里证书的剩余有效期
#   deploy/server.sh logs       跟应用容器日志（travel-director）
#   deploy/server.sh restart    重启应用容器（不重建镜像、不动共享 nginx 配置，秒级；
#                               改环境值、换证书、换版本都走 deploy/release.sh，不走这里）
#   deploy/server.sh smoke      HTTPS 冒烟（与发布同一脚本 deploy/smoke-remote.sh）
#   deploy/server.sh backup     打包四个持久卷到服务器 ~/backup-travel-director-<时间>.tar.gz
#   deploy/server.sh sh         登服务器交互 shell
# 未知子命令打印本用法并以 64 退出；help/无参打印用法并以 0 退出。
set -euo pipefail
cd "$(dirname "$0")/.."

SERVER_HOST="${SERVER_HOST:-3.70.172.160}"
SERVER_USER="${SERVER_USER:-ubuntu}"
SSH_KEY="${SSH_KEY:-$HOME/ssh/semgravio-eu-1.pem}"
REMOTE="${SERVER_USER}@${SERVER_HOST}"
SSH=(ssh -i "$SSH_KEY" -o BatchMode=yes "$REMOTE")
SERVICE=travel-director
CONF=deploy/nginx/travel-director.conf

if [ "${1:-}" = logs ] && [ $# -gt 1 ]; then
  echo "用法：deploy/server.sh logs（退出码 64）" >&2
  exit 64
fi

# 本机 deploy/certs/ 是证书正本（发布时上传），有效期直接从它读；文件名以站点配置为准
cert_expiry() {
  local f end days
  f=$(grep -E '^[[:space:]]*ssl_certificate[[:space:]]' "$CONF" | grep -oE "certs/${SERVICE}/[^;[:space:]]+" | sed "s#^certs/${SERVICE}/#deploy/certs/#")
  if [ -z "$f" ] || [ ! -f "$f" ]; then
    echo "本机 deploy/certs/ 下没有站点配置引用的证书文件，无法查看有效期"
    return
  fi
  end=$(openssl x509 -in "$f" -noout -enddate | cut -d= -f2)
  # GNU date（Linux / Git Bash）与 BSD date（macOS）解析写法不同，先试前者
  days=$(( ( $(date -d "$end" +%s 2>/dev/null || date -j -f '%b %e %H:%M:%S %Y %Z' "$end" +%s) - $(date +%s) ) / 86400 ))
  echo "证书 $f 到期：$end（剩约 $days 天；续期后同名覆盖并重跑 deploy/release.sh）"
}

case "${1:-help}" in
  status)
    "${SSH[@]}" "docker ps --format 'table {{.Names}}\t{{.Status}}\t{{.Image}}' | grep -E 'travel-director|semgravio-(nginx|pg)' || true"
    cert_expiry
    ;;
  logs)
    exec "${SSH[@]}" "docker logs -f --tail 200 $SERVICE"
    ;;
  restart)
    "${SSH[@]}" "docker restart $SERVICE >/dev/null && echo 已重启 $SERVICE（不重建镜像；改环境值/换证书/换版本走 deploy/release.sh，nginx 配置热更无须重启）"
    ;;
  smoke)
    DOMAIN=$(grep -m1 -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | awk '{print $2}' | tr -d ';')
    [ -n "$DOMAIN" ] || { echo "错误：从 $CONF 读不出域名" >&2; exit 1; }
    "${SSH[@]}" "DOMAIN=$DOMAIN bash -s" < deploy/smoke-remote.sh
    ;;
  backup)
    "${SSH[@]}" 'bash -s' <<'REMOTE'
set -euo pipefail
f="$HOME/backup-travel-director-$(date +%F-%H%M).tar.gz"
docker run --rm \
  -v travel-director-data:/data:ro \
  -v travel-director-music-uploads:/music:ro \
  -v travel-director-fonts:/fonts:ro \
  -v travel-director-covers:/covers:ro \
  alpine:3.20 tar -czf - -C / data music fonts covers > "$f"
echo "备份已写入 $f（$(du -h "$f" | cut -f1)）"
REMOTE
    ;;
  sh)
    exec "${SSH[@]}"
    ;;
  help)
    grep '^# ' "$0" | tail -n +2
    ;;
  *)
    grep '^# ' "$0" | tail -n +2 >&2
    echo "未知子命令：${1:-}（退出码 64）" >&2
    exit 64
    ;;
esac
