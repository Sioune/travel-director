#!/usr/bin/env bash
# 部署物静态契约检查——只读仓库文件，不构建镜像、不起容器、不连服务器。
# 每条验收标准对应一组断言；任一 FAIL 退出码为 1。改任何部署物后跑它回归（PowerShell 里：bash deploy/validate.sh）。
set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

fail=0
ok() { printf 'PASS  %s\n' "$1"; }
bad() { printf 'FAIL  %s\n' "$1"; fail=1; }
check() {
  local name="$1" file="$2" pattern="$3" invert="${4:-}"
  if [ ! -f "$file" ]; then
    bad "$name（缺文件 $file）"
    return
  fi
  if grep -Eq -- "$pattern" "$file" 2>/dev/null; then
    [ -n "$invert" ] && bad "$name" || ok "$name"
  else
    [ -n "$invert" ] && ok "$name" || bad "$name"
  fi
}
check_sh() {
  local name="$1" file="$2"
  if [ ! -f "$file" ]; then
    bad "$name（缺文件 $file）"
    return
  fi
  if bash -n "$file" 2>/dev/null; then
    ok "$name"
  else
    bad "$name（bash -n 语法错误）"
  fi
}
# Git Bash 的 grep 读文件时看不到 \r，换行符用 file 判
check_lf() {
  local name="$1" file="$2"
  if [ ! -f "$file" ]; then
    bad "$name（缺文件 $file）"
  elif file "$file" | grep -q 'CRLF'; then
    bad "$name（$file 含 CRLF）"
  else
    ok "$name"
  fi
}

APP='deploy/app.compose.yml'
DOCKERFILE='deploy/app.Dockerfile'
CONF='deploy/nginx/travel-director.conf'
ENVX='deploy/env.app.example'
BUNDLE_SH='deploy/build-bundle.sh'
REL='deploy/release.sh'
OPS='deploy/server.sh'
SMOKE='deploy/smoke-remote.sh'
LOCAL='deploy/local.sh'
DOC='deploy/部署文档.md'

echo '== A. 镜像与生产编排 =='
check 'Dockerfile deps 阶段（按锁文件装依赖）' "$DOCKERFILE" '^FROM .* AS deps$'
check 'Dockerfile builder 阶段（生产构建）' "$DOCKERFILE" '^FROM .* AS builder$'
check 'Dockerfile runtime 阶段只留运行时' "$DOCKERFILE" '^FROM .* AS runner$'
check 'Dockerfile 固化 NODE_ENV=production' "$DOCKERFILE" '^ENV NODE_ENV=production'
check 'Dockerfile 镜像内监听 0.0.0.0（应用默认只监听 127.0.0.1）' "$DOCKERFILE" 'HOST=0\.0\.0\.0'
check 'Dockerfile 以非 root 用户运行' "$DOCKERFILE" '^USER node$'
check 'Dockerfile 安装 ffmpeg' "$DOCKERFILE" 'ffmpeg'
check 'Dockerfile 安装 Python 依赖' "$DOCKERFILE" 'pip install .*requirements\.txt'
check 'Dockerfile 安装中文字体（libass 烧录字幕）' "$DOCKERFILE" 'fonts-noto-cjk'
check 'Dockerfile 下载 CLIP 模型（支持 HF_ENDPOINT 镜像）' "$DOCKERFILE" 'setup_vision\.py'
check 'Dockerfile 带上构建后的 dist' "$DOCKERFILE" '^COPY --from=builder .*/app/dist ./dist$'
check 'Dockerfile 带上 public/' "$DOCKERFILE" '^COPY .*public ./public$'
check 'Dockerfile 启动命令是 server.mjs' "$DOCKERFILE" '^CMD \["node", "server\.mjs"\]$'
check 'compose 显式项目名（防同目录多 compose 撞默认项目名）' "$APP" '^name: '
check 'compose 显式镜像名（防构建产物同名互相覆盖）' "$APP" '^[[:space:]]+image: travel-director:'
check 'compose 容器名 travel-director（即 nginx 配置里的上游名）' "$APP" '^[[:space:]]+container_name: travel-director$'
check 'compose 仅接入 external webnet' "$APP" '^[[:space:]]+external: true$'
check 'compose 不映射宿主端口（对外只经共享 nginx）' "$APP" '^[[:space:]]+ports:' invert=1
check 'compose 经 env_file 注入环境值（../.env.production，相对 compose 文件解析）' "$APP" '^[[:space:]]+- \.\./\.env\.production$'
check 'compose 配有健康检查' "$APP" '^[[:space:]]+healthcheck:'
check 'compose 数据卷挂到 /app/data（db.json、上传、成片持久化）' "$APP" 'app-data:/app/data'
check 'compose 自定义音乐上传卷' "$APP" 'music-uploads:/app/public/media/music/uploads'
check 'compose 自定义字体卷' "$APP" 'fonts:/app/public/media/fonts'
check 'compose 封面卷' "$APP" 'covers:/app/public/media/covers'
check 'compose 卷使用固定名（重建/换项目不丢数据）' "$APP" 'name: travel-director-data$'
check 'server.mjs 支持 HOST 环境变量（容器内监听 0.0.0.0）' server.mjs 'process\.env\.HOST'

