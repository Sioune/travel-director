#!/usr/bin/env bash
# 外部冒烟断言（单一事实源）。消费方两处——运维入口 deploy/server.sh smoke（ssh 'bash -s' < 本脚本）与
# 一键发布 deploy/release.sh 的最后一步（部署单元内 DOMAIN=... bash deploy/smoke-remote.sh）——同一组断言，
# 改断言只改这里。
# 判定面＝共享 nginx 的公网入口行为：Host/SNI 都用真实域名、--resolve 指到 127.0.0.1（真实 TLS 握手）。
# 实际状态码如实输出；任一断言不过即非零退出。
# 域名由调用方经 DOMAIN 传入（取自 deploy/nginx/travel-director.conf，脚本内不重复写域名）。
set -uo pipefail

[ -n "${DOMAIN:-}" ] || { echo "用法：DOMAIN=<域名> bash deploy/smoke-remote.sh（退出码 64）" >&2; exit 64; }
fail=0

# 1. HTTP → HTTPS：由共享 nginx 直接 301，请求不到应用
http_code=$(curl --noproxy '*' -s -m 20 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:80:127.0.0.1" "http://$DOMAIN/?check=1")
http_loc=$(curl --noproxy '*' -s -m 20 -o /dev/null -w '%{redirect_url}' --resolve "$DOMAIN:80:127.0.0.1" "http://$DOMAIN/?check=1")
if [ "$http_code" = "301" ] && [[ "$http_loc" == https://$DOMAIN/* ]]; then
  echo "   ✓ HTTP→HTTPS 跳转：$http_code → $http_loc"
else
  echo "   ✗ HTTP→HTTPS 跳转断言失败：实际 $http_code，Location=$http_loc（期望 301 → https://$DOMAIN/...）"
  fail=1
fi

# 2. 证书链可信：这一条不带 -k，用服务器的系统信任库校验证书链与域名（证书链不全或过期会在这里暴露）
tls_code=$(curl --noproxy '*' -s -m 20 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/")
if [ "$tls_code" = "200" ]; then
  echo "   ✓ 证书链与域名校验通过（系统信任库），HTTPS 首页：200"
else
  echo "   ✗ 证书校验或首页断言失败：实际 $tls_code（期望 200；000＝证书不被信任/握手失败，查 deploy/certs/ 是否为匹配域名的完整证书链）"
  fail=1
fi

# 3. 应用在线：健康检查接口
health_code=$(curl --noproxy '*' -sk -m 20 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/health")
if [ "$health_code" = "200" ]; then
  echo "   ✓ 应用健康检查 /api/health：200"
else
  echo "   ✗ 健康检查断言失败：实际 $health_code（期望 200；502＝应用容器没起来，查 deploy/server.sh logs）"
  fail=1
fi

# 4. 应用鉴权与数据入口：/api/auth/me 返回 bootstrap；未登录 /api/state 必须是 401
state_file=$(mktemp)
me_code=$(curl --noproxy '*' -sk -m 30 -o "$state_file" -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/auth/me")
if [ "$me_code" = "200" ] && grep -q '"bootstrap"' "$state_file"; then
  echo "   ✓ /api/auth/me 200（用户系统可用）"
else
  echo "   ✗ /api/auth/me 断言失败：实际 $me_code（期望 200 且含 bootstrap）"
  fail=1
fi
rm -f "$state_file"
state_code=$(curl --noproxy '*' -sk -m 30 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/api/state")
if [ "$state_code" = "401" ]; then
  echo "   ✓ /api/state 未登录为 401（资产隔离生效）"
else
  echo "   ✗ /api/state 未登录断言失败：实际 $state_code（期望 401）"
  fail=1
fi

# 5. 静态媒体可读：/media/ 走应用磁盘上的 public 资源
media_code=$(curl --noproxy '*' -sk -m 20 -o /dev/null -w '%{http_code}' --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/media/music/music.json")
if [ "$media_code" = "200" ]; then
  echo "   ✓ 静态媒体 /media/music/music.json：200"
else
  echo "   ✗ 静态媒体断言失败：实际 $media_code（期望 200；404＝镜像缺 public/，查构建日志）"
  fail=1
fi

[ "$fail" = 0 ] || exit 1
