# MES 프로젝트 문서 (v1.0 통합본)

| 번호 | 문서 | PPT (검토·공유) | Markdown (원본·코드 생성 기준) |
|---|---|---|---|
| 01 | 개발범위 정의서 | [01_개발범위_정의서_v1.0.pptx](./01_개발범위/01_개발범위_정의서_v1.0.pptx) | [01_개발범위_정의서.md](./01_개발범위/01_개발범위_정의서.md) — 결정 체크리스트 포함 |
| 02 | 전체 업무흐름도 | [02_전체_업무흐름도_v1.0.pptx](./02_업무흐름/02_전체_업무흐름도_v1.0.pptx) | [02_전체_업무흐름도.md](./02_업무흐름/02_전체_업무흐름도.md) |
| 03 | 전체 운영명세서 | [03_전체_운영명세서_v1.0.pptx](./03_전체명세/03_전체_운영명세서_v1.0.pptx) | [03_전체_운영명세서.md](./03_전체명세/03_전체_운영명세서.md) — **기준 규칙** |
| 04 | 파트별 처리흐름도 | [04_파트별_처리흐름도_v1.0.pptx](./04_처리흐름/04_파트별_처리흐름도_v1.0.pptx) | `04_처리흐름/FLOW-{파트}.md` 9개 |
| 05 | 파트별 운영명세서 | [05_파트별_운영명세서_v1.0.pptx](./05_파트명세/05_파트별_운영명세서_v1.0.pptx) | `05_파트명세/SPEC-{파트}.md` 9개 |

## 파트
| 코드 | 파트 | 처리흐름 | 운영명세서 |
|---|---|---|---|
| PLT | 플랫폼 공통 | [FLOW-PLT](./04_처리흐름/FLOW-PLT_플랫폼공통.md) | [SPEC-PLT](./05_파트명세/SPEC-PLT_플랫폼공통.md) |
| MD | 기준정보 | [FLOW-MD](./04_처리흐름/FLOW-MD_기준정보.md) | [SPEC-MD](./05_파트명세/SPEC-MD_기준정보.md) |
| UOM | 단위 | [FLOW-UOM](./04_처리흐름/FLOW-UOM_단위.md) | [SPEC-UOM](./05_파트명세/SPEC-UOM_단위.md) |
| INV | 재고·출하 | [FLOW-INV](./04_처리흐름/FLOW-INV_재고출하.md) | [SPEC-INV](./05_파트명세/SPEC-INV_재고출하.md) |
| LOT | LOT·추적 | [FLOW-LOT](./04_처리흐름/FLOW-LOT_LOT추적.md) | [SPEC-LOT](./05_파트명세/SPEC-LOT_LOT추적.md) |
| WO | 작업지시 | [FLOW-WO](./04_처리흐름/FLOW-WO_작업지시.md) | [SPEC-WO](./05_파트명세/SPEC-WO_작업지시.md) |
| PRD | 생산실적 | [FLOW-PRD](./04_처리흐름/FLOW-PRD_생산실적.md) | [SPEC-PRD](./05_파트명세/SPEC-PRD_생산실적.md) |
| QC | 품질검사 | [FLOW-QC](./04_처리흐름/FLOW-QC_품질검사.md) | [SPEC-QC](./05_파트명세/SPEC-QC_품질검사.md) |
| IF | 연동·출력 | [FLOW-IF](./04_처리흐름/FLOW-IF_연동출력.md) | [SPEC-IF](./05_파트명세/SPEC-IF_연동출력.md) |

## 코드 생성용
- [dev/코드생성_가이드.md](./dev/코드생성_가이드.md) — 읽는 순서, 구현 순서, 필수 규칙, 모듈 구조, 기능 하나 만드는 절차
- [dev/schema.sql](./dev/schema.sql) — 9개 파트 DDL 통합본 (PostgreSQL 16 실행 검증)
- 저장소 루트 `CLAUDE.md` — AI 코드 생성 도구가 자동으로 읽는 요약 규칙

## 문서 고치는 방법
1. 규칙이 바뀌면 **03 전체 운영명세서**를 먼저 고친다.
2. 파트 내용은 `05_파트명세/SPEC-*.md`와 `04_처리흐름/FLOW-*.md`를 고치고 각 문서의 변경 이력에 남긴다.
3. DDL을 고쳤으면 `python3 docs/tools/build_schema.py`로 schema.sql을 다시 만든다.
4. PPT는 `docs/tools/`의 스크립트로 다시 만든다(Markdown이 원본, PPT는 요약).

## 도구
| 파일 | 용도 |
|---|---|
| `tools/build_all.js` | PPT 생성 (`scope`, `flow`, `spec`, `pflow`, `pspec`) |
| `tools/lib/` | PPT 공통 디자인·도우미 |
| `tools/decks/` | PPT별 본문 |
| `tools/parts/*.json` | 04·05 PPT용 파트 요약 |
| `tools/make_pflow.py` | 04 PPT 본문 생성 |
| `tools/build_schema.py` | schema.sql 생성 |

## 이전 버전
`_archive/` — v0.1 업무흐름도·처리흐름도 v0.2·개발범위 PPT, v0.1 명세(LOT, UOM)