echo '== B. 构建上下文与打包清单一致 =='
check '.dockerignore 是白名单（先整体忽略）' .dockerignore '^\*$'
check '.dockerignore 不放行 node_modules（本机是 Windows 二进制，不能进 Linux 镜像）' .dockerignore '^!node_modules' invert=1
check '.dockerignore 不放行 .env（密钥不进镜像）' .dockerignore '^!\.env' invert=1
check '.dockerignore 不放行运行时数据（本机 db/uploads/renders/models）' .dockerignore '^!data/\*$' invert=1
check '.dockerignore 只放行演示分析数据' .dockerignore '^!data/analysis-demo\.json$'
include_block=$(sed -n '/^INCLUDE=(/,/^)/p' "$BUNDLE_SH")
n_total=0; n_ok=0
for p in $(printf '%s\n' "$include_block" | grep -oE '^  [a-zA-Z0-9._-]+$' | tr -d ' ' | grep -vx deploy); do
  n_total=$((n_total + 1))
  if grep -qx -- "!$p" .dockerignore; then n_ok=$((n_ok + 1)); else bad ".dockerignore 未放行打包清单里的构建输入 $p"; fi
done
if [ "$n_total" -eq 0 ]; then bad '读不出 build-bundle.sh 的 INCLUDE 清单'; fi
if [ "$n_ok" -gt 0 ] && [ "$n_ok" -eq "$n_total" ]; then ok "打包清单里的 $n_total 项构建输入 .dockerignore 全部放行"; fi
for p in $(grep -oE '^![^[:space:]]+' .dockerignore | tr -d '!'); do
  case "$p" in */*) continue ;; esac
  if printf '%s\n' "$include_block" | grep -qx -- "  $p"; then ok ".dockerignore 放行的 $p 在打包清单里"; else bad ".dockerignore 放行的 $p 不在打包清单里（服务器上会缺这个文件）"; fi
done

echo '== C. 共享 nginx 接入配置 =='
check '站点配置存在' "$CONF" '.'
check '不声明 default_server（归 infra 兜底）' "$CONF" 'listen.*default_server' invert=1
check '80 统一跳转 HTTPS（301，保留 URI 与查询串）' "$CONF" 'return 301 https://\$host\$request_uri;'
check '443 TLS 终止' "$CONF" 'listen 443 ssl;'
check '证书引用自己名下的门禁安装路径 certs/travel-director/' "$CONF" '^[[:space:]]*ssl_certificate[[:space:]]+/etc/nginx/certs/travel-director/[^;[:space:]]+;'
check '私钥引用自己名下的门禁安装路径 certs/travel-director/' "$CONF" '^[[:space:]]*ssl_certificate_key[[:space:]]+/etc/nginx/certs/travel-director/[^;[:space:]]+\.key;'
other_certs=$(grep -oE '/etc/nginx/certs/[^/]+' "$CONF" | grep -vx '/etc/nginx/certs/travel-director' || true)
if [ -z "$other_certs" ]; then ok '证书路径只引用自己名下的 certs/travel-director/（不碰别的服务）'; else bad "证书路径引用了别的服务的目录：$other_certs"; fi
check '代理传递 Host' "$CONF" 'proxy_set_header Host \$host;'
check '代理传递客户端 IP' "$CONF" 'proxy_set_header X-Real-IP \$remote_addr;'
check '代理传递转发链' "$CONF" 'proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;'
check '代理传递协议头' "$CONF" 'proxy_set_header X-Forwarded-Proto \$scheme;'
check 'resolver 收在 server 块内（http 层已有 aiplatform.conf 的 resolver，同层重复会启动失败）' "$CONF" '^[[:space:]]+resolver 127\.0\.0\.11 '
check '上游用变量形式 proxy_pass（容器重建后重新解析）' "$CONF" 'proxy_pass http://\$upstream_app:8787;'
check '上游名等于应用容器名' "$CONF" 'set \$upstream_app travel-director;'
check '请求体上限 80m（8MB 分片与 60MB base64 JSON 上传）' "$CONF" 'client_max_body_size 80m;'
check '上传请求不落盘缓冲' "$CONF" 'proxy_request_buffering off;'
check '大响应不落盘缓冲（成片流式播放）' "$CONF" 'proxy_buffering off;'
check '长请求读超时（媒体分析/方案生成）' "$CONF" 'proxy_read_timeout 3600s;'
check_lf '站点配置恒 LF' "$CONF"
# server_name：恰好两处、单行、同一个名字（门禁按单行抽取做撞车检测；脚本从第一行读域名）
names=$(grep -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | sed -E 's/^[[:space:]]*server_name[[:space:]]+//; s/;.*$//' || true)
if [ "$(printf '%s\n' "$names" | sort -u | wc -l)" = 1 ] && [ "$(printf '%s\n' "$names" | grep -c .)" = 2 ]; then
  ok "server_name 两处一致、单行书写：$(printf '%s\n' "$names" | head -1)"
else
  bad "server_name 须恰好两行且相同（实际：$(printf '%s\n' "$names" | tr '\n' ' ')）"
fi
DOMAIN=$(grep -m1 -E '^[[:space:]]*server_name[[:space:]]' "$CONF" | awk '{print $2}' | tr -d ';')
CONF_CERT=$(grep -E '^[[:space:]]*ssl_certificate[[:space:]]' "$CONF" | grep -oE 'certs/travel-director/[^;[:space:]]+' | sed 's#.*/##')
if [ -n "$DOMAIN" ] && [ -n "$CONF_CERT" ] && [ -f "deploy/certs/$CONF_CERT" ] && command -v openssl >/dev/null 2>&1; then
  if openssl x509 -in "deploy/certs/$CONF_CERT" -noout -checkhost "$DOMAIN" 2>/dev/null | grep -q 'does match'; then
    ok "本机 deploy/certs/$CONF_CERT 覆盖站点配置域名 $DOMAIN"
  else
    bad "本机 deploy/certs/$CONF_CERT 与站点配置域名 $DOMAIN 不匹配"
  fi
