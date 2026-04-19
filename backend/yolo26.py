"""
YOLO26 inference core: Ultralytics YOLO26 detection for images and tracked video.
GPU used automatically when CUDA is available (see Ultralytics/PyTorch).
"""

from __future__ import annotations

import os
import threading
from collections import defaultdict, deque
from pathlib import Path
from typing import Callable, Optional

import cv2
import numpy as np
from ultralytics import YOLO

# Default weights: YOLO26 nano (fast, small). Override with YOLO_MODEL env.
DEFAULT_MODEL = os.environ.get("YOLO_MODEL", "yolo26n.pt")

_model: YOLO | None = None
_model_lock = threading.Lock()


def get_device_hint() -> str:
    """Return 'cuda', 'mps', or 'cpu' for logging."""
    try:
        import torch

        if torch.cuda.is_available():
            return "cuda"
        if getattr(torch.backends, "mps", None) and torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


def load_model(weights: Optional[str] = None) -> YOLO:
    """Lazy singleton load of YOLO26 weights."""
    global _model
    w = weights or DEFAULT_MODEL
    with _model_lock:
        if _model is None:
            _model = YOLO(w)
        return _model


def _neon_palette(n: int) -> list[tuple[int, int, int]]:
    """Cyber palette: cyan / magenta / violet variations."""
    base = [
        (0, 240, 255),  # BGR cyan
        (255, 0, 170),  # magenta
        (226, 43, 138),  # violet-ish
        (180, 130, 255),
        (80, 255, 220),
        (255, 180, 60),
    ]
    out = []
    for i in range(max(n, 1)):
        out.append(base[i % len(base)])
    return out


def _draw_glow_box(
    img: np.ndarray,
    x1: int,
    y1: int,
    x2: int,
    y2: int,
    color: tuple[int, int, int],
    thickness: int = 2,
) -> None:
    """Soft neon rectangle (stacked outlines)."""
    for k in range(3, 0, -1):
        c = tuple(int(c * (0.35 + 0.2 * k)) for c in color)
        cv2.rectangle(img, (x1 - k, y1 - k), (x2 + k, y2 + k), c, 1)
    cv2.rectangle(img, (x1, y1), (x2, y2), color, thickness)


def _is_person(cls_id: int, names: dict) -> bool:
    n = str(names.get(cls_id, "")).lower()
    return cls_id == 0 or n == "person"


# COCO road-related classes commonly used on highway / traffic videos
COCO_ROAD_VEHICLE_IDS = frozenset({2, 3, 5, 7})  # car, motorcycle, bus, truck


def _is_vehicle(cls_id: int, names: dict) -> bool:
    if cls_id in COCO_ROAD_VEHICLE_IDS:
        return True
    n = str(names.get(cls_id, "")).lower()
    return n in ("car", "motorcycle", "bus", "truck", "train")


def _speed_class_ok(profile: str, cls_id: int, names: dict) -> bool:
    if profile == "vehicle":
        return _is_vehicle(cls_id, names)
    return _is_person(cls_id, names)


