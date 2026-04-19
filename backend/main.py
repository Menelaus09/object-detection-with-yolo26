"""
FastAPI server: YOLO26 image/video detection, async video jobs, file downloads.
"""

from __future__ import annotations

import asyncio
import os
import shutil
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any, Optional

from fastapi import BackgroundTasks, FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from yolo26 import get_device_hint, load_model, process_image, process_video

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = Path(os.environ.get("YOLO_APP_DATA", BASE_DIR / "data"))
DATA_DIR.mkdir(parents=True, exist_ok=True)

ALLOWED_IMAGE = {".jpg", ".jpeg", ".png", ".webp"}
ALLOWED_VIDEO = {".mp4", ".mov", ".avi"}
ALLOWED = ALLOWED_IMAGE | ALLOWED_VIDEO

CORS_ORIGINS = os.environ.get("CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",")

app = FastAPI(title="YOLO26 Cyber Detect API", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in CORS_ORIGINS if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

executor = ThreadPoolExecutor(max_workers=max(2, (os.cpu_count() or 2) // 2))

JOBS: dict[str, dict[str, Any]] = {}
JOBS_LOCK = threading.Lock()


def _cleanup_old_jobs(max_age_sec: float = 3600.0) -> None:
    now = time.time()
    with JOBS_LOCK:
        dead: list[str] = []
        for jid, meta in JOBS.items():
            if now - float(meta.get("created", now)) > max_age_sec and meta.get("status") in ("done", "error"):
                dead.append(jid)
        for jid in dead:
            meta = JOBS.pop(jid, {})
            wd = meta.get("work_dir")
            if wd and Path(wd).exists():
                try:
                    shutil.rmtree(wd, ignore_errors=True)
                except Exception:
                    pass


def _safe_suffix(name: str) -> str:
    return Path(name).suffix.lower()


def _parse_bool_form(v: str) -> bool:
    return str(v).strip().lower() in ("1", "true", "yes", "on")


@app.on_event("startup")
def startup() -> None:
    """Warm model in background so first request is faster."""
    def _warm() -> None:
        try:
            load_model()
        except Exception:
            pass

    threading.Thread(target=_warm, daemon=True).start()


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "device": get_device_hint(),
        "model": os.environ.get("YOLO_MODEL", "yolo26n.pt"),
    }


def _run_image(job_dir: Path, src: Path, conf: float) -> Path:
    return process_image(src, job_dir, conf=conf)


def _run_video(job_dir: Path, src: Path, conf: float, job_id: str) -> Path:
    def on_progress(p: int) -> None:
        with JOBS_LOCK:
            if job_id in JOBS:
                JOBS[job_id]["progress"] = p

    with JOBS_LOCK:
        meta = JOBS.get(job_id, {})
    speed_mode = bool(meta.get("speed_mode"))
    mpp = meta.get("meters_per_pixel")
    sp = str(meta.get("speed_profile") or "runner").strip().lower()
    if sp not in ("runner", "vehicle"):
        sp = "runner"
    return process_video(
        src,
        job_dir,
        conf=conf,
        progress_callback=on_progress,
        speed_mode=speed_mode,
        meters_per_pixel=mpp,
        speed_profile=sp,
    )


async def save_upload(upload: UploadFile, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    with dest.open("wb") as f:
        while chunk := await upload.read(1024 * 1024):
            f.write(chunk)


@app.post("/api/detect/image")
async def detect_image(
    file: UploadFile = File(...),
    confidence: float = Form(0.25),
) -> JSONResponse:
    _cleanup_old_jobs()
    suf = _safe_suffix(file.filename or "")
    if suf not in ALLOWED_IMAGE:
        raise HTTPException(400, f"Unsupported image type: {suf}")

    job_id = str(uuid.uuid4())
    job_dir = DATA_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    src_path = job_dir / f"original{suf}"
    await save_upload(file, src_path)

    loop = asyncio.get_event_loop()
    try:
        out_path = await loop.run_in_executor(executor, _run_image, job_dir, src_path, float(confidence))
    except Exception as e:
        shutil.rmtree(job_dir, ignore_errors=True)
        raise HTTPException(500, str(e)) from e

    return JSONResponse(
        {
            "job_id": job_id,
            "type": "image",
            "original_name": file.filename,
            "confidence": confidence,
            "original_url": f"/api/files/{job_id}/original",
            "result_url": f"/api/files/{job_id}/result",
            "result_filename": out_path.name,
        }
    )


def _video_job_sync(job_id: str, job_dir: Path, src_path: Path, conf: float) -> None:
    with JOBS_LOCK:
        JOBS[job_id]["status"] = "processing"
        JOBS[job_id]["progress"] = 0
    try:
        out_path = _run_video(job_dir, src_path, conf, job_id)
        with JOBS_LOCK:
            JOBS[job_id].update(
                {
                    "status": "done",
                    "progress": 100,
                    "result_filename": out_path.name,
                    "error": None,
                }
            )
    except Exception as e:
        with JOBS_LOCK:
            JOBS[job_id].update({"status": "error", "error": str(e), "progress": 0})


@app.post("/api/detect/video")
async def detect_video_endpoint(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    confidence: float = Form(0.25),
    speed_mode: str = Form("false"),
    meters_per_pixel: str = Form(""),
    speed_profile: str = Form("runner"),
) -> JSONResponse:
    _cleanup_old_jobs()
    suf = _safe_suffix(file.filename or "")
    if suf not in ALLOWED_VIDEO:
        raise HTTPException(400, f"Unsupported video type: {suf}")

    sm = _parse_bool_form(speed_mode)
    mpp: Optional[float] = None
    if meters_per_pixel and str(meters_per_pixel).strip():
        try:
            mpp = float(str(meters_per_pixel).strip())
        except ValueError:
            raise HTTPException(400, "meters_per_pixel must be a number") from None
        if mpp <= 0:
            raise HTTPException(400, "meters_per_pixel must be > 0 when set")

    sp = str(speed_profile or "runner").strip().lower()
    if sp not in ("runner", "vehicle"):
        raise HTTPException(400, "speed_profile must be 'runner' or 'vehicle'")

    job_id = str(uuid.uuid4())
    job_dir = DATA_DIR / job_id
    job_dir.mkdir(parents=True, exist_ok=True)
    src_path = job_dir / f"original{suf}"
    await save_upload(file, src_path)

    with JOBS_LOCK:
        JOBS[job_id] = {
            "status": "queued",
            "progress": 0,
            "created": time.time(),
            "work_dir": str(job_dir),
            "original_suffix": suf,
            "error": None,
            "speed_mode": sm,
            "meters_per_pixel": mpp,
            "speed_profile": sp,
        }

    async def _job() -> None:
        await asyncio.to_thread(_video_job_sync, job_id, job_dir, src_path, float(confidence))

    background_tasks.add_task(_job)

    return JSONResponse(
        {
            "job_id": job_id,
            "type": "video",
            "original_name": file.filename,
            "confidence": confidence,
            "speed_mode": sm,
            "meters_per_pixel": mpp,
            "speed_profile": sp,
            "poll_url": f"/api/jobs/{job_id}",
        }
    )


@app.get("/api/jobs/{job_id}")
def job_status(job_id: str) -> dict[str, Any]:
    with JOBS_LOCK:
        meta = JOBS.get(job_id)
    if not meta:
        raise HTTPException(404, "Unknown job")
    out: dict[str, Any] = {
        "job_id": job_id,
        "status": meta.get("status"),
        "progress": int(meta.get("progress", 0)),
        "error": meta.get("error"),
    }
    job_dir = DATA_DIR / job_id
    if job_dir.is_dir() and list(job_dir.glob("original.*")):
        out["original_url"] = f"/api/files/{job_id}/original"
    if meta.get("status") == "done":
        out["result_url"] = f"/api/files/{job_id}/result"
        out["result_filename"] = meta.get("result_filename")
    out["speed_mode"] = bool(meta.get("speed_mode"))
    out["meters_per_pixel"] = meta.get("meters_per_pixel")
    out["speed_profile"] = str(meta.get("speed_profile") or "runner")
    return out


def _guess_media(p: Path) -> Optional[str]:
    suf = p.suffix.lower()
    mapping = {
        ".jpg": "image/jpeg",
        ".jpeg": "image/jpeg",
        ".png": "image/png",
        ".webp": "image/webp",
        ".mp4": "video/mp4",
        ".mov": "video/quicktime",
        ".avi": "video/x-msvideo",
    }
    return mapping.get(suf)


def _file_for(job_id: str, kind: str) -> tuple[Path, Optional[str]]:
    job_dir = DATA_DIR / job_id
    if not job_dir.is_dir():
        raise HTTPException(404, "Job not found")
    if kind == "original":
        candidates = list(job_dir.glob("original.*"))
        if not candidates:
            raise HTTPException(404, "Original missing")
        p = candidates[0]
        return p, _guess_media(p)
    if kind == "result":
        with JOBS_LOCK:
            meta = JOBS.get(job_id)
        if meta and meta.get("status") == "done" and meta.get("result_filename"):
            p = job_dir / meta["result_filename"]
            if p.is_file():
                return p, _guess_media(p)
        # allow direct glob for image flow (no JOBS entry)
        for g in ("*_yolo26.png", "*_yolo26_speed.mp4", "*_yolo26.mp4"):
            found = list(job_dir.glob(g))
            if found:
                return found[0], _guess_media(found[0])
        raise HTTPException(404, "Result not ready")
    raise HTTPException(400, "Invalid kind")


@app.get("/api/files/{job_id}/{kind}")
def download_file(job_id: str, kind: str) -> FileResponse:
    path, media = _file_for(job_id, kind)
    filename = path.name
    return FileResponse(path, filename=filename, media_type=media or "application/octet-stream")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=int(os.environ.get("PORT", "8000")), reload=False)
