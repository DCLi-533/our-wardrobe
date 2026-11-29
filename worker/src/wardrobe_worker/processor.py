from __future__ import annotations

import json
import os
import sys
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Literal

import numpy as np
from PIL import Image, ImageChops, ImageOps
from rembg import new_session, remove
from scipy import ndimage

CutoutMode = Literal["auto", "standalone", "worn", "multi"]
ClothRegion = Literal["auto", "upper", "lower", "full"]

MODEL_BY_MODE: dict[CutoutMode, str] = {
    "auto": "u2net_cloth_seg",
    "standalone": "u2net_cloth_seg",
    "worn": "u2net_cloth_seg",
    "multi": "u2net_cloth_seg",
}


@dataclass(frozen=True)
class CutoutResult:
    mode: CutoutMode
    model: str
    cloth_region: ClothRegion
    source: str
    transparent: str
    white: str
    width: int
    height: int
    elapsed_seconds: float
    ai_completed_regions: bool


def configure_model_cache(worker_root: Path) -> Path:
    model_dir = worker_root / ".models"
    model_dir.mkdir(parents=True, exist_ok=True)
    os.environ.setdefault("U2NET_HOME", str(model_dir))
    return model_dir


def find_worker_root() -> Path:
    configured = os.getenv("WARDROBE_WORKER_HOME")
    if configured:
        return Path(configured).expanduser().resolve()

    environment_parent = Path(sys.prefix).resolve().parent
    if (environment_parent / "pyproject.toml").is_file():
        return environment_parent
    return Path.cwd().resolve()


def _crop_to_alpha(image: Image.Image, padding_ratio: float = 0.06) -> Image.Image:
    rgba = image.convert("RGBA")
    alpha = rgba.getchannel("A")
    bbox = alpha.getbbox()
    if bbox is None:
        raise ValueError("没有识别到可以提取的服装，请换一张更清晰的图片")

    left, top, right, bottom = bbox
    object_width = max(1, right - left)
    object_height = max(1, bottom - top)
    pad = round(max(object_width, object_height) * padding_ratio)
    padded_box = (
        max(0, left - pad),
        max(0, top - pad),
        min(rgba.width, right + pad),
        min(rgba.height, bottom + pad),
    )
    return rgba.crop(padded_box)


def _standardize_transparent(
    cutout: Image.Image,
    canvas_size: tuple[int, int] = (1200, 1600),
    margin_ratio: float = 0.1,
) -> Image.Image:
    subject = _crop_to_alpha(cutout)
    canvas_width, canvas_height = canvas_size
    max_width = round(canvas_width * (1 - margin_ratio * 2))
    max_height = round(canvas_height * (1 - margin_ratio * 2))
    scale = min(max_width / subject.width, max_height / subject.height, 1.0)
    target_size = (
        max(1, round(subject.width * scale)),
        max(1, round(subject.height * scale)),
    )

    if target_size != subject.size:
        subject = subject.resize(target_size, Image.Resampling.LANCZOS)

    canvas = Image.new("RGBA", canvas_size, (255, 255, 255, 0))
    position = (
        (canvas_width - subject.width) // 2,
        (canvas_height - subject.height) // 2,
    )
    canvas.alpha_composite(subject, position)
    return canvas


def _white_background(transparent: Image.Image) -> Image.Image:
    white = Image.new("RGB", transparent.size, (255, 255, 255))
    white.paste(transparent, mask=transparent.getchannel("A"))
    return white


