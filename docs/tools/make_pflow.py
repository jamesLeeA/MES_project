#!/usr/bin/env python3
"""04 파트별 처리흐름도 덱 본문(decks/pflow.js)을 만든다.
- decks/pflow_template.js 의 /*HAND*/ 자리에, 이전 처리흐름도(build_process_deck.js)의
  손으로 그린 슬라이드 블록을 파트별 함수로 감싸 넣는다.
사용: python3 docs/tools/make_pflow.py
"""
import re
from pathlib import Path

T = Path(__file__).resolve().parent
src = (T / "build_process_deck.js").read_text(encoding="utf-8")

# 블록 marker -> (파트, 새 제목, 본문 치환 목록)
BLOCKS = [
    ("// Plain common principles", "PLT", None, [("부록 A1~A4에 개발자용 상세가 있습니다", "이어지는 PLT 슬라이드에 개발자용 상세가 있습니다"), ("문서 끝 '부록'에 있습니다", "이어지는 슬라이드에 있습니다")]),
    ("// 4. Modules", "PLT", "모듈 구성과 호출 방향", []),
    ("// 5. Pipeline", "PLT", "공통 요청 처리 파이프라인 (모든 쓰기 기능)", []),
    ("// 6. Concurrency sequence", "PLT", "동시성 제어와 재전송 처리 (시퀀스)", []),
    ("// 7. Outbox", "PLT", "이벤트 발행 흐름 (Outbox)", []),
    ("// 20. Quantity pipeline", "UNIT", None, []),
    ("// 21. Conversion resolution", "UNIT", None, []),
    ("// 22. Catch weight", "UNIT", None, []),
    ("// 23. BOM requirement / backflush", "UNIT", None, [('"E006 또는 음수 허용"', '"INV-E006 / 음수 허용"')]),
    ("// 24. Op unit & master data validation", "UNIT", None, []),
    ("// 9. F01 receipt", "INV", "INV-F01 자재 입고와 LOT 생성", [
        ('"품목 기본 LOT에 누적", "확인 필요 (OI-LOT-09)"', '"품목 기본 LOT에 누적", "기본 LOT 자동 사용"'),
    ]),
    ("// 18. Consistency batch", "INV", "INV-F11 정합성 검증 배치", []),
    ("// 10. F03/F04", "LOT", None, []),
    ("// 11. F05/F06/F07", "LOT", "INV-F02 · LOT-F05 · F06 이동 · 분할 · 병합", []),
    ("// 17. Trace", "LOT", "LOT-F07 추적 조회 처리", []),
    ("// 12. F08/F09", "PRD", "PRD-F01 · F02 공정 LOT 생성과 작업 시작", [
        ('"→ E012", DX + cw / 2 + 1.33', '"→ PRD-E012", DX + cw / 2 + 1.33'),
        ('"→ E006", DX + cw / 2 + 1.33', '"→ PRD-E006", DX + cw / 2 + 1.33'),
        ('"E009·E016"', '"LOT-E009·PRD-E016"'),
        ('"→ E008"', '"→ PRD-E008"'),
        ('"→ E012", rx', '"→ PRD-E012", rx'),
    ]),
    ("// 13. F10 consumption", "PRD", "PRD-F03 자재 투입: 검증 체인과 처리", [
        ('["가용 상태", "E002 · E009"]', '["가용 상태", "LOT-E002·E009"]'),
        ('["BOM 품목", "E003"]', '["BOM 품목", "PRD-E003"]'),
        ('["현장 위치", "E019(설정)"]', '["현장 위치", "PRD-E019"]'),
        ('["유효기간", "E005"]', '["유효기간", "LOT-E005"]'),
        ('["선입선출", "E004·경고"]', '["선입선출", "PRD-E004·경고"]'),
        ('["잔량", "E006"]', '["잔량", "PRD-E006"]'),
    ]),
    ("// 14. F11 part1", "PRD", "PRD-F04 공정 실적 처리 (1/2): 수량 검증부터 누적까지", [('"LOT-E006"', '"PRD-E006"')]),
    ("// 15. F11 part2", "PRD", "PRD-F04 · F05 공정 실적 처리 (2/2): 완료 처리와 생산입고", [('"생산입고 (F12)"', '"생산입고 (PRD-F05)"')]),
    ("// 16. F13 reversal", "PRD", "PRD-F06 실적 취소: 처리 순서를 거꾸로 되돌리기", [("LOT-E017", "PRD-E017")]),
]

lines = src.split("\n")
markers = {i: l for i, l in enumerate(lines) if l.startswith("// ") and not l.startswith("// ----")}


def extract(marker: str) -> str:
    start = next(i for i, l in enumerate(lines) if l == marker)
    end = next((i for i in sorted(markers) if i > start), len(lines))
    # stop before tail
    body = "\n".join(lines[start + 1:end])
    body = body.split("(async () =>")[0]
    body = re.sub(r"^// =+\s*$", "", body, flags=re.M)
    body = re.sub(r"^section\(.*$", "", body, flags=re.M)
    return body.strip()


hand = {}
for marker, part, title, subs in BLOCKS:
    b = extract(marker)
    b = re.sub(r'content\(("(?:[^"\\]|\\.)*"), ("(?:[^"\\]|\\.)*")\)', r"content(\1, CUR_SEC)", b)
    if title:
        b = re.sub(r'content\("(?:[^"\\]|\\.)*", CUR_SEC\)', 'content(%s, CUR_SEC)' % ('"' + title + '"'), b, count=1)
    for a, c in subs:
        assert a in b, (marker, a)
        b = b.replace(a, c)
    hand.setdefault(part, []).append(b)

js = ["const HAND = {"]
for part, blocks in hand.items():
    js.append(f"  {part}: [")
    for b in blocks:
        js.append("    () => " + b + ",")
    js.append("  ],")
js.append("};")
tpl = (T / "decks" / "pflow_template.js").read_text(encoding="utf-8")
(T / "decks" / "pflow.js").write_text(tpl.replace("/*HAND*/", "\n".join(js)), encoding="utf-8")
print("wrote decks/pflow.js", {k: len(v) for k, v in hand.items()})
