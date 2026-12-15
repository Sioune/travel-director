# 旅忆导演 · Travel Director

[GitHub 仓库](https://github.com/Sioune/travel-director) · [方法论对齐](docs/starnext-alignment.md) · [差距清单](docs/gap-closure.md)

把一趟旅行的照片与视频，自动剪成一部看得懂、改得动的旅行影片。

这是「旅忆导演 PRD」的可运行网页原型：深色视频工作台、双版本 AI 剪辑方案、片段级编辑、Canvas 实时预览、真实 ffmpeg 渲染、下载与公开分享链接。

---

## 快速启动

环境要求：

- Node.js 20+（已验证 Node 24）
- ffmpeg / ffprobe 已加入 `PATH`（已验证 ffmpeg 8.1）
- Python 3.10+ 与媒体分析依赖（可选；没有时回退到 ffmpeg 规则）
- Windows / macOS 桌面浏览器（Chrome / Edge）

```bash
npm install
pip install -r requirements.txt
python tools/setup_vision.py   # 下载 CLIP / YuNet 模型，约 150MB
npm run build
npm start
```

打开 **http://127.0.0.1:8787**。

> 如果跳过 Python/模型步骤，系统仍可运行，但上传素材只能获得基础的清晰度/曝光标签，无法使用 CLIP 场景识别、人脸与视频镜头切分。

### 可选：接入 LLM 做语义叙事

规则编排始终会先生成一份完整可渲染方案；配置以下环境变量后，会在不改变选镜与时长的情况下，润色章节标题、logline、高光理由与片尾句：

```bash
STORY_LLM_BASE_URL=https://your-endpoint/v1
STORY_LLM_API_KEY=...
STORY_LLM_MODEL=your-model
npm start
```

没有配置、请求失败或超时时会自动保留规则方案，不影响渲染。

### 可选：跨平台 ASR

现场语音默认走 Windows 中文 SAPI；也可以接入 OpenAI-compatible `/audio/transcriptions` 端点：

```bash
ASR_BASE_URL=https://your-endpoint/v1
ASR_API_KEY=...
ASR_MODEL=whisper-1
npm start
```

配置后优先走远程 ASR，失败自动回退 Windows SAPI；远程转录可返回带起止时间的 segments。

开发模式（前端热更新）：

```bash
node server.mjs      # 终端 1：API + 渲染服务，端口 8787
npm run dev          # 终端 2：Vite，端口 5178，代理 API
```

打开 **http://127.0.0.1:5178**。

> 原型预置单人工作区，打开即进入项目列表，不设登录门槛。

---

## 预置演示

| 项目 | 状态 | 内容 |
| --- | --- | --- |
| 京都五日 | 已生成方案 | 35 份素材（30 照片 + 5 视频）、16 个场景、竖屏 1:41 + 横屏 2:42 两版方案；源码仓库默认不含 MP4，点击「渲染成片」生成 |
| 大理·洱海 | 已生成方案 | 10 份素材、竖屏 0:56 + 横屏 1:07 两版方案，可直接提交渲染 |
| 北海道·道东 | 未导入素材 | 空项目，用于体验新建/导入/生成流程 |

演示数据包含真实的拍摄时间、地点、GPS、场景分组、画面标签与画质评分；京都行程为 2026 年 11 月 12–16 日，红叶季。

### 建议体验路径

1. 打开「京都五日」→ 拖动预览进度或点击时间线片段 → 修改镜头时长 / 转场 / 字幕。
2. 点击「换素材」「插入」「删除」，观察总时长、时间线与预览即时更新。
3. 打开「方案」→ 更换风格模板、配乐（支持试听与上传自有音乐）、字幕字体/字号/位置。
4. 点击「生成方案」→ 选择风格、语气、目标时长 → 查看分步生成进程 → 得到新版本并保留旧版。
5. 点击「渲染成片」→ 选择竖屏/横屏 → 提交后离开页面再回来 → 在「成片」中播放、下载、分享。
6. 打开分享链接（`/s/...`）→ 无需登录即可观看。

---

## 功能范围

- **项目列表**：封面卡片、四种生命周期状态、搜索/筛选/排序、新建、重命名、删除确认。
- **素材导入**：拖拽/批量上传、8MB 分片、断点续传与失败重试、真实进度；服务端读取 EXIF 拍摄时间/GPS、ffprobe 视频元数据，缺失时标记「时间不明」。
- **素材分析**：本地 CLIP ViT-B/32 零样本识别风景/人物/餐食/街景/交通/夜景/建筑/室内与寺庙/竹林/河流/市场等场景；OpenCV 检测人脸、清晰度、曝光、色彩与构图；视频用镜头切分，每一段独立评分；dHash 近重复去重。
- **时间线与场景**：按天分组、按拍摄时间排序、地点+时间间隔自动场景分段、场景重命名、时间不明末尾归置。
- **创作方向**：生成前选择目标观众（自己/爱人/孩子/朋友圈/抖音/商业）与作品类型（风光大片/家庭纪念片/高燃旅行片），不同类型改变选材权重、开场策略与镜头节奏；方案记录导演阐述。
- **故事线**：开场/展开/高光/收束四段式；按天生成章节；每天至少一个高光与一个呼吸镜头；输出选镜理由、平均镜头长度与卡点信息，可在「故事线」页查看与跳转；内置结构评分（A/B/C/D），检查卡点率、场景/标签多样性、故事角色与时长偏差。
- **情绪与首尾设计**：每个镜头带宁静/温馨/快乐/兴奋/震撼/告别情绪值与强度，故事线绘制情绪曲线；按作品类型给出「环境建立/人物动作/高光前置」开场与「地标定格/回到人物/反差回声」结尾方案。
- **独立审片**：新增 100 分制审片页，按前三秒、故事完整性、情感共鸣、画面、节奏、转场、音乐、结尾八项打分，给出 90+/80–89/70–79/<70 的交付判断与返工阶段；技术 QC 与导演审片分离。
- **双版本方案**：一次生成竖屏 9:16 与横屏 16:9；风格模板 × 文案语气 × 目标时长；镜头时长按内置曲目 BPM 对齐半拍/整拍网格；分步进度；旧方案版本保留、可恢复。
- **片段级编辑**：替换素材、调整时长、删除、插入、拖动排序、修改转场、镜头运动；所有改动即时重算总时长并自动保存。
- **模板与配乐**：四套风格模板、四首原创配乐、试听/套用、上传自有 MP3/WAV；方案级字幕字体、字号、位置、描边；上传自有 TTF/OTF 字体。
- **现场语音**：上传带音轨的视频时自动提取音频并用 Windows 中文语音识别转录；转录文本写入素材、在详情中展示，并可优先成为该镜头的字幕。可配置 OpenAI-compatible 远程 ASR 替代本地引擎。
- **人工评审**：故事线页可对方案打 1–5 分并备注；评分持久化到方案，用于后续人工审美集与调参。
- **地点记忆**：给一张带 GPS 的素材命名地点后，项目会记住这个坐标区域，附近同 GPS 的未命名素材自动套用。
- **创作记忆**：每次生成会把观众/类型/模式写入全局 `creativeMemory`，新建项目默认沿用上次确认的创作方向。
- **字幕**：每段客观信息角标（地点 + 日期）与文案短文，可逐段改写/关闭，短文可用三种语气重写；全部在预览与成片中生效。
- **预览播放**：Canvas 合成画面、Ken Burns 运动、五种转场、配乐同步、角标/短文/片头/片尾；支持逐段跳转、拖动、循环单段、全屏。
- **渲染与成片**：真实 ffmpeg 渲染队列（单项目串行）、进度/预计剩余时间、服务端持久化任务、失败重试；成片可在线播放、下载 MP4、重命名、公开分享。
- **声音与画质**：保留有音轨视频的原声，与配乐混音并统一到 -16 LUFS；`eq + unsharp` 轻量 finishing；渲染后自动检查时长、分辨率、音轨、响度与黑场，QC 结果显示在成片区。
- **分享页**：独立 HTML 播放页，带封面、旅行信息与下载，不需要登录。

---

## 技术结构

```text
.
├─ src/                     React + Vite 前端
│  ├─ views/               项目列表 / 工作台
│  ├─ components/          播放器、时间线、素材面板、检查器、故事线、弹窗、抽屉
│  ├─ hooks/useUpload.jsx  分片上传队列
│  └─ styles.css           深色工作台视觉系统
├─ lib/
│  ├─ content.mjs          风格、转场、字幕库
│  ├─ analysis.mjs         CLIP/人脸/镜头结果的标签归一化与评分
│  ├─ planner.mjs          场景分组、故事线编排、双版本、节拍对齐
│  ├─ seed.mjs             演示项目数据（合并预计算的分析结果）
│  ├─ media.mjs            ffprobe / EXIF / 深度分析 / 缩略图
│  └─ render.mjs           ASS 字幕 + ffmpeg 滤镜图 + 混音 finishing
├─ tools/
│  ├─ analyze_media.py     CLIP + YuNet + OpenCV 镜头/人脸/画质分析
│  ├─ analyze_demo.py      一次性分析演示素材
│  └─ setup_vision.py      下载 CLIP / YuNet 模型
├─ server.mjs              静态服务、项目 API、上传、渲染队列、QC、分享页
├─ data/                   db.json、上传文件、渲染成片（运行时生成）
├─ public/media/           演示照片、视频片段、配乐
└─ shots/                  开发过程截图（可删除）
```

- **前端**：React 18、Vite 6、lucide-react；无 UI 框架，纯 CSS 设计系统。
- **预览**：Canvas 2D + 隐藏 video 元素同步；预览与渲染共用同一份方案数据与相同的版式参数。
- **渲染**：Node 子进程调用 ffmpeg。照片走 `zoompan` 运动，视频裁剪，`xfade` 转场，ASS 烧录中文字幕；视频原声按时间线位置混入配乐，`loudnorm` 统一响度；`-progress pipe:1` 解析真实进度；完成后自动 QC。
- **素材分析**：Node 调用 Python `analyze_media.py`，使用 CLIP ONNX + YuNet + OpenCV；分析结果持久化到素材，失败时自动回退到 ffmpeg 规则。
- **持久化**：`data/db.json` 原子写入；上传分片在 `data/uploads/tmp`，成片在 `data/renders`；静态媒体 Range 请求支持拖动。
- **分享**：`/s/:token` 服务端渲染公开播放页；令牌随机且只指向固定成片版本。

### 主要 API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | `/api/state` | 项目、音乐、字体、风格 |
| POST | `/api/projects` | 新建项目 |
| PATCH/DELETE | `/api/projects/:id` | 重命名/日期/封面/删除 |
| POST | `/api/projects/:id/plans/generate` | 双版本生成 |
| PUT | `/api/projects/:id/plans/:ratio` | 保存方案编辑 |
| POST | `/api/projects/:id/render` | 入队渲染 |
| GET | `/api/projects/:id/jobs` | 查询渲染进度 |
| POST | `/api/projects/:id/uploads` | 初始化分片上传 |
| PUT | `/api/uploads/:id/chunk/:index` | 上传分片 |
| POST | `/api/uploads/:id/complete` | 合并、分析、入库 |
| POST | `/api/music` / `/api/fonts` | 上传自有配乐 / 字体 |
| GET | `/s/:token` | 公开分享播放页 |

---

## 边界与说明

- 单用户工作区；不做协作、审批、团队权限。
- 不做支付、订阅、通知、公开社区。
- 成片以「配乐 + 字幕」为主，不做自动旁白语音合成。
- 故事线目前是**规则 + 视觉标签**的结构化编排，不是 LLM 语义叙事；接入 LLM 的边界与剩余差距见 [docs/gap-closure.md](docs/gap-closure.md)。与附件《AI 智能导演方法论 V1.0》的对齐情况见 [docs/starnext-alignment.md](docs/starnext-alignment.md)。
- 内置曲库按 BPM 卡点；上传音乐会在入库时用 librosa 估算 BPM/节拍；检测置信度低时回退为自由节奏。
- 现场语音识别使用 Windows 自带中文 SAPI（zh-CN），只处理前 120 秒；其他平台会跳过 ASR，不影响上传与渲染。
- 演示中的 5 段「视频素材」由对应照片缓慢推拉生成，用于展示视频素材的交互与渲染；系统本身支持上传真实 MP4/MOV（H.264/H.265），并会对真实视频做镜头切分与原声提取。
- 字体上传会用于浏览器预览，并在服务端渲染时通过 `fontsdir` 提供给 libass；字体授权由上传者自行保证。
- 素材总量按 10GB 量级设计：分片上传、断点续传、单文件 10GB 上限、磁盘剩余空间预检；已验证 11GB 请求被拒绝、100MB 任务断点续传，但尚未真实传输 10GB 文件。
- 仓库不预置成片 MP4（体积大）；本地渲染结果为真实 ffmpeg 输出，重新渲染会新增成片版本，不覆盖旧版。

---

## 素材与版权

演示照片来自 Wikimedia Commons，遵循 CC 授权；具体文件、作者与许可见 [CREDITS.md](CREDITS.md)。配乐为项目内合成器生成的原创演示音频。

---

## 演示入口

- 应用：http://127.0.0.1:8787
- 竖屏分享页：http://127.0.0.1:8787/s/kyoto-vertical
- 横屏分享页：http://127.0.0.1:8787/s/kyoto-horizontal

---

## 源码包与 GitHub 发布

仓库只包含源码、演示媒体与预计算分析结果，不包含：

- `node_modules/`、`dist/`
- `data/models/`（CLIP / YuNet 模型，运行 `python tools/setup_vision.py` 下载）
- `data/renders/`、`data/uploads/`（运行时生成）
- `data/db.json`（首次启动会从 `data/analysis-demo.json` 重新生成演示项目）
- `shots/`（开发截图）

首次运行：

```bash
npm install
pip install -r requirements.txt
python tools/setup_vision.py
npm run build
npm start
```

公开仓库首次启动默认没有预渲染 MP4；京都项目会显示为“已生成方案”，点击「渲染成片」即可生成。需要预置成片时可把渲染文件放入 `data/renders/kyoto/`，或使用 GitHub Release 单独分发大文件。

发布到 GitHub 前先完成认证：

```bash
gh auth login -h github.com
gh repo create <owner>/travel-director --public --source=. --remote=origin --push
```

---

## 用户系统与 BYOK

- 打开首页先登录 / 注册；首次注册会接管本机已有的演示项目、上传素材与孤立数据，后续用户从空工作区开始。
- 每个用户独立拥有：项目、素材、上传任务、成片、分享令牌、人工评分、音乐/字体上传、创作记忆。
- 密码使用 scrypt 加盐哈希；登录会话保存在 HttpOnly Cookie，服务端只存 token 的 SHA-256。
- 点击右上角头像打开「我的 AI 配置」：
  - **故事编排 LLM**：Base URL / Model / API Key（OpenAI-compatible /chat/completions）。
  - **现场语音 ASR**：Base URL / Model / API Key（OpenAI-compatible /audio/transcriptions）。
- API Key 使用 AES-256-GCM 加密后保存在用户记录中，接口只返回是否已配置和末四位提示，不返回明文。
- 加密密钥默认生成在 data/.secret.key（已加入 .gitignore）；生产部署建议通过 TD_SECRET_KEY 提供 32 字节密钥并备份。
- 新项目/素材目录按 <userId>/<projectId> 分开；成片和上传文件需要登录且只能访问自己项目；公开分享通过随机 token 的 /s/:token 与 /share-media/:token 提供。
- 用户未配置 BYOK 时，LLM 回退规则方案、ASR 回退 Windows 本地 SAPI；不会自动读取其他用户的配置。

### 认证 API

| 方法 | 路径 | 用途 |
| --- | --- | --- |
| GET | /api/auth/me | 当前登录用户 / 是否首次启动 |
| POST | /api/auth/register | 注册（首次注册接管演示数据） |
| POST | /api/auth/login | 登录 |
| POST | /api/auth/logout | 退出 |
| GET/PUT | /api/me/settings | 读取/保存当前用户 BYOK 配置 |