def _clothing_cutout(
    source: Image.Image,
    session: object,
    cloth_region: ClothRegion,
    point: tuple[int, int] | None = None,
) -> Image.Image:
    predict_options: dict[str, str] = {}
    if cloth_region != "auto":
        predict_options["cloth_category"] = cloth_region

    masks = session.predict(source, **predict_options)  # type: ignore[attr-defined]
    if not masks:
        raise ValueError("没有识别到服装，请尝试点选模式或换一张更清晰的照片")

    combined = Image.new("L", source.size, 0)
    for mask in masks:
        combined = ImageChops.lighter(combined, mask.convert("L"))

    mask_array = np.asarray(combined)
    components, count = ndimage.label(mask_array > 32)
    if count == 0:
        raise ValueError("没有识别到服装，请尝试点选模式或换一张更清晰的照片")

    if point is not None:
        x = min(max(point[0], 0), source.width - 1)
        y = min(max(point[1], 0), source.height - 1)
        selected_label = int(components[y, x])
        if selected_label == 0:
            foreground = np.argwhere(components > 0)
            distances = (foreground[:, 1] - x) ** 2 + (foreground[:, 0] - y) ** 2
            nearest_y, nearest_x = foreground[int(np.argmin(distances))]
            selected_label = int(components[nearest_y, nearest_x])
    else:
        sizes = np.bincount(components.ravel())
        sizes[0] = 0
        selected_label = int(np.argmax(sizes))

    selected = components == selected_label
    row_widths = selected.sum(axis=1)
    substantial_rows = np.where(
        row_widths >= max(8, round(float(row_widths.max()) * 0.22))
    )[0]
    if substantial_rows.size:
        last_body_row = int(substantial_rows[-1])
        tail = selected[last_body_row + 1 :, :]
        if tail.size and int(tail.sum()) < int(selected.sum() * 0.04):
            selected[last_body_row + 1 :, :] = False

    selected_alpha = np.where(selected, mask_array, 0).astype(np.uint8)
    combined = Image.fromarray(selected_alpha)

    cutout = source.copy()
    cutout.putalpha(combined)
    return cutout


def process_image(
    source_path: Path,
    output_dir: Path,
    *,
    mode: CutoutMode = "auto",
    cloth_region: ClothRegion = "auto",
    point: tuple[int, int] | None = None,
    model_override: str | None = None,
) -> CutoutResult:
    started_at = time.perf_counter()
    source_path = source_path.expanduser().resolve()
    output_dir = output_dir.expanduser().resolve()
    output_dir.mkdir(parents=True, exist_ok=True)

    if not source_path.is_file():
        raise FileNotFoundError(f"找不到输入图片：{source_path}")
    if mode not in MODEL_BY_MODE:
        raise ValueError(f"不支持的处理模式：{mode}")
    if cloth_region not in {"auto", "upper", "lower", "full"}:
        raise ValueError(f"不支持的服装区域：{cloth_region}")
    if mode == "multi" and point is None:
        raise ValueError("多件衣物模式需要提供目标点坐标")

    worker_root = find_worker_root()
    configure_model_cache(worker_root)

    model_name = model_override or MODEL_BY_MODE[mode]
    session = new_session(model_name)
    source = ImageOps.exif_transpose(Image.open(source_path)).convert("RGBA")

    remove_options: dict[str, object] = {
        "session": session,
        "post_process_mask": True,
    }
    if mode == "multi" and point is not None:
        remove_options["sam_prompt"] = [
            {"type": "point", "data": [point[0], point[1]], "label": 1}
        ]
    if mode == "worn":
        remove_options["cloth_category"] = (
            cloth_region if cloth_region != "auto" else "upper"
        )

    if model_name == "u2net_cloth_seg":
        cutout = _clothing_cutout(
            source,
            session,
            cloth_region,
            point if mode == "multi" else None,
        )
    else:
        cutout = remove(source, **remove_options)
    if not isinstance(cutout, Image.Image):
        raise TypeError("抠图模型返回了无法识别的结果")

    transparent = _standardize_transparent(cutout)
    white = _white_background(transparent)

    stem = source_path.stem
    transparent_path = output_dir / f"{stem}-transparent.png"
    white_path = output_dir / f"{stem}-white.jpg"
    manifest_path = output_dir / f"{stem}-result.json"

    transparent.save(transparent_path, "PNG", optimize=True)
    white.save(white_path, "JPEG", quality=94, subsampling=0)

    result = CutoutResult(
        mode=mode,
        model=model_name,
        cloth_region=cloth_region,
        source=str(source_path),
        transparent=str(transparent_path),
        white=str(white_path),
        width=transparent.width,
        height=transparent.height,
        elapsed_seconds=round(time.perf_counter() - started_at, 3),
        ai_completed_regions=False,
    )
    manifest_path.write_text(
        json.dumps(asdict(result), ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return result
