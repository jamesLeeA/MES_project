#!/usr/bin/env python3
"""07 메뉴 구성도 Markdown 생성. 원본: docs/07_메뉴구성/menu.json (메뉴·모듈·역할). 버전: tools/versions.json.
사용: python3 docs/tools/build_menu_md.py   (기존 '변경 이력' 절은 보존)"""
import json, re
from pathlib import Path
DOCS = Path(__file__).resolve().parents[1]
V = json.loads((DOCS / "tools/versions.json").read_text(encoding="utf-8"))["docs"]["07"]
M = json.loads((DOCS / "07_메뉴구성/menu.json").read_text(encoding="utf-8"))
out_path = DOCS / V["md"]
menus, mods = M["menus"], {m["key"]: m for m in M["modules"]}
STG = {1: "1차", 2: "2차", 3: "3차"}
areas = [m for m in menus if m["level"] == 1]
groups = lambda a: [m for m in menus if m["level"] == 2 and m["parent"] == a]
leaves = lambda g: [m for m in menus if m["level"] == 3 and m["parent"] == g]
alll = [m for m in menus if m["level"] == 3]

def cnt(ls, key, val): return sum(1 for m in ls if m[key] == val)
L = []
w = L.append
pp = V["pptx"].replace("{v}", V["version"]).split("/")[-1]
w(f"""# 07 메뉴 구성도

| 항목 | 내용 |
|---|---|
| 문서 ID | DOC-MENU |
| 버전 | v{V['version']} |
| 작성일 | {V['date']} |
| PPT | [{pp}](./{pp}) |
| 원본 데이터 | [menu.json](./menu.json) — 메뉴·모듈·역할의 단일 원본. 이 문서와 PPT는 이 파일에서 만든다 (`python3 docs/tools/build_menu_md.py`) |
| 관련 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) · [05 파트별 운영명세서](../05_파트명세/) (화면 §10) |

> **한 줄 요약**: 메뉴는 **영역(3) → 그룹 → 메뉴** 3단계다. 영역은 **시스템 관리 · SaaS 운영 · MES 업무**. 모든 메뉴에 ID(`MES-07-03` 형식)와 **기능 모듈 키**가 있어, 이후 모듈별 기능 개발의 **분기 단위**(개발 브랜치·화면 묶음·고객사별 기능 켜기/끄기 단위)로 쓴다. 기존 명세의 화면 ID(`W-…`/`T-…`)와 연결했고, 명세에 아직 없는 메뉴는 **신규**로 표시했다.

---

## 1. 구성 개요

| 영역 | 대상 사용자 | 그룹 | 메뉴 | 기존 화면 연결 | 신규(1차) | 확장(2·3차) |
|---|---|---|---|---|---|---|""")
for a in areas:
    ls = [m for m in alll if m["id"].startswith(a["id"])]
    w(f"| **{a['name']}** ({a['id']}) | {a['scope']} | {len(groups(a['id']))} | {len(ls)} | {cnt(ls,'status','기존')} | {cnt(ls,'status','신규')} | {cnt(ls,'status','확장')} |")
w(f"| 합계 | | {sum(1 for m in menus if m['level']==2)} | {len(alll)} | {cnt(alll,'status','기존')} | {cnt(alll,'status','신규')} | {cnt(alll,'status','확장')} |")
w("""
**읽는 법**
- **상태**: `기존` = 05 명세 §10에 화면이 이미 있음 / `신규` = 1차 범위인데 명세에 화면이 없음(설계 필요) / `확장` = 2·3차 확장 모듈(1차에서는 만들지 않음).
- **채널**: `W` 웹(PC) · `T` 현장 단말(태블릿·스캐너) · `B` 전광판(표시 전용).
- **단계**: 1차 Core · 2차 Standard · 3차 Advanced (01 개발범위 정의서와 같음).
- **모듈 키**: 고객사별로 켜고 끄는 단위(§4). 꺼진 모듈의 메뉴는 숨기고 API도 막는다.
- **화면 ID**: 같은 화면을 여러 메뉴가 쓸 수 있다(예: 원자재·반제품·제품 메뉴는 모두 `W-MD-01`을 품목 구분으로 거른 것).
- **기능 ID**: 03 §6 기능 ID. `SAS-F*`, `PLT-F11`, `PLT-F12`는 이 문서가 **제안**하는 신규 ID(§7).

---

## 2. 메뉴 구성도 (트리)
""")
w("```")
for a in areas:
    w(f"{a['name']} ({a['id']}) — {a['scope']}")
    gs = groups(a["id"])
    for gi, g in enumerate(gs):
        last = gi == len(gs) - 1
        w(f"{'└─' if last else '├─'} {g['id']} {g['name']}")
        ls = leaves(g["id"])
        for li, m in enumerate(ls):
            tag = "" if m["status"] == "기존" else (" [신규]" if m["status"] == "신규" else f" [{STG[m['stage']]}]")
            w(f"{'   ' if last else '│  '}{'└─' if li == len(ls)-1 else '├─'} {m['id']} {m['name']}{tag}")
    w("")
