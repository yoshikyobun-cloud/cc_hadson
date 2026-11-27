"""日本食品標準成分表（八訂）増補2023年 の 11 Excel を SQLite に変換する。

使い方:
  python scripts/build_foods_db.py data/raw data/curated/weight_change.csv public/foods.sqlite

- 本表(_02) の数値は foods テーブルの列として格納（計算用）
- 全 11 ファイルの値（元表記: Tr, (0), (12.3), - 等）は detail テーブルに JSON で格納（詳細表示用）
- 食品名から「ベース名」と「調理法」を分離し、調理法バリアントの検索に使う
"""
from __future__ import annotations

import csv
import json
import re
import sqlite3
import sys
from datetime import datetime, timezone
from pathlib import Path

import openpyxl

PREFIX = "20260327-mxt_kagsei-mext-000029402_"
TABLES = {
    "02": ("main", "本表"),
    "04": ("aa1", "アミノ酸成分表 第1表 可食部100g当たり"),
    "05": ("aa2", "アミノ酸成分表 第2表 基準窒素1g当たり"),
    "06": ("aa3", "アミノ酸成分表 第3表 アミノ酸組成によるたんぱく質1g当たり"),
    "07": ("aa4", "アミノ酸成分表 第4表 基準窒素によるたんぱく質1g当たり"),
    "09": ("fa1", "脂肪酸成分表 第1表 可食部100g当たり"),
    "10": ("fa2", "脂肪酸成分表 第2表 脂肪酸100g当たり"),
    "11": ("fa3", "脂肪酸成分表 第3表 脂質1g当たり"),
    "13": ("ch1", "炭水化物成分表 本表 利用可能炭水化物及び糖アルコール"),
    "14": ("ch2", "炭水化物成分表 別表1 食物繊維"),
    "15": ("ch3", "炭水化物成分表 別表2 有機酸"),
}

# 食品名末尾の調理法トークン（名前の最後の語がこれなら調理法として分離）
METHOD_TOKENS = [
    "生", "乾", "ゆで", "水煮", "焼き", "油いため", "ソテー", "蒸し", "電子レンジ調理",
    "素揚げ", "から揚げ", "揚げ", "天ぷら", "フライ", "水戻し", "めし", "炊き",
]
GROUP_NAMES = {
    "01": "穀類", "02": "いも及びでん粉類", "03": "砂糖及び甘味類", "04": "豆類", "05": "種実類",
    "06": "野菜類", "07": "果実類", "08": "きのこ類", "09": "藻類", "10": "魚介類", "11": "肉類",
    "12": "卵類", "13": "乳類", "14": "油脂類", "15": "菓子類", "16": "し好飲料類",
    "17": "調味料及び香辛料類", "18": "調理済み流通食品類",
}
# 計算に使う本表の成分（識別子 -> 列名）
MAIN_COLUMNS = None  # 実行時に本表の識別子行から決定

UNIT_WORDS = {"kJ", "kcal", "mg", "μg", "g", "%"}
WS = re.compile(r"[\s　]+")


def sanitize(comp: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "_", comp.strip())


def parse_value(v):
    """元表記 -> 数値 (None は欠測)"""
    if v is None:
        return None
    if isinstance(v, (int, float)):
        return float(v)
    s = str(v).strip()
    if s in ("", "-", "*", "†"):
        return None
    s = s.strip("()")
    if s in ("Tr", "0"):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return None


def clean_label(s) -> str:
    if s is None:
        return ""
    return WS.sub("", str(s)).replace("|", "-").strip()


def split_name(name: str) -> tuple[str, str]:
    """食品名 -> (base, method)。method が無ければ '' 。"""
    tokens = [t for t in WS.split(name) if t]
    # 米: ［水稲穀粒］/［水稲めし］ → base 共通化
    joined = "　".join(tokens)
    for paddy in ("水稲", "陸稲"):
        if f"［{paddy}めし］" in joined:
            return joined.replace(f"［{paddy}めし］", f"［{paddy}］"), "めし"
        if f"［{paddy}穀粒］" in joined:
            return joined.replace(f"［{paddy}穀粒］", f"［{paddy}］"), "生"
    if tokens and tokens[-1] in METHOD_TOKENS:
        return "　".join(tokens[:-1]), tokens[-1]
    return joined, ""


def find_id_row(rows):
    for i, r in enumerate(rows):
        if r and any(isinstance(c, str) and c.strip() == "成分識別子" for c in r):
            return i
    raise RuntimeError("成分識別子 row not found")


def read_table(path: Path):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    ws = wb.worksheets[0]  # 表全体
    rows = [list(r) for r in ws.iter_rows(values_only=True)]
    idr = find_id_row(rows)
    ids = rows[idr]
    id_col = next(i for i, c in enumerate(ids) if isinstance(c, str) and c.strip() == "成分識別子")
    comps = []  # (col, comp, label, unit)
    # 単位行: 識別子行の前後で「単位」を含む行
    unit_row = None
    unit_idx = -1
    for j in (idr + 1, idr - 1):
        if 0 <= j < len(rows) and any(isinstance(c, str) and "単" in c and "位" in c for c in rows[j][: id_col + 1]):
            unit_row = rows[j]
            unit_idx = j
    last_unit = ""
    for col in range(id_col + 1, len(ids)):
        cid = ids[col]
        u = clean_label(unit_row[col]) if unit_row and col < len(unit_row) else ""
        if u:
            last_unit = u.strip("()…").replace("…", "")
        if not cid or not str(cid).strip():
            continue
        label = ""
        for k in range(idr - 1, 0, -1):
            if k == unit_idx:
                continue
            cell = rows[k][col] if col < len(rows[k]) else None
            if cell is not None and clean_label(cell) and not clean_label(cell).startswith("("):
                if ("単" in clean_label(cell) and "位" in clean_label(cell)) or clean_label(cell) in UNIT_WORDS:
                    continue
                label = clean_label(cell)
                break
        comps.append((col, str(cid).strip(), label, last_unit))
    data = []
    for r in rows[idr + 1 :]:
        if len(r) < 4 or r[1] is None:
            continue
        code = str(r[1]).strip()
        if not re.fullmatch(r"\d{5}", code):
            continue
        data.append(r)
    return comps, data


