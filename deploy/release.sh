#!/usr/bin/env bash
# 一键发布旅忆导演到 semgravio-eu-1：
#   同步服务器输入 → 远端前置检查 → 打包（记录 HEAD revision）→ 上传 → 服务器解包（不覆盖现网 env 与证书）
#   → 镜像构建启动 → 共享 nginx 配置/证书经门禁安装 → 就绪等待 → HTTPS 冒烟。
# 仓库根执行：deploy/release.sh（PowerShell 里：bash deploy/release.sh）
# 应用是 infra 的普通接入方（与 aiplatform / SiounexPP 相同）：发布前检查共享基础设施
# （semgravio-nginx 健康、webnet 在），自己的 conf 经门禁（infra 的 install-nginx-conf.sh，负责把站点配置
# 装进共享 nginx：撞车即拒、nginx -t 通过才 reload、失败自动回滚）安装；不碰共享库与其它服务的容器。
# 应用数据存本地 JSON＋命名卷（不用共享 PostgreSQL），部署包不含持久数据，重建容器不丢数据。
# 任一阶段失败即非零退出；本脚本会改动服务器状态，只在显式执行时生效。
#
# 可覆盖变量（默认＝法兰克福现网，沿用 aiplatform / admin-web / SiounexPP 的连接参数）：
#   SERVER_HOST=3.70.172.160   SERVER_USER=ubuntu   SSH_KEY=$HOME/ssh/semgravio-eu-1.pem
#   REMOTE_DIR=travel-director（相对服务器 $HOME；绝对路径以 / 开头也可）
#   INFRA_DIR=semgravio-infra（相对服务器 $HOME；共享 infra 单元目录，门禁脚本所在）
# 常用开关：SKIP_BUILD=1 复用 dist/ 里最新的包只发布（续证书/应急重发同款包）；ALLOW_DIRTY=1 带脏打包。
# 服务器侧日常运维（看状态/日志/重启/冒烟/备份）用 deploy/server.sh。
#
# 服务器一次性输入（都不入 Git、不进部署包）——本机有就自动上传，本机没有就沿用服务器上现有的：
#   .env.production   服务器环境值（模板 deploy/env.app.example；全部变量可选）
#   deploy/certs/     证书与私钥，沿用证书商原文件名；用其中哪两个文件以 deploy/nginx/travel-director.conf 为准
# 续证书＝用同名新文件覆盖本机 deploy/certs/ 下的旧文件，重跑本脚本（镜像层有缓存；也可 SKIP_BUILD=1）。
set -euo pipefail
cd "$(dirname "$0")/.."

SERVER_HOST="${SERVER_HOST:-3.70.172.160}"
SERVER_USER="${SERVER_USER:-ubuntu}"
SSH_KEY="${SSH_KEY:-$HOME/ssh/semgravio-eu-1.pem}"
REMOTE_DIR="${REMOTE_DIR:-travel-director}"
INFRA_DIR="${INFRA_DIR:-semgravio-infra}"
REMOTE="${SERVER_USER}@${SERVER_HOST}"
SERVICE=travel-director
CONF=deploy/nginx/travel-director.conf

echo "== 0/7 本地前置：密钥与站点配置 =="
[ -f "$SSH_KEY" ] || { echo "错误：找不到密钥 $SSH_KEY（可用 SSH_KEY=... 覆盖）"; exit 1; }
# 域名与证书文件名都以站点配置为准：换域名、换证书文件名只改那一个文件
DOMAIN=$(grep -m1 -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | awk '{print $2}' | tr -d ';')
CERT_NAMES=$(grep -oE "/etc/nginx/certs/${SERVICE}/[^;[:space:]]+" "$CONF" | sed 's#.*/##' | sort -u | tr '\n' ' ')
[ -n "$DOMAIN" ] && [ -n "$CERT_NAMES" ] || { echo "错误：从 $CONF 读不出 server_name 或证书路径"; exit 1; }
CERT_FILE=$(printf '%s\n' $CERT_NAMES | grep -E '\.(pem|crt)$' | head -1 || true)
if [ -n "$CERT_FILE" ] && [ -f "deploy/certs/$CERT_FILE" ] && command -v openssl >/dev/null 2>&1; then
  if openssl x509 -in "deploy/certs/$CERT_FILE" -noout -checkhost "$DOMAIN" 2>/dev/null | grep -q 'does match'; then
    echo "   ✓ 本机证书 $CERT_FILE 覆盖域名 $DOMAIN"
  else
    echo "错误：本机 deploy/certs/$CERT_FILE 与站点配置域名 $DOMAIN 不匹配——放对应的证书或改 $CONF" >&2
    exit 1
  fi
fi

echo "== 1/7 SSH 连通 =="
ssh -i "$SSH_KEY" -o BatchMode=yes -o ConnectTimeout=15 "$REMOTE" true