w("```")
w("\n`[신규]` = 1차 범위인데 명세에 화면 없음, `[2차]`·`[3차]` = 확장 모듈. 표시 없음 = 기존 명세에 화면 있음.\n\n---\n")

w("## 3. 영역별 메뉴 상세\n")
for ai, a in enumerate(areas, 1):
    w(f"### 3.{ai} {a['name']} ({a['id']})\n")
    w(f"{a['desc']}\n\n기본 역할: {', '.join('`'+r+'`' for r in a['roles'])}\n")
    for g in groups(a["id"]):
        w(f"#### {g['id']} {g['name']} ({g['en']}) — 모듈 `{g['module']}`\n")
        if g.get("desc"): w(g["desc"] + "\n")
        w("| 메뉴 ID | 메뉴 | 영문명 | 채널 | 파트 | 기능 ID | 화면 ID | 단계 | 모듈 | 역할 | 상태 | 비고 |\n|---|---|---|---|---|---|---|---|---|---|---|---|")
        for m in leaves(g["id"]):
            w(f"| {m['id']} | {m['name']} | {m['en']} | {m['ch']} | {m['part']} | {', '.join(m['fn']) or '–'} | {m['screen'] or '–'} | {STG[m['stage']]} | `{m['module']}` | {', '.join(m['roles'])} | {m['status']} | {m['note']} |")
        w("")
w("---\n\n## 4. 기능 모듈 카탈로그 (고객사별 켜기·끄기 단위)\n")
w("| 모듈 키 | 모듈 | 구분 | 단계 | 포함 메뉴 수 | 설명 |\n|---|---|---|---|---|---|")
for m in M["modules"]:
    n = sum(1 for x in alll if x["module"] == m["key"])
    w(f"| `{m['key']}` | {m['name']} | {m['kind']} | {STG[m['stage']]} | {n} | {m['desc']} |")
