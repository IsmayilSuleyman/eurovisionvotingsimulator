#!/usr/bin/env python3
"""Bundle index.html + styles.css + app.js + fonts into one self-contained HTML file.

Usage: python3 tools/build_single_file.py [output.html]   (default: dist/douze-points.html)
"""
import base64
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent


def inline_fonts(css: str) -> str:
    def repl(m: re.Match) -> str:
        data = (ROOT / m.group(1)).read_bytes()
        return f'url("data:font/woff2;base64,{base64.b64encode(data).decode()}")'

    return re.sub(r'url\("(fonts/[^"]+\.woff2)"\)', repl, css)


def main() -> None:
    out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "dist" / "douze-points.html"
    html = (ROOT / "index.html").read_text()
    css = inline_fonts((ROOT / "styles.css").read_text())
    js = (ROOT / "app.js").read_text()

    html = html.replace('<link rel="stylesheet" href="styles.css" />', f"<style>\n{css}\n</style>")
    html = html.replace('<script src="app.js"></script>', f"<script>\n{js}\n</script>")
    if "styles.css" in html or 'src="app.js"' in html:
        sys.exit("build failed: asset tags not found in index.html")

    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html)
    print(f"wrote {out} ({len(html) // 1024} KB)")


if __name__ == "__main__":
    main()
