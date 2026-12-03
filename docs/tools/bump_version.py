#!/usr/bin/env python3
"""문서 버전 올리기.

사용
  python3 docs/tools/bump_version.py 03 1.0.3 "변경 내용"          # 번호 문서(01~05)
  python3 docs/tools/bump_version.py SPEC-LOT 1.0.1 "변경 내용"     # 파트 문서(SPEC-*/FLOW-*)

번호 문서(01~05)는 한 번에 다음을 맞춘다
  - tools/versions.json 의 버전·날짜
  - Markdown 헤더 버전, 변경 이력 행 추가 (01~03)
  - 옛 버전 PPT 삭제(git mv 가 아니라 새로 생성하므로), README 의 PPT 링크
  그 뒤 PPT 를 새 이름으로 다시 만든다(명령은 마지막에 출력).
파트 문서는 헤더 버전과 변경 이력 행만 고친다.

버전 규칙: x.y.Z 패치 = 오타·설명 보강·정정 / x.Y 마이너 = 기능·항목·슬라이드·규칙 추가 / X 메이저 = 구조 개편
"""
import datetime, json, re, sys
from pathlib import Path

DOCS = Path(__file__).resolve().parents[1]
VJ = DOCS / "tools" / "versions.json"


def add_changelog(path: Path, ver: str, note: str, today: str):
    t = path.read_text(encoding="utf-8")
    t = re.sub(r"^(\| 버전 \| *)v?[0-9][0-9.]*", lambda m: f"{m.group(1)}v{ver}", t, count=1, flags=re.M)
    row = f"| v{ver} | {today} | {note} |"
    rows = list(re.finditer(r"^\| v[0-9][0-9.]* \|.*$", t, re.M))
    if rows:
        end = rows[-1].end()
        t = t[:end] + "\n" + row + t[end:]
    else:
        t = t.rstrip("\n") + f"\n\n---\n\n## 변경 이력\n\n| 버전 | 날짜 | 내용 |\n|---|---|---|\n{row}\n"
    path.write_text(t, encoding="utf-8")


def main():
    if len(sys.argv) < 4:
        sys.exit(__doc__)
    target, ver, note = sys.argv[1], sys.argv[2].lstrip("v"), sys.argv[3]
    today = datetime.date.today().isoformat()
    data = json.loads(VJ.read_text(encoding="utf-8"))
    if target in data["docs"]:
        d = data["docs"][target]
        old = d["version"]
        d["version"], d["date"] = ver, today
        VJ.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        if d["md"]:
            add_changelog(DOCS / d["md"], ver, note, today)
        oldp = DOCS / d["pptx"].replace("{v}", old)
        if oldp.exists():
            oldp.unlink()
        readme = DOCS / "README.md"
        rt = readme.read_text(encoding="utf-8")
        o_name, n_name = Path(oldp).name, Path(d["pptx"].replace("{v}", ver)).name
        o_dir = oldp.parent.name
        rt = rt.replace(o_name, n_name)
        readme.write_text(rt, encoding="utf-8")
        # README 외 모든 Markdown 의 옛 PPT 파일명도 새 이름으로 (예: 문서 헤더의 PPT 링크)
        for md in DOCS.rglob("*.md"):
            if "_archive" in md.parts:
                continue
            t = md.read_text(encoding="utf-8")
            if o_name in t:
                md.write_text(t.replace(o_name, n_name), encoding="utf-8")
        print(f"[{target}] v{old} -> v{ver}  (PPT 이름 {n_name})")
        print("다음 단계: PPT 다시 만들기")
        print(f"  SKILL_DIR=<pptx 스킬 경로> NODE_PATH=<pptxgenjs 폴더> node docs/tools/build_all.js {d['deck']}")
    else:
        cand = list((DOCS / "04_처리흐름").glob(f"{target}*.md")) + list((DOCS / "05_파트명세").glob(f"{target}*.md"))
        if len(cand) != 1:
            sys.exit(f"대상을 찾지 못했거나 여러 개입니다: {target} -> {[c.name for c in cand]}")
        add_changelog(cand[0], ver, note, today)
        print(f"{cand[0].name} -> v{ver}")
    print("점검: python3 docs/tools/check_versions.py")


if __name__ == "__main__":
    main()