else
  ok '本机未放证书（跳过证书/域名匹配检查；发布前 deploy/release.sh 会校验）'
fi

echo '== D. 环境变量模板 =='
check '模板不含真实密钥（只放变量说明）' "$ENVX" '只放变量说明与占位值，不放任何真实秘密值'
for v in STORY_LLM_BASE_URL STORY_LLM_API_KEY STORY_LLM_MODEL ASR_BASE_URL ASR_API_KEY ASR_MODEL; do
  check "模板包含可选变量 $v" "$ENVX" "^$v="
done
for v in $(grep -hoE 'process\.env\.[A-Z_]+' server.mjs lib/*.mjs | sed 's/process\.env\.//' | sort -u); do
  case "$v" in
    HOST|PORT|NODE_ENV|PYTHON|OPENAI_BASE_URL|OPENAI_API_KEY|OPENAI_MODEL) continue ;;
  esac
  check "应用读取的 $v 已写进服务器环境变量模板" "$ENVX" "^$v="
done

echo '== E. 全部 shell 脚本语法 =='
for f in deploy/*.sh; do check_sh "$f 语法（bash -n）" "$f"; done

echo '== F. 一键发布链路 =='
check '打包拒绝脏工作区' "$BUNDLE_SH" '工作区有未提交改动'
check '带脏打包逃生开关 ALLOW_DIRTY＋醒目警告' "$BUNDLE_SH" 'ALLOW_DIRTY'
check '部署包记录 HEAD revision（REVISION 文件）' "$BUNDLE_SH" 'rev-parse HEAD > .*REVISION'
check '打包走 git archive（已提交源码，恒 LF）' "$BUNDLE_SH" 'git .*archive HEAD'
check '打包按白名单导出（不含运行时数据/模型）' "$BUNDLE_SH" 'INCLUDE=\('
check '打包排除断言：证书/私钥' "$BUNDLE_SH" "-name '\\*\\.pem' -o -name '\\*\\.key'"
check '打包排除断言：数据库备份' "$BUNDLE_SH" "-name '\\*\\.dump'"
check 'bundle 命名 travel-director-deploy-*' "$BUNDLE_SH" 'travel-director-deploy-'
check '默认目标 ubuntu@3.70.172.160（沿用 aiplatform）' "$REL" 'SERVER_HOST="\$\{SERVER_HOST:-3\.70\.172\.160\}"'
check '默认密钥沿用 aiplatform（semgravio-eu-1.pem）' "$REL" 'semgravio-eu-1\.pem'
check '远端应用目录 travel-director（可覆盖）' "$REL" 'REMOTE_DIR="\$\{REMOTE_DIR:-travel-director\}"'
check 'infra 目录 semgravio-infra（可覆盖）' "$REL" 'INFRA_DIR="\$\{INFRA_DIR:-semgravio-infra\}"'
check '域名与证书文件名取自站点配置（换域名不用改脚本）' "$REL" 'server_name.*"\$CONF"|"\$CONF".*server_name'
check '发布前校验本机证书与域名匹配' "$REL" 'checkhost'
check '本机环境值仍含占位时拒绝上传（防覆盖服务器上可用的值）' "$REL" 'CHANGE_ME'
check '前置检查含共享 nginx 健康' "$REL" 'semgravio-nginx'
check '前置检查含 webnet' "$REL" 'docker network inspect webnet'
check '前置检查含证书文件在场（文件名取自站点配置）' "$REL" 'CERT_NAMES'
check '前置检查含门禁脚本在场' "$REL" 'install-nginx-conf\.sh'
check '解包不覆盖现网 env 与证书（git archive 产物＋解包后现网输入复核）' "$REL" '解包后 .* 丢失'
check 'conf 与证书只经门禁安装' "$REL" 'install-nginx-conf\.sh" "\$SERVICE" '
check '发布含上传步骤（scp）' "$REL" 'scp -q -i'
check 'SKIP_BUILD=1 复用现有包开关' "$REL" 'SKIP_BUILD'
check '发布冒烟走共用脚本 deploy/smoke-remote.sh' "$REL" 'bash deploy/smoke-remote\.sh'
check '就绪等待以整组冒烟断言为准并重试到通过' "$REL" 'until out=\$\(DOMAIN="\$DOMAIN" bash deploy/smoke-remote\.sh 2>&1\); do'
check '就绪等待有超时上限（180s），超时打印最后一次断言结果并非零退出' "$REL" '\[ \$\(\(SECONDS - wait_start\)\) -ge 180 \]'
check '运维冒烟与发布冒烟共用同一脚本（运维入口侧）' "$OPS" 'smoke-remote\.sh'
check '运维冒烟的域名同样取自站点配置' "$OPS" 'server_name.*"\$CONF"'
check '运维入口 status 子命令' "$OPS" 'status\)'
check '运维入口 logs 子命令' "$OPS" 'logs\)'
check '运维入口 restart 子命令（不重建镜像）' "$OPS" 'restart\)'
check '运维入口 backup 子命令（持久卷备份）' "$OPS" 'backup\)'
check '运维入口未知子命令用法＋非零退出' "$OPS" 'exit 64'
check '冒烟走真实 SNI（--resolve，不依赖隐式 443 兜底）' "$SMOKE" 'resolve'
check '冒烟断言 HTTP→HTTPS 301' "$SMOKE" '"301"'
check '冒烟断言证书链可信（系统信任库校验，不带 -k）' "$SMOKE" "curl --noproxy '\*' -s -m [0-9]+ -o /dev/null -w '%\{http_code\}' --resolve \"\\\$DOMAIN:443:127\.0\.0\.1\" \"https://\\\$DOMAIN/\""
check '冒烟 curl 忽略本机代理环境变量（--noproxy）' "$SMOKE" "--noproxy '\*'"
check '冒烟断言应用健康检查 200' "$SMOKE" '/api/health'
check '冒烟断言数据可读（/api/state 含 projects）' "$SMOKE" '/api/state'
check '冒烟断言静态媒体 200' "$SMOKE" '/media/music/music\.json'
check '冒烟的域名由调用方传入（脚本内不写死任何站点域名）' "$SMOKE" 'siounexzhao\.com|semgravio\.com' invert=1

echo '== G. 秘密值与大文件不入仓、不进镜像 =='
check '.gitignore 忽略 .env' .gitignore '^\.env$'
check '.gitignore 忽略 .env.*（含 .env.production）' .gitignore '^\.env\.\*$'
check '.gitignore 放行模板 .env.example' .gitignore '^!\.env\.example$'
check '.gitignore 忽略证书目录 deploy/certs/' .gitignore '^deploy/certs/$'
check '.gitignore 忽略本地排练自签证书 deploy/local/certs/' .gitignore '^deploy/local/certs/$'
check '.gitattributes 钉 *.sh 为 LF' .gitattributes '^\*\.sh text eol=lf$'
check '.gitattributes 钉 deploy/ 下部署物为 LF' .gitattributes '^deploy/\*\* text eol=lf$'
if command -v git >/dev/null 2>&1; then
  tracked=$(git ls-files -- deploy/certs deploy/local/certs .env .env.production 2>/dev/null || true)
  if [ -z "$tracked" ]; then ok '证书、私钥、环境值文件均未被 git 跟踪'; else bad "以下秘密值文件被 git 跟踪：$(printf '%s\n' "$tracked" | tr '\n' ' ')"; fi
fi

echo '== H. 本地运行 =='
check '本地编排存在' deploy/app-local.compose.yml '^name: travel-director-local$'
check '本地应用容器与生产同名（站点配置可原样使用）' deploy/app-local.compose.yml '^[[:space:]]+container_name: travel-director$'
check '本地 nginx 用与共享 nginx 相同的镜像' deploy/app-local.compose.yml 'image: nginx:1\.30\.6-alpine'
check '本地 nginx 只绑回环地址' deploy/app-local.compose.yml '"127\.0\.0\.1:\$\{LOCAL_HTTPS_PORT:-8443\}:443"'
check '本地 nginx 主体存在' deploy/local/nginx.conf 'include /etc/nginx/conf\.d/\*\.conf;'
check 'local.sh 的 up / smoke / logs / down 子命令' "$LOCAL" 'up\)|smoke\)|logs\)|down\)'
check 'local.sh 的证书文件名取自站点配置' "$LOCAL" 'conf_cert_name'

echo '== I. 换行符（部署物恒 LF） =='
for f in deploy/*.sh deploy/*.yml deploy/*.Dockerfile deploy/*.example deploy/nginx/*.conf deploy/local/nginx.conf .dockerignore .gitattributes; do
  check_lf "$f 恒 LF" "$f"
done

echo '== J. 运维入口与手册 =='
if [ -f "$DOC" ]; then ok '手册存在（deploy/部署文档.md）'; else bad '缺手册 deploy/部署文档.md'; fi
for c in 'deploy/release\.sh' 'deploy/server\.sh smoke' 'deploy/local\.sh up' 'deploy/validate\.sh'; do
  check "手册列明：$c" "$DOC" "$c"
done
check '手册含证书续期方法（同名覆盖）' "$DOC" '续期'
check '手册明确部署包不得提交 Git' "$DOC" '不得提交 Git'
check '手册明确基础设施不由本仓部署' "$DOC" '不由本仓'

echo
if [ "$fail" -eq 0 ]; then
  echo '全部静态契约检查通过（未构建、未起容器、未连服务器）。'
else
  echo '存在未通过的静态契约检查。'
fi
exit "$fail"