echo "== 2/7 同步服务器一次性输入（本机有才上传；没有则沿用服务器上现有的） =="
ssh -i "$SSH_KEY" -o BatchMode=yes "$REMOTE" "REMOTE_DIR=$REMOTE_DIR bash -s" <<'REMOTE'
set -euo pipefail
if [ "${REMOTE_DIR:0:1}" = "/" ]; then APP_PATH="$REMOTE_DIR"; else APP_PATH="$HOME/$REMOTE_DIR"; fi
mkdir -p "$APP_PATH/deploy/certs"
REMOTE
if [ -f .env.production ]; then
  if grep -qE '^[^#]*CHANGE_ME' .env.production; then
    echo "错误：本机 .env.production 还含占位值 CHANGE_ME——填好或留空，免得把服务器上可用的环境值覆盖成模板" >&2
    exit 1
  fi
  scp -q -i "$SSH_KEY" .env.production "$REMOTE:$REMOTE_DIR/.env.production"
  echo "   ✓ 已上传 .env.production"
else
  echo "   本机没有 .env.production，沿用服务器上现有的"
fi
if ls deploy/certs/* >/dev/null 2>&1; then
  scp -q -i "$SSH_KEY" deploy/certs/* "$REMOTE:$REMOTE_DIR/deploy/certs/"
  echo "   ✓ 已上传 deploy/certs/：$(ls deploy/certs | tr '\n' ' ')"
else
  echo "   本机 deploy/certs/ 为空，沿用服务器上现有的"
fi
ssh -i "$SSH_KEY" -o BatchMode=yes "$REMOTE" "REMOTE_DIR=$REMOTE_DIR bash -s" <<'REMOTE'
set -euo pipefail
if [ "${REMOTE_DIR:0:1}" = "/" ]; then APP_PATH="$REMOTE_DIR"; else APP_PATH="$HOME/$REMOTE_DIR"; fi
if [ ! -f "$APP_PATH/.env.production" ]; then
  printf '# 所有变量可选，模板见 deploy/env.app.example\n' > "$APP_PATH/.env.production"
  echo "   服务器上没有 .env.production，已创建空文件（之后可补填再重跑）"
fi
chmod 600 "$APP_PATH/.env.production"
if ls "$APP_PATH"/deploy/certs/* >/dev/null 2>&1; then
  chmod 644 "$APP_PATH"/deploy/certs/*
  find "$APP_PATH/deploy/certs" -name '*.key' -exec chmod 600 {} +
fi
REMOTE

echo "== 3/7 远端前置检查（上传与构建之前；缺项即中止，不改任何服务器状态） =="
ssh -i "$SSH_KEY" -o BatchMode=yes "$REMOTE" \
  "REMOTE_DIR=$REMOTE_DIR INFRA_DIR=$INFRA_DIR DOMAIN=$DOMAIN CERT_NAMES='$CERT_NAMES' bash -s" <<'REMOTE'
set -euo pipefail
if [ "${REMOTE_DIR:0:1}" = "/" ]; then APP_PATH="$REMOTE_DIR"; else APP_PATH="$HOME/$REMOTE_DIR"; fi
if [ "${INFRA_DIR:0:1}" = "/" ]; then INFRA_PATH="$INFRA_DIR"; else INFRA_PATH="$HOME/$INFRA_DIR"; fi

bad=0
# 共享 nginx 健康（唯一对外入口）
st=$(docker inspect -f '{{.State.Health.Status}}' semgravio-nginx 2>/dev/null || echo missing)
if [ "$st" != "healthy" ]; then
  echo "   ✗ 共享 nginx semgravio-nginx：$st"
  bad=1
else
  echo "   ✓ semgravio-nginx healthy"
fi
# webnet（应用容器与共享 nginx 的共联网络）
if ! docker network inspect webnet >/dev/null 2>&1; then
  echo "   ✗ 网络 webnet 缺失"
  bad=1
else
  echo "   ✓ webnet 存在"
fi

# 服务器环境值：所有变量可选；不得残留占位值
ENV_FILE="$APP_PATH/.env.production"
if [ ! -f "$ENV_FILE" ]; then
  echo "   ✗ 缺 $ENV_FILE（模板 deploy/env.app.example；本机仓库根放一份 .env.production 会自动上传）"
  bad=1
else
  if grep -qE '^[^#]*CHANGE_ME' "$ENV_FILE"; then
    echo "   ✗ $ENV_FILE 仍含占位值 CHANGE_ME——填好或留空"
    bad=1
  else
    echo "   ✓ 环境文件在场且无占位值（全部变量可选）"
  fi
  for v in STORY_LLM_BASE_URL ASR_BASE_URL; do
    val=$(grep -E "^$v=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' || true)
    if [ -n "$val" ]; then echo "   ✓ $v 已配置"; else echo "   ○ $v 未配置（对应可选能力不启用）"; fi
  done
fi

# 证书与私钥（文件名以站点配置为准）
for f in $CERT_NAMES; do
  if [ -f "$APP_PATH/deploy/certs/$f" ]; then
    echo "   ✓ certs/$f"
  else
    echo "   ✗ 缺证书文件 $APP_PATH/deploy/certs/$f（本机 deploy/certs/ 放好后会自动上传）"
    bad=1
  fi
done

# 门禁脚本在场
if [ -x "$INFRA_PATH/install-nginx-conf.sh" ]; then
  echo "   ✓ 门禁 $INFRA_PATH/install-nginx-conf.sh"
else
  echo "   ✗ 缺门禁脚本 $INFRA_PATH/install-nginx-conf.sh（infra 未起栈或路径不对）"
  bad=1
fi
[ "$bad" = 0 ] || { echo "远端前置检查未过：按上面 ✗ 补齐后重跑"; exit 1; }
REMOTE

echo "== 4/7 打包（已提交源码，记录 HEAD revision） =="
if [ "${SKIP_BUILD:-0}" = "1" ]; then
  BUNDLE=$(ls -t dist/travel-director-deploy-*.tar.gz 2>/dev/null | head -1 || true)
  [ -n "$BUNDLE" ] || { echo "错误：dist/ 没有现成包；去掉 SKIP_BUILD 全新打包，或先跑 deploy/build-bundle.sh"; exit 1; }
  echo "复用现有包：$BUNDLE"
else
  BUNDLE_LOG="${TMPDIR:-/tmp}/travel-director-bundle-$$.log"
  BUNDLE=$(deploy/build-bundle.sh 2>&1 | tee "$BUNDLE_LOG" | tail -n 1)
  cat "$BUNDLE_LOG" >&2
  rm -f "$BUNDLE_LOG"
  [ -n "$BUNDLE" ] || exit 1
fi
BASENAME=$(basename "$BUNDLE")

echo "== 5/7 上传（$(du -h "$BUNDLE" | cut -f1) → $REMOTE） =="
scp -q -i "$SSH_KEY" "$BUNDLE" "$REMOTE:"

echo "== 6/7 服务器：解包 → 构建启动 → 门禁安装 → 就绪等待 → 冒烟 =="
ssh -i "$SSH_KEY" -o BatchMode=yes "$REMOTE" \
  "BUNDLE_FN=$BASENAME REMOTE_DIR=$REMOTE_DIR INFRA_DIR=$INFRA_DIR DOMAIN=$DOMAIN SERVICE=$SERVICE bash -s" <<'REMOTE'
set -euo pipefail
if [ "${REMOTE_DIR:0:1}" = "/" ]; then cd "$REMOTE_DIR"; else cd "$HOME/$REMOTE_DIR"; fi
if [ "${INFRA_DIR:0:1}" = "/" ]; then INFRA_PATH="$INFRA_DIR"; else INFRA_PATH="$HOME/$INFRA_DIR"; fi

echo "-- 解包 $BUNDLE_FN（git archive 产物＋REVISION，不含 .env.production/certs——现网 env 与证书不被覆盖）"
tar -xzf "$HOME/$BUNDLE_FN" --strip-components=1
rm "$HOME/$BUNDLE_FN"
echo "   REVISION: $(cat REVISION)"
# 双保险：解包后现网输入必须仍在（前置检查已验过它们在）
for f in .env.production deploy/certs; do
  [ -e "$f" ] || { echo "   ✗ 解包后 $f 丢失——立即人工排查"; exit 1; }
done

echo "-- 构建并启动（compose 显式 name/image/container_name，重复执行不误伤其他服务容器；持久卷保留数据）"
docker compose -f deploy/app.compose.yml up -d --build

echo "-- 共享 nginx 配置与证书经门禁安装（撞车即拒/语法门禁/失败回滚；conf.d 挂载热更）"
"$INFRA_PATH/install-nginx-conf.sh" "$SERVICE" "$PWD/deploy/nginx/travel-director.conf" "$PWD/deploy/certs"

# 就绪用整组冒烟断言判定并重试：门禁 reload 共享 nginx 的瞬间新旧配置并存，容器重建后上游地址也要几秒才稳定，单次探测结果不可信。
echo "-- 等应用就绪并冒烟（最长 180s；与 deploy/server.sh smoke 同一脚本 deploy/smoke-remote.sh，实际状态码如实输出）"
wait_start=$SECONDS
until out=$(DOMAIN="$DOMAIN" bash deploy/smoke-remote.sh 2>&1); do
  if [ $((SECONDS - wait_start)) -ge 180 ]; then
    printf '%s\n' "$out"
    echo "应用 180s 内未通过冒烟；查日志：deploy/server.sh logs"
    exit 1
  fi
  echo "   尚未就绪（已等 $((SECONDS - wait_start))s），3 秒后重试冒烟"
  sleep 3
done
printf '%s\n' "$out"
docker ps --format 'table {{.Names}}\t{{.Status}}' | grep -E 'travel-director|semgravio-nginx' || true
REMOTE

echo "== 完成：$BASENAME 已上线，https://$DOMAIN =="
