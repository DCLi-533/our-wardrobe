# M3 本地服装抠图处理器

该处理器只在自己的 Mac 上运行，不调用收费接口。它会保留输入原图，并输出：

- `*-transparent.png`：透明底 PNG
- `*-white.jpg`：1200×1600 白底图
- `*-result.json`：处理模型、耗时和输出路径

## 安装

```bash
uv sync --python 3.12 --no-editable
```

## 使用

```bash
./.venv/bin/wardrobe-cutout input.jpg output/
./.venv/bin/wardrobe-cutout input.jpg output/ --mode standalone
./.venv/bin/wardrobe-cutout person.jpg output/ --mode worn
./.venv/bin/wardrobe-cutout person.jpg output/ --mode worn --cloth-region upper
./.venv/bin/wardrobe-cutout many.jpg output/ --mode multi --point 420 680
```

模型首次运行会下载到 `worker/.models`。基础框架使用 MIT 许可的
[`rembg`](https://github.com/danielgatis/rembg)。不同模型的训练数据和权重许可应在
每次升级时单独复核；不会使用需要付费授权的 BRIA 模型。

多件点选会先识别画面中的服装区域，再保留点击位置所在或距离最近的衣物，
因此不需要额外下载一个大型点选模型。
