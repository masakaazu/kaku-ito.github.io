"""
図解スライド（HTML）の出典を、各ページの下から最後の「出典」のページにまとめる。
使い方: python3 tools/slides/sources.py tools/slides/ccna-01.html [...]
  - 各ページの <div class="cite"> から資料のリンク（a.src）を集めて、ページの下からは消す
  - 前からある「出典」の見出しのページは消し、最後に「出典」の章扉と一覧（資料名と使ったページ）を作り直す
  - 「Claude が作成」などの作者の注記を消す
何度実行しても同じ結果になる（作った一覧のページから資料を読み戻す）。
"""
import html as H
import os
import re
import sys

PER_PAGE = 17
# 表紙の説明の「根拠にした …は」の部分（ファイル名の頭で選ぶ。ないものは CCNA と同じ）
LEGEND_WHO = {"lpic": "LPI の資料・man ページなど"}


def strip_claude(doc):
    # （…Claude…）のかっこ書きを消す
    doc = re.sub(r"（[^（）<>]*Claude[^（）<>]*）", "", doc)
    doc = re.sub(r"\([^()<>]*Claude[^()<>]*\)", "", doc)

    # 文字の中の Claude を含む文（。で区切る）を消す
    def fix_text(m):
        text = m.group(1)
        if "Claude" not in text:
            return m.group(0)
        parts = re.split(r"(?<=。)", text)
        kept = "".join(p for p in parts if "Claude" not in p)
        return ">" + kept + "<"

    doc = re.sub(r">([^<>]*)<", fix_text, doc)
    # 中身がなくなった（または「考え方を示した図」だけ残った）注記の要素を消す
    doc = re.sub(r"\n?[ \t]*<text[^>]*>\s*(考え方を示した図)?\s*</text>", "", doc)
    doc = re.sub(r"\n?[ \t]*<div class=\"(mini|cap)\"[^>]*>\s*</div>", "", doc)
    return doc


def main(path):
    doc = open(path, encoding="utf-8").read()
    head, sep, body = doc.partition("<body>")
    body, sep2, tail = body.rpartition("</body>")
    slides = re.findall(r"<section class=\"slide[^\"]*\".*?</section>", body, flags=re.S)

    entries = {}  # url -> [title, set(pages)]
    order = []

    def add(url, title, page):
        url = H.unescape(url)
        title = title.strip()
        # 「同『…』」は前の資料の名前を補う
        if title.startswith("同") and order:
            prev = entries[order[-1]][0]
            title = prev.split("「")[0] + title[1:]
        if url not in entries:
            entries[url] = [title, set()]
            order.append(url)
        if page:
            entries[url][1].add(page)

    kept = []
    for s in slides:
        # 前に作った一覧から読み戻す
        if 'data-gen="sources"' in s:
            for url, title, pages in re.findall(r'<li><a class="src" href="([^"]+)">(.*?)</a><span class="pg"[^>]*data-pages="([^"]*)"', s, flags=re.S):
                add(url, title, None)
                entries[H.unescape(url)][1].update(int(p) for p in pages.split(",") if p)
            continue
        h1 = re.search(r"<h1>(.*?)</h1>", s, flags=re.S)
        if h1 and re.match(r"\s*(出典|参考資料)", re.sub(r"<[^>]+>", "", h1.group(1))):
            # 手で書いた出典のページ：資料だけ拾ってページは捨てる
            for url, title in re.findall(r'<a class="src" href="([^"]+)">(.*?)</a>', s, flags=re.S):
                add(url, re.sub(r"<[^>]+>", "", title), None)
            continue
        kept.append(s)

    out = []
    for i, s in enumerate(kept, start=1):
        for cite in re.findall(r'<div class="cite">.*?</div>', s, flags=re.S):
            for url, title in re.findall(r'<a class="src" href="([^"]+)">(.*?)</a>', cite, flags=re.S):
                add(url, re.sub(r"<[^>]+>", "", title), i)
        s = re.sub(r'\n?[ \t]*<div class="cite">.*?</div>', "", s, flags=re.S)
        out.append(s)

    # 表紙の説明
    if out:
        who = LEGEND_WHO.get(os.path.basename(path).split("-")[0], "Cisco の資料・RFC など")
        out[0] = re.sub(r'<div class="refs-legend">.*?</div>',
                        f'<div class="refs-legend">根拠にした {who}は、最後の「出典」のページにまとめた（青い文字を押すと開く）</div>',
                        out[0], flags=re.S)

    deck = re.search(r"<title>(.*?)</title>", head).group(1).replace(" 図解", "")
    n = len(out)
    total_pages = (len(order) + PER_PAGE - 1) // PER_PAGE
    gen = []
    gen.append(f"""<section class="slide chapter" data-gen="sources">
  <div class="k">付録</div>
  <h1>出典</h1>
  <p>このスライドで根拠にした資料の一覧。右の数字は、その資料を使ったページ。</p>
  <div class="foot"><span>{deck}</span><span>出典</span></div>
</section>""")
    for k in range(total_pages):
        items = []
        for url in order[k * PER_PAGE:(k + 1) * PER_PAGE]:
            title, pages = entries[url]
            ps = sorted(pages)
            label = "p." + "・".join(str(p) for p in ps) if ps else ""
            items.append(f'    <li><a class="src" href="{H.escape(url, quote=True)}">{title}</a><span class="pg" data-pages="{",".join(map(str, ps))}">{label}</span></li>')
        start = k * PER_PAGE + 1
        gen.append(f"""<section class="slide" data-gen="sources">
  <h1>出典（{k + 1}/{total_pages}）</h1>
  <ol class="srcs" start="{start}">
{chr(10).join(items)}
  </ol>
</section>""")

    css = """<style>
/* 出典の一覧（tools/slides/sources.py が作る） */
ol.srcs { margin: 0; padding-left: 26px; font-size: 12.5px; line-height: 1.45; }
ol.srcs li { margin: 0 0 5px; }
ol.srcs a.src { color: var(--blue, #0071e3); text-decoration: none; }
ol.srcs .pg { color: #6e6e73; font-size: 11px; margin-left: 8px; }
</style>
"""
    if "ol.srcs" not in head:
        head = head.replace("</head>", css + "</head>")

    body = "\n\n" + "\n\n".join(out + gen) + "\n\n"
    doc = strip_claude(head + sep + body + sep2 + tail)
    open(path, "w", encoding="utf-8").write(doc)
    print(f"{path}: 本文 {n} 枚、資料 {len(order)} 件 → 出典 {total_pages + 1} 枚")


for p in sys.argv[1:]:
    main(p)
