# YOLO26 Neural Vision — 赛博风实时目标检测

基于 **Ultralytics YOLO26** 的图像/视频目标检测全栈应用：FastAPI 后端（核心推理在 `backend/yolo26.py`）+ React 19 + Vite + TypeScript + Tailwind + shadcn 风格组件。

## 功能概览

- 上传 **JPG / PNG / WEBP** 或 **MP4 / MOV / AVI**
- 可调 **置信度阈值**，侧栏展示 **设备（CUDA / MPS / CPU）** 与权重名
- 图像：返回带霓虹风格标注的 **PNG**
- 视频：逐帧 **track + ID**（无中心点拖尾线），输出 **MP4**
- **视频 · 速度模式**（可选）：侧栏选择 **操场/人** 或 **公路/车辆**。仍做全类别检测与画框；标定 **米/像素** 后：人 → **配速 min/km**，车 → **km/h**；不标定则均为 **px/s**。移动机位 / 透视会带来误差，数值供参考。结果文件名为 `*_yolo26_speed.mp4`。
- 原图/原视频与结果均支持 **一键下载**
- 深色赛博 UI：玻璃拟态、矩阵雨、扫描线动效、Framer Motion

## 环境要求

- **Python 3.11+**
- **Node.js 20+**（用于前端构建）
- **可选**：NVIDIA GPU + CUDA（PyTorch 会自动检测；无 GPU 则使用 CPU，速度较慢）

### YOLO26 权重

Ultralytics 会在首次运行时自动下载权重。默认使用 `**yolo26n.pt`**（nano，速度快）。

官方检测模型文件名示例：`yolo26n.pt`、`yolo26s.pt`、`yolo26m.pt`、`yolo26l.pt`、`yolo26x.pt`。

详见：[Ultralytics YOLO26 文档](https://docs.ultralytics.com/models/yolo26/)

## 后端设置

```bash
cd backend
python -m venv .venv
# Windows:
.venv\Scripts\activate
# Linux/macOS:
# source .venv/bin/activate

pip install -r requirements.txt
```

可选环境变量（可复制 `.env.example` 为 `.env` 自行加载）：


| 变量              | 说明          | 默认                          |
| --------------- | ----------- | --------------------------- |
| `YOLO_MODEL`    | 权重文件名或路径    | `yolo26n.pt`                |
| `YOLO_APP_DATA` | 上传与结果存储目录   | `backend/data`              |
| `CORS_ORIGINS`  | 允许的前端源，逗号分隔 | `http://localhost:5173,...` |
| `PORT`          | 端口          | `8000`                      |


启动 API：

```bash
cd backend
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

健康检查：[http://127.0.0.1:8000/api/health](http://127.0.0.1:8000/api/health)

### Docker（可选）

```bash
cd backend
docker build -t yolo26-api .
docker run --rm -p 8000:8000 -e YOLO_MODEL=yolo26n.pt yolo26-api
```

> **GPU**：若需 NVIDIA GPU，请自行使用带 CUDA 的基础镜像并安装对应 PyTorch，或在本机虚拟环境中安装 `torch` CUDA 版本后再运行 `uvicorn`。

## 前端设置

```bash
cd frontend
npm install
npm run dev
```

浏览器打开：[http://127.0.0.1:5173](http://127.0.0.1:5173)

开发环境下 `vite.config.ts` 已将 `/api` 代理到 `http://127.0.0.1:8000`，因此 **无需** 配置 `VITE_API_URL`。

生产构建：

```bash
cd frontend
npm run build
npm run preview
```

若前后端不同域部署，在 `frontend/.env.production` 中设置：

```env
VITE_API_URL=https://你的后端域名
```

并确保后端 `CORS_ORIGINS` 包含前端源。

## API 摘要


| 方法   | 路径                             | 说明                                                                                   |
| ---- | ------------------------------ | ------------------------------------------------------------------------------------ |
| GET  | `/api/health`                  | 健康检查、设备、模型名                                                                          |
| POST | `/api/detect/image`            | `multipart/form-data`：`file`，`confidence`                                            |
| POST | `/api/detect/video`            | 可选 `speed_mode`，`meters_per_pixel`，`speed_profile`（`runner` \| `vehicle`） |
| GET  | `/api/jobs/{job_id}`           | 视频任务状态与进度；含 `speed_mode`；处理中也可拉取 `original_url`                                      |
| GET  | `/api/files/{job_id}/original` | 下载原始文件                                                                               |
| GET  | `/api/files/{job_id}/result`   | 下载检测结果                                                                               |


## 项目结构（要点）

```
backend/
  main.py      # FastAPI 路由、异步视频任务、文件下载
  yolo26.py    # YOLO26 推理：图像检测、视频 track + 标注
  requirements.txt
  Dockerfile
frontend/
  src/
    App.tsx
    components/   # Dashboard、Upload、MatrixRain、VideoPlayer、ui/*
    lib/api.ts
```

## 常见问题

1. **首次运行很慢**：需要下载 `yolo26n.pt` 并初始化 PyTorch。
2. **视频无法在浏览器播放**：后端使用 OpenCV `mp4v` 编码，部分浏览器兼容性一般；可下载后用 VLC 等播放，或通过 FFmpeg 转 H.264（可自行扩展流水线）。
3. **显存不足**：换更小的权重（如保持 `yolo26n.pt`）或降低分辨率（可在 `yolo26.py` 中增加 `imgsz` 参数）。

## 许可

应用代码可按需使用；YOLO / Ultralytics 模型与库遵循其各自许可证。