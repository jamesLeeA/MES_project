#!/usr/bin/env python3
"""문서 버전 일관성 점검. 사용: python3 docs/tools/check_versions.py  (어긋나면 종료 코드 1)

점검 항목
 1. 01~03: Markdown 헤더 버전 == tools/versions.json == 변경 이력의 마지막 버전
 2. 01~05: versions.json 의 버전 이름으로 된 PPT 파일이 있고, 같은 문서의 옛 버전 PPT 는 남아 있지 않음
 3. 파트 문서(SPEC-*, FLOW-*): 헤더 버전 == 변경 이력의 마지막 버전, 변경 이력이 있음
 4. docs/README.md 의 PPT 링크가 모두 실제 파일을 가리킴
 5. 모든 Markdown 의 파일 링크(.pptx/.md/.sql/.cnf)가 실제 파일을 가리킴
"""
import json, re, sys
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1]
V = json.loads((DOCS / "tools" / "versions.json").read_text(encoding="utf-8"))["docs"]
errs = []


def header_version(text):
    m = re.search(r"^\| 버전 \| *v?([0-9][0-9.]*)", text, re.M)
    return m.group(1) if m else None


def last_changelog_version(text):
    rows = re.findall(r"^\| v([0-9][0-9.]*) \|", text, re.M)
    return rows[-1] if rows else None


for no, d in V.items():
    if d["md"]:
        p = DOCS / d["md"]
        t = p.read_text(encoding="utf-8")
        h, c = header_version(t), last_changelog_version(t)
        if h != d["version"]:
            errs.append(f"[{no}] {d['md']}: 헤더 버전 v{h} != versions.json v{d['version']}")
        if c != d["version"]:
            errs.append(f"[{no}] {d['md']}: 변경 이력 마지막 v{c} != versions.json v{d['version']}")
    want = DOCS / d["pptx"].replace("{v}", d["version"])
    if not want.exists():
        errs.append(f"[{no}] PPT 없음: {want.relative_to(DOCS)}")
    stem = Path(d["pptx"]).name.replace("_v{v}.pptx", "")
    for f in want.parent.glob(stem + "_v*.pptx"):
        if f != want:
            errs.append(f"[{no}] 옛 버전 PPT 남아 있음: {f.relative_to(DOCS)}")

for p in sorted(list((DOCS / "04_처리흐름").glob("FLOW-*.md")) + list((DOCS / "05_파트명세").glob("SPEC-*.md"))):
    t = p.read_text(encoding="utf-8")
    h, c = header_version(t), last_changelog_version(t)
    if c is None:
        errs.append(f"{p.name}: 변경 이력 없음")
    elif h != c:
        errs.append(f"{p.name}: 헤더 v{h} != 변경 이력 마지막 v{c}")

readme = (DOCS / "README.md").read_text(encoding="utf-8")
for m in re.finditer(r"\]\((\./[^)]+\.pptx)\)", readme):
    if not (DOCS / m.group(1)).exists():
        errs.append(f"README 링크 깨짐: {m.group(1)}")

# 5. 모든 Markdown 의 파일 링크(.pptx/.md/.sql/.cnf)가 실제 파일을 가리키는지
for md in sorted(DOCS.rglob("*.md")):
    if "_archive" in md.parts:
        continue
    for m in re.finditer(r"\]\((?!http|#)([^)#\s]+\.(?:md|pptx|sql|cnf))(#[^)]*)?\)", md.read_text(encoding="utf-8")):
        if not (md.parent / m.group(1)).resolve().exists():
            errs.append(f"{md.relative_to(DOCS)}: 깨진 링크 {m.group(1)}")

if errs:
    print("버전 점검 실패:")
    for e in errs:
        print(" -", e)
    sys.exit(1)
print("버전 점검 통과:", ", ".join(f"{k} v{v['version']}" for k, v in V.items()))