def _format_pace(sec_per_km: float) -> str:
    """Format seconds per km as M:SS/km."""
    if sec_per_km <= 0 or sec_per_km > 7200:
        return "--:--/km"
    m = int(sec_per_km // 60)
    s = int(round(sec_per_km % 60))
    if s >= 60:
        m += 1
        s = 0
    return f"{m}:{s:02d}/km"


def _speed_readout_from_history(
    hist: deque,
    fps: float,
    meters_per_pixel: Optional[float],
    profile: str,
) -> Optional[str]:
    """Average speed over bbox-bottom-center history; units depend on profile and calibration."""
    if len(hist) < 2 or fps <= 0:
        return None
    items = list(hist)
    f0, x0, y0 = items[0]
    f1, x1, y1 = items[-1]
    df = float(f1 - f0)
    if df < 1.0:
        return None
    dist_px = float(np.hypot(x1 - x0, y1 - y0))
    dt = df / fps
    if dt <= 0:
        return None
    v_px_s = dist_px / dt
    if meters_per_pixel is not None and meters_per_pixel > 0:
        v_m_s = v_px_s * meters_per_pixel
        if profile == "vehicle":
            # Slightly higher floor than runner to suppress road / compression noise
            if v_m_s < 0.35:
                return "~0 km/h"
            kmh = min(v_m_s * 3.6, 280.0)
            return f"{kmh:.0f} km/h"
        if v_m_s < 0.12:
            return "Pace -- (idle)"
        sec_per_km = 1000.0 / v_m_s
        return f"Pace {_format_pace(sec_per_km)}"
    return f"{v_px_s:.1f} px/s"


def _draw_tag_below_center(
    img: np.ndarray,
    text: str,
    cx: int,
    y_below: int,
    color: tuple[int, int, int],
) -> None:
    """Small label centered under bbox bottom (pace / speed)."""
    font = cv2.FONT_HERSHEY_SIMPLEX
    scale = 0.48
    thick = 2
    (tw, th), _ = cv2.getTextSize(text, font, scale, thick)
    pad_x, pad_y = 8, 4
    x1 = max(int(cx - tw / 2 - pad_x), 0)
    y1 = max(y_below, 0)
    x2 = min(x1 + tw + pad_x * 2, img.shape[1] - 1)
    y2 = min(y1 + th + pad_y * 2, img.shape[0] - 1)
    overlay = img.copy()
    cv2.rectangle(overlay, (x1, y1), (x2, y2), (20, 20, 28), -1)
    cv2.addWeighted(overlay, 0.62, img, 0.38, 0, img)
    tx = x1 + pad_x
    ty = y1 + th + pad_y - 2
    cv2.putText(img, text, (tx, ty), font, scale, color, thick, cv2.LINE_AA)


def _draw_label(
    img: np.ndarray,
    text: str,
    x: int,
    y: int,
    color: tuple[int, int, int],
) -> None:
    font = cv2.FONT_HERSHEY_SIMPLEX
    (tw, th), baseline = cv2.getTextSize(text, font, 0.5, 2)
    y0 = max(y - 4, th + 6)
    overlay = img.copy()
    cv2.rectangle(overlay, (x, y0 - th - 8), (x + tw + 12, y0 + 4), (20, 20, 28), -1)
    cv2.addWeighted(overlay, 0.55, img, 0.45, 0, img)
    cv2.putText(img, text, (x + 6, y0 - 2), font, 0.5, color, 2, cv2.LINE_AA)


def annotate_frame(
    frame: np.ndarray,
    results,
    names: dict,
    palette: list[tuple[int, int, int]],
    pace_by_tid: Optional[dict[int, str]] = None,
) -> np.ndarray:
    """Draw boxes + labels; optional speed tag under bbox (no center-point trail lines)."""
    out = frame.copy()
    if results.boxes is None or len(results.boxes) == 0:
        return out

    boxes = results.boxes.xyxy.cpu().numpy()
    clss = results.boxes.cls.cpu().numpy().astype(int)
    confs = results.boxes.conf.cpu().numpy()
    ids = None
    if results.boxes.id is not None:
        ids = results.boxes.id.cpu().numpy().astype(int)

    for i, box in enumerate(boxes):
        x1, y1, x2, y2 = map(int, box)
        cls_id = int(clss[i])
        cf = float(confs[i])
        tid = int(ids[i]) if ids is not None else i
        color = palette[cls_id % len(palette)]
        name = names.get(cls_id, str(cls_id))
        label = f"{name} {cf:.2f}"
        if ids is not None:
            # Avoid Unicode middle dot: not in Hershey glyph set on many builds.
            label = f"{name} {cf:.2f} | ID {tid}"

        _draw_glow_box(out, x1, y1, x2, y2, color, 2)
        _draw_label(out, label, x1, max(y1 - 2, 0), color)
        if pace_by_tid and tid in pace_by_tid and pace_by_tid[tid]:
            bx = (x1 + x2) // 2
            _draw_tag_below_center(out, pace_by_tid[tid], bx, min(y2 + 4, out.shape[0] - 4), color)

    return out


def process_image(
    image_path: Path,
    out_dir: Path,
    conf: float = 0.25,
) -> Path:
    """Run detection on a single image; write annotated PNG next to job files."""
    model = load_model()
    names = model.names if isinstance(model.names, dict) else {i: str(v) for i, v in enumerate(model.names)}
    n_cls = len(names)
    palette = _neon_palette(max(n_cls, 8))

    results = model.predict(
        source=str(image_path),
        conf=conf,
        verbose=False,
    )[0]

    img = results.orig_img
    if img is None:
        img = cv2.imread(str(image_path))
    annotated = annotate_frame(img, results, names, palette)

    stem = image_path.stem
    out_path = out_dir / f"{stem}_yolo26.png"
    cv2.imwrite(str(out_path), annotated)
    return out_path


def process_video(
    video_path: Path,
    out_dir: Path,
    conf: float = 0.25,
    progress_callback: Optional[Callable[[int], None]] = None,
    *,
    speed_mode: bool = False,
    meters_per_pixel: Optional[float] = None,
    speed_profile: str = "runner",
) -> Path:
    """Frame-by-frame tracking + neon annotations; writes MP4 under out_dir.

    When ``speed_mode`` is True, estimates speed from bbox bottom-center motion over a
    short window (same proxy for runners and vehicles; not a replacement for fixed camera
    metrology).

    ``speed_profile``: ``"runner"`` = person only, calibrated text = pace min/km.
    ``"vehicle"`` = COCO road vehicles (car / motorcycle / bus / truck), calibrated = km/h.
    Without ``meters_per_pixel``, both show relative ``px/s``.
    """
    model = load_model()
    names = model.names if isinstance(model.names, dict) else {i: str(v) for i, v in enumerate(model.names)}
    n_cls = len(names)
    palette = _neon_palette(max(n_cls, 8))

    cap = cv2.VideoCapture(str(video_path))
    if not cap.isOpened():
        raise RuntimeError(f"Cannot open video: {video_path}")

    w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 0

    profile = (speed_profile or "runner").strip().lower()
    if profile not in ("runner", "vehicle"):
        profile = "runner"

    stem = video_path.stem
    suffix = "_yolo26_speed" if speed_mode else "_yolo26"
    out_path = out_dir / f"{stem}{suffix}.mp4"
    fourcc = cv2.VideoWriter_fourcc(*"mp4v")
    writer = cv2.VideoWriter(str(out_path), fourcc, fps, (w, h))
    if not writer.isOpened():
        cap.release()
        raise RuntimeError("VideoWriter failed to open — check codec support.")

    # (frame_idx, foot_x, foot_y) for speed targets (runner or vehicle profile)
    foot_history: dict[int, deque] = defaultdict(lambda: deque(maxlen=22))
    frame_idx = 0

    try:
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            # Do not pass classes=[0] here: non‑COCO / some Ultralytics builds can end up
            # with zero boxes; pace logic below already restricts to person only.
            results = model.track(
                frame,
                conf=conf,
                persist=True,
                verbose=False,
            )[0]

            pace_by_tid: Optional[dict[int, str]] = None
            if speed_mode and results.boxes is not None and len(results.boxes) and results.boxes.id is not None:
                pace_by_tid = {}
                boxes = results.boxes.xyxy.cpu().numpy()
                clss = results.boxes.cls.cpu().numpy().astype(int)
                tids = results.boxes.id.cpu().numpy().astype(int)
                for i, box in enumerate(boxes):
                    cls_id = int(clss[i])
                    if not _speed_class_ok(profile, cls_id, names):
                        continue
                    tid = int(tids[i])
                    x1, y1, x2, y2 = map(float, box)
                    fx = (x1 + x2) / 2.0
                    fy = y2
                    foot_history[tid].append((frame_idx, fx, fy))
                    readout = _speed_readout_from_history(
                        foot_history[tid], float(fps), meters_per_pixel, profile
                    )
                    if readout:
                        pace_by_tid[tid] = readout

            annotated = annotate_frame(
                frame,
                results,
                names,
                palette,
                pace_by_tid=pace_by_tid,
            )
            writer.write(annotated)
            frame_idx += 1
            if progress_callback and total > 0:
                progress_callback(min(99, int(100 * frame_idx / total)))
    finally:
        cap.release()
        writer.release()

    if progress_callback:
        progress_callback(100)
    return out_path
