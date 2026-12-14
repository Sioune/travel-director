# 旅忆导演 - 生产镜像
# 多阶段：deps 按锁文件装前端依赖 → builder 生产构建（vite build）→ runner 只留运行时
# （Node、ffmpeg、Python 媒体分析依赖与模型、构建产物），以非 root 的 node 用户运行。
# 镜像在服务器侧构建（服务器是 ARM64，开发机构建的 x86_64 镜像不能直接拿来用）。
# 构建上下文＝仓库根，白名单见仓库根 .dockerignore。

# ---- deps：安装依赖（只有锁文件变动才重装）----
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ---- builder：生产构建 ----
FROM node:22-bookworm-slim AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

# ---- runner：运行时 ----
FROM node:22-bookworm-slim AS runner
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=8787 \
    PYTHON=/opt/venv/bin/python
WORKDIR /app

# 可选镜像源（默认走官方源；国内构建可传 APT_MIRROR=http://mirrors.tuna.tsinghua.edu.cn 等）
ARG APT_MIRROR=
ARG PIP_INDEX_URL=
ARG HF_ENDPOINT=https://huggingface.co

# ffmpeg/ffprobe：渲染与元数据；Python：可选媒体分析；libgl1/libgomp1：OpenCV 与 onnxruntime；
# fonts-noto-cjk：libass 烧录中文字幕时的字体来源（下方 fontconfig 把应用里的 Windows 字体名映射过去）
RUN if [ -n "${APT_MIRROR:-}" ]; then \
      sed -i "s#http://deb.debian.org#${APT_MIRROR}#g" /etc/apt/sources.list.d/debian.sources; \
    fi \
    && apt-get update -o Acquire::Retries=3 \
    && apt-get install -y --no-install-recommends \
      ffmpeg python3 python3-venv ca-certificates \
      libgl1 libglib2.0-0 libgomp1 fontconfig fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/*

RUN printf '%s\n' \
'<?xml version="1.0"?>' \
'<!DOCTYPE fontconfig SYSTEM "fonts.dtd">' \
'<fontconfig>' \
'  <alias binding="same"><family>Microsoft YaHei</family><prefer><family>Noto Sans CJK SC</family></prefer></alias>' \
'  <alias binding="same"><family>Microsoft YaHei UI</family><prefer><family>Noto Sans CJK SC</family></prefer></alias>' \
'  <alias binding="same"><family>SimSun</family><prefer><family>Noto Serif CJK SC</family></prefer></alias>' \
'  <alias binding="same"><family>STZhongsong</family><prefer><family>Noto Serif CJK SC</family></prefer></alias>' \
'  <alias binding="same"><family>KaiTi</family><prefer><family>Noto Serif CJK SC</family></prefer></alias>' \
'</fontconfig>' > /etc/fonts/conf.d/99-cjk-fallback.conf

COPY requirements.txt ./
RUN python3 -m venv /opt/venv \
    && if [ -n "${PIP_INDEX_URL:-}" ]; then \
         /opt/venv/bin/pip install --no-cache-dir --index-url "$PIP_INDEX_URL" -r requirements.txt; \
       else \
         /opt/venv/bin/pip install --no-cache-dir -r requirements.txt; \
       fi

# 模型下载只依赖 tools/setup_vision.py：放在业务代码 COPY 之前，改业务代码时命中缓存不重下模型
COPY --chown=node:node tools ./tools
RUN HF_ENDPOINT="$HF_ENDPOINT" /opt/venv/bin/python tools/setup_vision.py \
    && chown -R node:node /app/data/models

COPY --from=builder --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json server.mjs ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node public ./public
COPY --chown=node:node data/analysis-demo.json ./data/analysis-demo.json

# 运行时挂载点与首次启动种子数据（演示分析结果）；模型在 /app/data/models 已就绪
RUN mkdir -p data/uploads/tmp data/renders \
       public/media/covers public/media/music/uploads public/media/fonts \
    && chown -R node:node /app/data /app/public/media/covers /app/public/media/music/uploads /app/public/media/fonts

USER node
EXPOSE 8787
CMD ["node", "server.mjs"]
