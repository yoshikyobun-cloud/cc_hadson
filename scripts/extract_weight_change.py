"""成分表本書PDFの「表12 調理方法の概要および重量変化率表」から重量変化率を抽出し CSV に出力する。

使い方: python scripts/extract_weight_change.py data/raw/mext_main_book.pdf data/curated/weight_change.csv
要: poppler-utils (pdftotext)
"""
import csv
import re
import subprocess
import sys


def main(pdf: str, out: str) -> None:
    text = subprocess.run(["pdftotext", "-layout", pdf, "-"], check=True, capture_output=True, text=True).stdout
    lines = text.split("\n")
    start = next(i for i, l in enumerate(lines) if re.match(r"^\f?表12\s*調理方法の概要", l))
    end = next(i for i in range(start, len(lines)) if re.match(r"^\f?\s*表13\s", lines[i]))
    rows = {}
    pat = re.compile(r"^\s*(\d{5})\s+(\S+).*?\s(\(?\d+(?:\.\d+)?\)?)\s*$")
    for l in lines[start:end]:
        m = pat.match(l)
        if not m:
            continue
        code, _, rate = m.groups()
        paren = rate.startswith("(")
        rows[code] = (float(rate.strip("()")), 1 if paren else 0)
    with open(out, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["code", "rate", "incl_batter"])
        for code in sorted(rows):
            w.writerow([code, rows[code][0], rows[code][1]])
    print(f"{len(rows)} rows -> {out}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