def main(raw_dir: str, wcr_csv: str, out: str) -> None:
    raw = Path(raw_dir)
    outp = Path(out)
    detp = outp.with_name(outp.stem + "-detail" + outp.suffix)
    outp.parent.mkdir(parents=True, exist_ok=True)
    for p in (outp, detp):
        if p.exists():
            p.unlink()
    db = sqlite3.connect(outp)
    ddb = sqlite3.connect(detp)
    ddb.execute("CREATE TABLE detail(code TEXT, tbl TEXT, data TEXT, PRIMARY KEY(code, tbl)) WITHOUT ROWID")
    db.executescript(
        """
        CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE groups(code TEXT PRIMARY KEY, name TEXT);
        CREATE TABLE components(tbl TEXT, comp TEXT, col TEXT, label TEXT, unit TEXT, ord INTEGER, PRIMARY KEY(tbl, comp));
        CREATE TABLE tables(tbl TEXT PRIMARY KEY, title TEXT);
        """
    )
    db.executemany("INSERT INTO groups VALUES(?,?)", GROUP_NAMES.items())

    wcr = {}
    with open(wcr_csv, encoding="utf-8") as f:
        for row in csv.DictReader(f):
            wcr[row["code"]] = (float(row["rate"]), int(row["incl_batter"]))

    counts = {}
    for key, (tbl, title) in TABLES.items():
        path = raw / f"{PREFIX}{key}.xlsx"
        comps, data = read_table(path)
        db.execute("INSERT INTO tables VALUES(?,?)", (tbl, title))
        seen = set()
        uniq = []
        for col, comp, label, unit in comps:
            if comp in seen:
                continue
            seen.add(comp)
            uniq.append((col, comp, label, unit))
        db.executemany(
            "INSERT INTO components VALUES(?,?,?,?,?,?)",
            [(tbl, comp, sanitize(comp), label, unit, i) for i, (col, comp, label, unit) in enumerate(uniq)],
        )
        if tbl == "main":
            cols = [sanitize(c) for _, c, _, _ in uniq]
            db.execute(
                "CREATE TABLE foods(code TEXT PRIMARY KEY, grp TEXT, idx TEXT, name TEXT, base TEXT, method TEXT,"
                " wcr REAL, wcr_batter INTEGER, note TEXT, "
                + ", ".join(f'"{c}" REAL' for c in cols)
                + ")"
            )
            for r in data:
                code = str(r[1]).strip()
                name = WS.sub("　", str(r[3]).strip())
                base, method = split_name(name)
                rate = wcr.get(code)
                note = r[61] if len(r) > 61 and r[61] else None
                vals = [parse_value(r[col]) for col, _, _, _ in uniq]
                db.execute(
                    "INSERT INTO foods VALUES(" + ",".join(["?"] * (9 + len(cols))) + ")",
                    [code, str(r[0]).strip().zfill(2), str(r[2]).strip() if r[2] else None, name, base, method,
                     rate[0] if rate else None, rate[1] if rate else None, str(note).strip() if note else None, *vals],
                )
        for r in data:
            code = str(r[1]).strip()
            d = {}
            for col, comp, _, _ in uniq:
                v = r[col] if col < len(r) else None
                if v is None or (isinstance(v, str) and v.strip() == ""):
                    continue
                d[comp] = v if isinstance(v, str) else (int(v) if float(v).is_integer() else v)
            ddb.execute("INSERT OR REPLACE INTO detail VALUES(?,?,?)", (code, tbl, json.dumps(d, ensure_ascii=False, separators=(",", ":"))))
        counts[tbl] = len(data)

    db.execute("CREATE INDEX foods_base ON foods(base)")
    # 検証
    n = counts["main"]
    if n < 2400:
        raise SystemExit(f"本表の食品数が少なすぎます: {n}")
    for col in ("ENERC_KCAL", "PROT_", "FAT_", "CHOCDF_", "FIB_", "NACL_EQ", "CA", "FE", "REFUSE"):
        if not db.execute(f"SELECT 1 FROM pragma_table_info('foods') WHERE name=?", (col,)).fetchone():
            raise SystemExit(f"必須成分列がありません: {col}")
    matched = db.execute("SELECT count(*) FROM foods WHERE wcr IS NOT NULL").fetchone()[0]
    db.executemany(
        "INSERT INTO meta VALUES(?,?)",
        [
            ("source", "日本食品標準成分表（八訂）増補2023年（文部科学省）"),
            ("source_url", "https://www.mext.go.jp/a_menu/syokuhinseibun/mext_00001.html"),
            ("data_updated", "2026-03-27"),
            ("built_at", datetime.now(timezone.utc).isoformat(timespec="seconds")),
            ("version", "2023.20260327.1"),
            ("counts", json.dumps(counts)),
        ],
    )
    db.commit()
    db.execute("VACUUM")
    db.close()
    ddb.commit()
    ddb.execute("VACUUM")
    ddb.close()
    print(f"detail -> {detp} ({detp.stat().st_size/1e6:.1f} MB)")
    print(f"foods={n} wcr_matched={matched} tables={counts} -> {outp} ({outp.stat().st_size/1e6:.1f} MB)")


if __name__ == "__main__":
    main(*sys.argv[1:4])
