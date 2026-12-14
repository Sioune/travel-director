#!/usr/bin/env bash
# 本地运行（非服务器部署物）：在本机用 Docker 起与线上同构的环境——应用生产镜像、共享 nginx 同款镜像与
# 同一份站点配置（证书用自签）。Windows 用 Git Bash 执行，需要本机 Docker。
# 仓库根执行：
#   deploy/local.sh up              起全套（构建应用生产镜像＋nginx），按线上链路访问（访问方式见 up 的输出）
#   deploy/local.sh smoke           对本地全套跑一遍冒烟断言（自签证书，不校验证书链）
#   deploy/local.sh logs [app|nginx] 跟容器日志（缺省 app）
#   deploy/local.sh status          容器概览
#   deploy/local.sh down            停止并删除容器，数据卷保留
#                                   （要连数据一起清：docker volume rm travel-director-local-data ...）
# 国内首次构建可走镜像源：APT_MIRROR=http://mirrors.tuna.tsinghua.edu.cn HF_ENDPOINT=https://hf-mirror.com PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple deploy/local.sh up
#
# 访问方式：域名取自 deploy/nginx/travel-director.conf（与线上一致），不用改 hosts 文件，用 curl --resolve：
#   curl --noproxy '*' -sk --resolve <域名>:8443:127.0.0.1 https://<域名>:8443/api/health
# 要用浏览器打开，需在 hosts 里加一行「127.0.0.1 <域名>」，再访问 https://<域名>:8443/
# （自签证书，浏览器会提示不受信任）。
# 宿主机 8443 / 8043 被占时改端口：LOCAL_HTTPS_PORT=9443 LOCAL_HTTP_PORT=9043 deploy/local.sh up
set -euo pipefail
cd "$(dirname "$0")/.."

COMPOSE=(docker compose -f deploy/app-local.compose.yml)
CONF=deploy/nginx/travel-director.conf
HTTPS_PORT="${LOCAL_HTTPS_PORT:-8443}"
HTTP_PORT="${LOCAL_HTTP_PORT:-8043}"

conf_domain() {
  local d
  d=$(grep -m1 -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | awk '{print $2}' | tr -d ';')
  [ -n "$d" ] || { echo "错误：从 $CONF 读不出 server_name" >&2; exit 1; }
  echo "$d"
}

# 站点配置引用的证书/私钥文件名（沿用证书商原文件名）。本地自签证书按同样的名字生成，conf 才能原样使用
conf_cert_name() {
  grep -E '^[[:space:]]*ssl_certificate[[:space:]]' "$CONF" | grep -oE 'certs/travel-director/[^;[:space:]]+' | sed 's#.*/##'
}
conf_key_name() {
  grep -E '^[[:space:]]*ssl_certificate_key[[:space:]]' "$CONF" | grep -oE 'certs/travel-director/[^;[:space:]]+' | sed 's#.*/##'
}

wait_healthy() {
  local c=$1 i
  for i in $(seq 1 60); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$c" 2>/dev/null || true)" = healthy ] && return 0
    sleep 2
  done
  echo "错误：$c 两分钟内未达 healthy。看日志：deploy/local.sh logs" >&2
  return 1
}

ensure_cert() {
  local cert key domain log
  cert=$(conf_cert_name)
  key=$(conf_key_name)
  [ -n "$cert" ] && [ -n "$key" ] || { echo "错误：从 $CONF 读不出证书文件名" >&2; exit 1; }
  mkdir -p deploy/local/certs
  if [ -f "deploy/local/certs/$key" ] && [ -f "deploy/local/certs/$cert" ]; then return; fi
  domain=$(conf_domain)
  log=$(mktemp)
  echo "-- 生成自签证书（CN=$domain，文件名同站点配置：$cert / $key；仅本地排练用）"
  # Git Bash（MSYS）会把 /CN=... 当成路径改写成 C:/Program Files/Git/CN=...，关掉参数路径转换
  if ! MSYS_NO_PATHCONV=1 MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:2048 -nodes -days 3650 \
      -keyout "deploy/local/certs/$key" -out "deploy/local/certs/$cert" \
      -subj "/CN=$domain" -addext "subjectAltName=DNS:$domain" >"$log" 2>&1; then
    cat "$log" >&2
    echo "错误：openssl 生成自签证书失败" >&2
    exit 1
  fi
  rm -f "$log"
}

local_smoke() {
  local d code fail=0
  d=$(conf_domain)
  code=$(curl --noproxy '*' -s -m 20 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTP_PORT:127.0.0.1" "http://$d:$HTTP_PORT/?check=1")
  if [ "$code" = "301" ]; then echo "   ✓ HTTP→HTTPS 跳转：301"; else echo "   ✗ HTTP→HTTPS 期望 301，实际 $code"; fail=1; fi
  code=$(curl --noproxy '*' -sk -m 20 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" "https://$d:$HTTPS_PORT/")
  if [ "$code" = "200" ]; then echo "   ✓ HTTPS 首页：200"; else echo "   ✗ HTTPS 首页期望 200，实际 $code"; fail=1; fi
  code=$(curl --noproxy '*' -sk -m 20 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" "https://$d:$HTTPS_PORT/api/health")
  if [ "$code" = "200" ]; then echo "   ✓ /api/health：200"; else echo "   ✗ /api/health 期望 200，实际 $code"; fail=1; fi
  code=$(curl --noproxy '*' -sk -m 30 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" "https://$d:$HTTPS_PORT/api/state")
  if [ "$code" = "200" ]; then echo "   ✓ /api/state：200"; else echo "   ✗ /api/state 期望 200，实际 $code"; fail=1; fi
  code=$(curl --noproxy '*' -sk -m 20 -o /dev/null -w '%{http_code}' --resolve "$d:$HTTPS_PORT:127.0.0.1" "https://$d:$HTTPS_PORT/media/music/music.json")
  if [ "$code" = "200" ]; then echo "   ✓ /media/music/music.json：200"; else echo "   ✗ 静态媒体期望 200，实际 $code"; fail=1; fi
  return "$fail"
}

case "${1:-help}" in
  up)
    ensure_cert
    "${COMPOSE[@]}" up -d --build
    # nginx 只在启动时读挂载进来的站点配置：每次都重启一次，改了 deploy/nginx/travel-director.conf 才会生效
    "${COMPOSE[@]}" restart nginx
    wait_healthy travel-director
    d=$(conf_domain)
    echo "全套就绪。经本机 nginx 验证（域名 $d，自签证书）："
    echo "  curl --noproxy '*' -s -o /dev/null -w '%{http_code} %{redirect_url}\n' --resolve $d:$HTTP_PORT:127.0.0.1 http://$d:$HTTP_PORT/"
    echo "  curl --noproxy '*' -sk -o /dev/null -w '%{http_code}\n' --resolve $d:$HTTPS_PORT:127.0.0.1 https://$d:$HTTPS_PORT/"
    echo "  curl --noproxy '*' -sk --resolve $d:$HTTPS_PORT:127.0.0.1 https://$d:$HTTPS_PORT/api/health"
    ;;
  smoke)
    local_smoke
    ;;
  logs)
    case "${2:-app}" in
      app) C=travel-director ;; nginx) C=travel-director-local-nginx ;;
      *) echo "用法：deploy/local.sh logs [app|nginx]（退出码 64）" >&2; exit 64 ;;
    esac
    exec docker logs -f --tail 200 "$C"
    ;;
  status)
    docker ps -a --format 'table {{.Names}}\t{{.Status}}' | grep -E 'NAMES|travel-director' || true
    ;;
  down)
    "${COMPOSE[@]}" down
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
