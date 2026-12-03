"""Package only static website files and a standard-library local preview runner."""
from pathlib import Path
import re
import zipfile

site = Path(__file__).resolve().parents[1]
target = site.parent / "sight-rlt-local-preview.zip"
files = [site / p for p in ["index.html", "styles.css", "app.js", "preview.py", ".nojekyll",
                           "data/results.json", "data/videos.json", "data/all-eval.json"]]
files += sorted(p for p in (site / "assets").rglob("*") if p.is_file())
assert not any(p.suffix.lower() == ".pdf" for p in files), "Do not package the private manuscript."
included = {str(p.relative_to(site)) for p in files}
for link in re.findall(r'(?:href|src)="([^"]+)"', (site / "index.html").read_text()):
    if not link.startswith(("#", "http:", "https:", "data:")):
        assert link.split("#")[0].split("?")[0] in included, link
instructions = """Sight-RLT 本机预览（无需上传）

1. 将压缩包下载到自己的电脑，并完整解压。
2. 在解压后的 sight-rlt 文件夹中打开终端。
3. 需要已安装 Python 3。在 Mac / Linux 上运行：
       python3 preview.py
   在 Windows 上运行：
       py -3 preview.py
4. 浏览器会自动打开 http://127.0.0.1:8765/ 。也可手动输入这个地址。
5. 保持终端运行。结束预览按 Ctrl+C。

如果端口占用，可加参数 --port 8766，并访问 http://127.0.0.1:8766/ 。
不要直接双击 index.html：浏览器的本地文件限制会导致 JSON 表格无法加载。

网站文件和预览服务均在你自己的电脑上；服务仅绑定 127.0.0.1，
没有上传、发布或使用第三方托管。Python 预览脚本只使用标准库。
包内仅包含网页前端、展示图片和视频、结果 JSON 和预览脚本；
不包含论文全文、研究训练/推理代码或模型权重。

本包是打包时的网页快照。之后在服务器修改页面，需要重新打包下载，
或者通过 SSH 端口转发查看服务器上的实时版本。
"""
with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
    for p in files:
        z.write(p, "sight-rlt/" + str(p.relative_to(site)))
    z.writestr("sight-rlt/本地预览说明.txt", instructions)
with zipfile.ZipFile(target) as z:
    assert z.testzip() is None
print(f"{target}\n{len(files) + 1} files; {target.stat().st_size / 1024 / 1024:.2f} MiB")
