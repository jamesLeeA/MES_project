#!/usr/bin/env python3
"""파트별 운영명세서(SPEC-*.md)의 '## 14. DDL' 절에 있는 ```sql 블록을
파트 실행 순서대로 모아 docs/dev/schema.sql 을 만든다.

사용: python3 docs/tools/build_schema.py
"""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ORDER = [
    ("PLT", "SPEC-PLT_플랫폼공통.md"),
    ("MD", "SPEC-MD_기준정보.md"),
    ("UNIT", "SPEC-UNIT_단위.md"),
    ("LOT", "SPEC-LOT_LOT추적.md"),
    ("INV", "SPEC-INV_재고출하.md"),
    ("WO", "SPEC-WO_작업지시.md"),
    ("PRD", "SPEC-PRD_생산실적.md"),
    ("QC", "SPEC-QC_품질검사.md"),
    ("IF", "SPEC-IF_연동출력.md"),
]


def ddl_section(text: str) -> str:
    m = re.search(r"^## 14\.[^\n]*\n(.*?)(?=^## 15\.)", text, re.S | re.M)
    if not m:
        raise SystemExit("DDL section (## 14.) not found")
    return m.group(1)


def main() -> None:
    out = [
        "-- MES Core 전체 스키마 (MariaDB 10.11, utf8mb4)",
        "-- 자동 생성: docs/tools/build_schema.py — 직접 고치지 말고 각 SPEC 문서의 §14 DDL을 고친 뒤 다시 생성",
        "-- 실행: mariadb --default-character-set=utf8mb4 <DB> < schema.sql  (트리거·프로시저가 DELIMITER 를 쓰므로 mariadb 클라이언트로 실행)",
        "-- 사전 조건: 서버 문자 집합 utf8mb4, default_time_zone='+00:00' (docs/06_환경설정/mariadb-i18n.cnf)",
        "SET NAMES utf8mb4;",
        "",
    ]
    for part, fname in ORDER:
        text = (ROOT / "05_파트명세" / fname).read_text(encoding="utf-8")
        blocks = re.findall(r"```sql\n(.*?)```", ddl_section(text), re.S)
        out.append(f"-- {'=' * 70}\n-- {part}  ({fname})\n-- {'=' * 70}")
        out.extend(b.rstrip() + "\n" for b in blocks)
    target = ROOT / "dev" / "schema.sql"
    target.write_text("\n".join(out), encoding="utf-8")
    print(f"wrote {target} ({sum(1 for _ in target.open(encoding='utf-8'))} lines)")


if __name__ == "__main__":
    main()
