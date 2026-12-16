# -*- coding: utf-8 -*-
"""把 src/ 下的页面、样式、数据和脚本打包成一个可离线双击的 HTML。"""
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'src'
OUT = ROOT / 'index.html'


def read(path: Path) -> str:
    text = path.read_text(encoding='utf-8')
    if '</script>' in text.lower() and path.suffix == '.js':
        # 代码中直接出现 </script> 会提前结束内联脚本
        text = re.sub(r'</script>', '<\\/script>', text, flags=re.I)
    return text


def main() -> int:
    html = (SRC / 'index.html').read_text(encoding='utf-8')
    css = (SRC / 'style.css').read_text(encoding='utf-8')

    link_tag = '<link rel="stylesheet" href="style.css">'
    if link_tag not in html:
        print('未找到 style.css 链接', file=sys.stderr)
        return 1
    html = html.replace(link_tag, '<style>\n' + css + '\n</style>')

    def script_repl(match: re.Match) -> str:
        rel = match.group(1)
        js = read(SRC / rel)
        return '<script>\n' + js + '\n</script>'

    html = re.sub(r'<script\s+src="([^"]+)"\s*></script>', script_repl, html)

    if re.search(r'<script\s+src=', html):
        print('仍有未内联的外部脚本', file=sys.stderr)
        return 1
    if '<link rel="stylesheet"' in html:
        print('仍有未内联的外部样式', file=sys.stderr)
        return 1

    with OUT.open('w', encoding='utf-8', newline='\n') as fh:
        fh.write(html.replace('\r\n', '\n'))
    print('已生成:', OUT)
    print('大小: %.1f KB' % (OUT.stat().st_size / 1024))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
