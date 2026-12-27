"""Run only the project's checked-in teaching examples, never course drafts.

Optional instructor QA. Requires local Python, pandas and matplotlib.
All generated work is kept in a temporary directory.
"""
import csv
import json
import os
from collections import Counter
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path
import shutil
import sqlite3
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[2] / "content" / "courses"
ORDERS = ROOT / "python-orders"
LIBRARY = ROOT / "library-joins"


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def table(path):
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


def reconcile():
    source = table(ORDERS / "orders.csv")
    assert len(source) == 18
    unique = {row["order_id"]: row for row in source}
    assert len(unique) == 17
    assert all(row == unique[row["order_id"]] for row in source)
    by_region, by_week, big = Counter(), Counter(), 0
    expected = []
    for order in unique.values():
        if order["status"] != "paid" or not order["amount"]:
            continue
        cents = int(Decimal(order["amount"]) * 100)
        when = date.fromisoformat(order["order_date"])
        by_region[order["region"] or "Unknown"] += cents
        by_week[(when - timedelta(days=when.weekday())).isoformat()] += cents
        big += cents > 10000
        expected.append({k: order[k] for k in ("order_id", "order_date", "region")}
                        | {"amount_cents": str(cents)})
    assert len(expected) == 13 and big == 5
    assert by_region == {"East": 49000, "South": 30000, "West": 29000, "Unknown": 7000}
    assert by_week == {"2026-03-02": 66000, "2026-03-09": 49000}
    assert expected == table(ORDERS / "valid-orders.csv")
    return expected


def run_python(expected):
    manifest = read(ORDERS / "manifest.json")
    lessons = [read(ORDERS / (n + ".json")) for n in manifest["lessons"]]
    assert len(lessons) == 12
    assert [sum(l["minutes"] for l in lessons if l["week"] == w)
            for w in range(1, 5)] == [90] * 4
    assert len({q["prompt"] for l in lessons for q in l["questions"]}) == 24
    code = "\n\n".join(lesson["example"] for lesson in lessons)
    # Reproduce both ways: a student using the reference extract, then one
    # producing the final submission from the raw file alone.
    for use_reference in (True, False):
        with tempfile.TemporaryDirectory(prefix="skill-course-") as folder:
            run = Path(folder)
            shutil.copyfile(ORDERS / "orders.csv", run / "orders.csv")
            if use_reference:
                shutil.copyfile(ORDERS / "valid-orders.csv", run / "valid-orders.csv")
            script = run / "analysis.py"
            script.write_text(code if use_reference else code.replace(
                "valid-orders.csv", "my-valid.csv"), encoding="utf-8")
            result = subprocess.run([sys.executable, str(script)], cwd=run,
                                    env={**os.environ, "MPLBACKEND": "Agg",
                                         "MPLCONFIGDIR": str(run), "PYTHONUTF8": "1"},
                                    check=True, capture_output=True, encoding="utf-8", timeout=90)
            assert "Checks passed" in result.stdout
            assert "13 5" in result.stdout
            assert "-170.00 CNY (-25.8%)" in result.stdout
            assert table(run / "my-valid.csv") == expected
            assert (run / "regions.png").read_bytes().startswith(b"\x89PNG")
            print("PASS orders", "reference" if use_reference else "raw only",
                  "13 rows, 5 above threshold, 1150 CNY, two weeks, plotted")


def run_sql():
    db = sqlite3.connect(":memory:")
    try:
        db.executescript((LIBRARY / "library.sql").read_text(encoding="utf-8"))
        lesson = read(LIBRARY / "01.json")
        actual = db.execute(lesson["example"]).fetchall()
        assert len(actual) == 3
        assert "\n".join(" | ".join(map(str, r)) for r in actual) == lesson["output"]
        assert len({r[2] for r in actual}) == 2
        count, joins = lesson["questions"]
        assert count["options"][count["correctOptionIndex"]] == f"{len(actual)} 行"
        assert {r[0] for r in actual} == {1, 2, 3}
        valid_options = []
        for index, condition in enumerate(joins["options"]):
            rows = db.execute("SELECT l.id, r.name, b.title FROM loans l, readers r, books b "
                              "WHERE " + condition + " ORDER BY l.id").fetchall()
            if rows == actual:
                valid_options.append(index)
        assert valid_options == [joins["correctOptionIndex"]]
        print("PASS SQLite, three rows and both answer keys verified")
    finally:
        db.close()


if __name__ == "__main__":
    if not __debug__:
        sys.exit("Run without -O to enable assertions.")
    run_python(reconcile())
    run_sql()