w("""
**규칙**
- `필수` 모듈은 끌 수 없다. `선택` 모듈은 SaaS 운영 > 고객사별 기능 설정(SAS-02-01)에서 고객사 단위로 켠다.
- 구독 플랜(SAS-06-01)이 포함하는 모듈만 켤 수 있다.
- 모듈이 꺼지면 ① 메뉴가 보이지 않고 ② 해당 API는 거부(오류 코드 신설 필요)되며 ③ 데이터는 지우지 않는다.
- 한 메뉴는 정확히 한 모듈에 속한다. 메뉴 그룹(2단계)의 모듈은 기본값이고, 메뉴(3단계)에 지정된 모듈이 우선한다.

---

## 5. 역할(Role)
""")
w("| 코드 | 이름 | 비고 |\n|---|---|---|")
for r in M["roles"]: w(f"| `{r['code']}` | {r['name']} | {r['note']} |")
w("\n메뉴별 역할은 **기본값**이다. 고객사 관리자가 `역할별 메뉴 권한`(SYS-02-03)에서 조정한다.\n")
w("""---

## 6. 모듈별 개발 분기에 쓰는 방법

| 항목 | 규칙 |
|---|---|
| 개발 단위 | **그룹(2단계) = 기능 개발 하나의 묶음.** 예: `MES-07 생산실적 관리` |
| 브랜치 이름 | `feature/{그룹 ID 소문자}-{영문 키워드}` 예: `feature/mes-07-production-result` |
| 화면 → 코드 | 화면 ID가 05 명세 §10, API가 §11, 테이블이 §14에 있다. 메뉴 ID 하나에서 이 셋을 따라간다 |
| 파트 | 메뉴의 `파트`가 소스 패키지(`plt`, `md`, `unit`, `inv`, `lot`, `wo`, `prd`, `qc`, `integration`, 신규 `sas`)다 |
| 메뉴 ID 변경 | 메뉴 ID는 한번 정하면 바꾸지 않는다(권한·고객사 설정이 참조). 메뉴를 없애려면 `폐기` 표시 |
| 순서 | 1차 `필수` 모듈 → `선택` 1차 → 2차 → 3차. 영역 순서는 SYS → SAS → MES |

**개발 착수 순서 제안**: SYS-01~03(사용자·권한·코드) → SYS-04 메뉴 관리 → MES-01·02·03(기준정보) → MES-06(작업지시) → MES-10·09(재고·LOT) → MES-07(실적) → MES-08(품질) → SAS(고객사 운영). 단, SAS-01~03(고객사 등록·기능 설정·DB 연결)은 멀티테넌시 방식 결정(§7-1) 후 SYS와 함께 앞당겨야 할 수 있다.

---

## 7. 이 메뉴 구성 때문에 새로 정해야 할 것

| # | 항목 | 내용 | 영향 |
|---|---|---|---|
| 1 | **멀티테넌시 방식 (D-ARC-01 신설 제안)** | `고객사별 DB 연결` 메뉴는 고객사마다 DB가 따로일 수 있음을 전제한다. 현재 03·스키마는 **공유 DB + tenant_id**다. 선택지: ① 공유 DB 전용 ② 고객사별 DB 전용 ③ **혼합**(기본은 공유, 큰 고객사는 전용 DB) + 별도 관리 DB(control plane). 혼합이면 모든 테이블에 `tenant_id`는 유지하고 접속만 고객사별로 라우팅한다. MariaDB에는 RLS가 없으므로 어느 쪽이든 저장소 공통 기반 클래스가 `tenant_id`를 강제해야 한다 | 03 §3·§13, 코드생성 가이드 §9, DDL, SAS 설계, 백업·복구 |
| 2 | **SAS 파트 신설 제안** | 현재 9개 파트에 고객사 운영(요금제·계약·한도·백업·DB 연결·기능 모듈 활성화)이 없다. `SAS` 파트(패키지 `sas`)를 10번째로 추가하고 기능 `SAS-F01~F07`을 제안한다: F01 고객사 수명주기, F02 기능 설정, F03 DB 연결·프로비저닝, F04 백업·복구, F05 이용 한도, F06 구독·계약, F07 운영 현황. 관리 DB(control plane)의 테이블을 소유한다. 호출 방향: SAS는 PLT를 호출할 수 있고 업무 파트는 SAS를 직접 호출하지 않는다(한도·모듈 확인은 PLT의 설정·권한 조회 경유) | 03 §2·§5(파트·테이블 소유), SPEC-SAS·FLOW-SAS 신규, 코드 가이드 |
| 3 | **메뉴 마스터 (PLT-F11 제안)** | 메뉴 트리·다국어명·역할 매핑·모듈 매핑을 DB로 관리(`plt_menu`, `plt_menu_role` 등). 03 §5 테이블 소유에 없다. 초기 데이터는 `menu.json`을 시드로 쓴다 | PLT 명세·DDL |
| 4 | **로그 관리 (PLT-F12 제안)** | 접속·API 호출·오류 로그 조회는 현재 감사로그(PLT-F08)와 연동 이력만 있다. 로그 종류와 보관 기간 정의 필요 | PLT 명세 |
| 5 | **설비그룹** | MD는 설비 → 작업장(AREA/LINE) 계층만 있다. 설비그룹(동종 설비 묶음, 공정 능력 단위)이 필요하면 `equipment_group` 추가 | SPEC-MD |
| 6 | **SaaS 전용 역할** | `SAAS_OPS`, `SAAS_BILLING` 신규 제안. 고객사 관리자(`TENANT_ADMIN`)는 SaaS 운영 메뉴를 볼 수 없다 | 03 §4 역할 |
| 7 | **확장 메뉴의 데이터** | 설비 모니터링·대시보드는 현재 명세에 화면·테이블이 없다. 1차는 `설비 현황`(MES-11-01)만. 가동·비가동·OEE는 2차 | 2차 명세 |
| 8 | **전광판 채널(B)** | 로그인 없는 표시 전용 화면의 인증 방식(표시 전용 계정·토큰) 결정 필요 | PLT·보안 |
| 9 | **메뉴에 연결하지 않은 화면** | 로그인·사이트 선택(`W-PLT-11`), 단말 로그인(`T-PLT-01`), 작업자 식별(`T-PLT-02`)은 메뉴가 아니라 진입 화면이다 | – |
| 10 | **기능 ID 제안 일람** | `SAS-F01~F07`, `PLT-F11`, `PLT-F12` — 승인되면 03 §6에 반영한다 | 03 §6 |

---

## 8. 미결 사항

| ID | 내용 |
|---|---|
| OI-MENU-01 | 멀티테넌시 방식 확정(§7-1). 결정 전까지 SAS-03(DB 연결) 설계는 보류 |
| OI-MENU-02 | SAS 파트 신설 승인 및 03·05 반영 시점 |
| OI-MENU-03 | 구독 플랜 종류와 포함 모듈, 한도 항목(사용자 수·공장 수 외 저장 용량·API 호출량 등) |
| OI-MENU-04 | 청구·정산(SAS-06-05)을 자체 구현할지 외부 결제 서비스를 쓸지 |
| OI-MENU-05 | 메뉴 ID 체계(3단계 번호)의 고정 여부 — 고정하면 이후 추가는 번호 이어붙이기만 |
""")
body = "\n".join(L)
old = out_path.read_text(encoding="utf-8") if out_path.exists() else ""
m = re.search(r"^---\n\n## 변경 이력.*", old, re.S | re.M)
if m: body = body.rstrip("\n") + "\n\n" + m.group(0)
else:
    body = body.rstrip("\n") + f"\n\n---\n\n## 변경 이력\n\n| 버전 | 날짜 | 내용 |\n|---|---|---|\n| v{V['version']} | {V['date']} | 최초 작성. 영역 3 · 그룹 {sum(1 for m in menus if m['level']==2)} · 메뉴 {len(alll)}, 모듈 카탈로그, 개발 분기 규칙, 신규 결정 사항 |\n"
out_path.write_text(body, encoding="utf-8")
print("wrote", out_path)
