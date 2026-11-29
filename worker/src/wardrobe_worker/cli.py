from __future__ import annotations

import argparse
import json
import sys
from dataclasses import asdict
from pathlib import Path

from .processor import CutoutMode, process_image


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="wardrobe-cutout",
        description="在 M3 Mac 本地提取服装并生成透明底和白底图片。",
    )
    parser.add_argument("source", type=Path, help="输入图片路径")
    parser.add_argument("output_dir", type=Path, help="输出目录")
    parser.add_argument(
        "--mode",
        choices=["auto", "standalone", "worn", "multi"],
        default="auto",
        help="auto 自动、standalone 单件、worn 穿着照、multi 多件点选",
    )
    parser.add_argument(
        "--point",
        nargs=2,
        metavar=("X", "Y"),
        type=int,
        help="多件衣物模式中，目标衣物上的点击坐标",
    )
    parser.add_argument(
        "--cloth-region",
        choices=["auto", "upper", "lower", "full"],
        default="auto",
        help="穿着照中要提取的区域：自动、上装、下装或连衣裙/连体",
    )
    parser.add_argument(
        "--model",
        help="开发调试用：覆盖默认 rembg 模型名称",
    )
    return parser


def main() -> None:
    args = build_parser().parse_args()
    point = tuple(args.point) if args.point else None

    try:
        result = process_image(
            args.source,
            args.output_dir,
            mode=args.mode,
            cloth_region=args.cloth_region,
            point=point,
            model_override=args.model,
        )
    except Exception as error:
        print(json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False))
        sys.exit(1)

    print(
        json.dumps(
            {"ok": True, "result": asdict(result)},
            ensure_ascii=False,
            indent=2,
        )
    )
