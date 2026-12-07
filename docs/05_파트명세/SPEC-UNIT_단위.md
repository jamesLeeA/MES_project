# SPEC-UNIT 단위 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-UNIT |
| 버전 | v1.3 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 FLOW | [FLOW-UNIT 단위 처리흐름](../04_처리흐름/FLOW-UNIT_단위.md) |
| 이전 문서 | `docs/_archive/specs_v0.1/SPEC-UOM-001_단위_운영명세서.md` (v0.1, 내용 이관) |
| 관련 파트 | MD(품목·BOM·라우팅 단위 컬럼 소유), INV(재고 수량), LOT(LOT 수량), WO(소요량), PRD(공정 단위 실적) |

> 표기 규칙
> - 환산 계수는 **"1 대상 단위 = f × 기준 단위"** 방향으로 적는다. 예: `1 BOX = 24 EA` → f = 24.
> - 수량은 `Quantity(value, unit)`로 적는다. 예: `Quantity(2, BOX)`.
> - DDL은 MariaDB 10.11 기준. 수량·계수·비율·코드 컬럼 규칙(DECIMAL, 코드 정렬 규칙)은 PLT §14.1을 따른다.

---

## 1. 목적과 범위

### 1.1 목적
- 자동차부품, 사출, 원단, 정유처럼 **단위 체계가 다른 업종**을 하나의 코어로 지원하는 단위 기준을 정한다.
- 자재(RM), 반제품(SF), 공정상 제품(WIP), 완제품(FG)이 업무 단계마다 **어떤 단위로 입력·저장·표시되는지** 정한다.
- 다른 파트가 수량을 다룰 때 부르는 **환산 서비스(`UnitService`)와 소요량 계산(`RequirementCalculator`)의 계약**을 정한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 요약 |
|---|---|---|---|
| UNIT-F01 | 단위 마스터 | C | 차원·표준 단위(시스템 제공), 고객사 단위 추가·비활성, 다국어 이름 |
| UNIT-F02 | 품목 단위·환산 | C | 품목별 환산 계수, 용도(구매·입고·투입·생산·판매·포장), 포장 계층, 유효기간 |
| UNIT-F03 | LOT 실측 환산 | C | ROLL·COIL처럼 LOT마다 다른 환산을 실측값으로 기록 |
| UNIT-F04 | 환산 서비스 | C | `toBase`·`convert`·`fromBase`·반올림·정수 검사·용도 검사 |
| UNIT-F05 | 이중 단위 검사 | C | 보조 수량(실측) 편차 검사, 비례 계산, 잔량 0 정리 |
| UNIT-F06 | 소요량 계산 지원 | C | BOM 라인 소요량 계산, 정수 단위 올림 |
| UNIT-F07 | 기준정보 단위 검증(MD 훅) | C | MD의 `MasterDataValidator` SPI 구현. 품목·BOM·라우팅 저장 시 단위 검증 |
| (확장) | 저울·계측기 자동 입력 | S | 보조 수량을 저울 값으로 채움(IF 연동) |
| (확장) | 고객사 단위 별칭 | S | "EA" 대신 "PCS" 표시 (OI-UNIT-02) |
| (확장) | 파생 환산 플러그인 | A | 원단 폭·평량, 정유 밀도·온도 보정(`DerivedConversionProvider`, `VolumeCorrectionProvider`) |
| (확장) | 함량 보정 투입량 | A | 화학·제약 원료 함량(PCT) 보정 (OI-UNIT-05) |

> UNIT-F07은 기준 문서 §6 기능 목록에 없는 번호다. MD 저장 시 단위 검증(§10 단계 1 "MD → UNIT(단위 검증)")을 독립 기능으로 분리했다.

### 1.3 제외 항목
- 품목·BOM·라우팅의 단위 **컬럼** 자체: MD가 소유한다(`item.base_unit_id`, `item.secondary_unit_id`, `item.catch_weight`, `item.cw_expected_factor`, `item.cw_tolerance_pct`, `bom_header.base_qty`·`base_unit_id`, `bom_line.qty_per`·`unit_id`·`loss_rate`, `routing_operation.op_unit_id`). UNIT은 이 테이블을 **변경하지 않고**, 저장 시 검증만 한다(UNIT-F07).
- 재고 수량 저장(`inventory_txn`, `inventory_balance`): INV. LOT 수량(`lot.qty`, `lot.qty2`): LOT.
- 원가·통화 단위, 설비 계측값 단위 변환(설비 모듈), 정유 VCF 계산 로직 자체(업종 확장, 인터페이스만 정의).

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| 차원 (dimension) | 단위가 재는 물리량 종류. COUNT 개수, MASS 질량, LENGTH 길이, AREA 면적, VOLUME 부피, TIME 시간, ENERGY 에너지, RATIO 비율, PACKAGE 포장 |
| 차원 기준 단위 | 같은 차원 안의 환산 계산용 기준. MASS는 KG, LENGTH는 M. 품목 기준 단위와 다른 개념 |
| 기준 단위 (base unit) | 품목의 **재고·저장 단위**. 품목당 하나(`item.base_unit_id`). 모든 재고·실적 수량은 이 단위로 저장 |
| 용도별 단위 | 구매, 입고, 투입(불출), 생산, 판매, 출하 포장 등 업무별로 쓰는 단위. 입력 즉시 기준 단위로 환산 |
| 보조 단위 (secondary unit) | 이중 단위 품목에서 기준 단위와 함께 **실측값을 따로 기록**하는 단위(`item.secondary_unit_id`) |
| 이중 단위 (catch weight) | 기준 수량과 보조 수량을 모두 실측으로 관리하는 방식. 예: 원단 98.5 M + 30.1 KG |
| 공통 환산 | 물리적으로 고정된 환산. 1 KG = 1000 G (`unit.dim_factor`) |
| 품목별 환산 | 품목마다 정해진 환산. 브래킷 1 BOX = 24 EA (`item_unit.factor_to_base`) |
| LOT별 환산 | LOT마다 실측으로 정해지는 환산. ROLL-0012: 1 ROLL = 98.5 M (`lot_unit_measure`) |
| 파생 환산 | 품목·LOT 속성(폭, 평량, 밀도)으로 계산하는 차원 간 환산. SPI `DerivedConversionProvider` |
| 가변 단위 (is_variable) | 품목별 고정 계수가 없고 LOT 실측이 꼭 필요한 단위. ROLL, COIL, DRUM 등 |
| 공정 단위 (op unit) | 라우팅 공정에서 실적을 입력·표시하는 단위(`routing_operation.op_unit_id`, MD 소유) |
| 정밀도 (decimals) | 단위의 표시·입력 소수 자릿수. EA = 0, KG = 3 |
| 저장 반올림 | 기준 단위 수량을 DB에 저장할 때 소수 6자리 HALF_UP |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-01 | **저장은 항상 품목 기준 단위**. 입력 단위·입력 수량은 원본으로 함께 저장(`input_unit_id`, `input_qty`) | 집계 단순화, 감사·ERP 회신 |
| P-02 | 단위는 **차원**을 가진다. 같은 차원은 공통 계수로, 다른 차원은 품목·LOT·파생 환산으로만 바꾼다 | EA → KG 1:1 같은 잘못된 환산 방지 |
| P-03 | 환산 계수 조회 순서는 **LOT → 품목 → 공통 → 같은 차원 품목 단위 경유 → 파생** | 가장 구체적인 값 우선 |
| P-04 | 수량은 float 금지, **고정 소수(DECIMAL·Decimal)**로 계산·저장 | 반올림 오차 방지 |
| P-05 | 프로그램에서 수량은 **값 + 단위(`Quantity`)**로만 주고받는다 | 단위 누락 버그 방지 |
| P-06 | 고정 비율로 환산되지 않는 품목은 **이중 단위**로 실측값을 함께 저장 | 원단, 정유, 육가공 |
| P-07 | 단위 코드는 내부 코드, 국제 표준 코드(UN/ECE Rec 20)는 매핑 컬럼. 이름은 다국어 | ERP·EDI, 다국어 |
| P-08 | 업종 고유 계산(온도 보정, 폭·평량)은 **SPI로 분리** | 코어 단순성 |
| P-09 | UNIT은 MD 테이블을 바꾸지 않는다. MD가 정의한 **`MasterDataValidator` SPI를 구현**해 저장 시 검증한다 | 테이블 소유 원칙, 호출 방향(UNIT → MD) 유지 |
| P-10 | 반올림은 **저장할 때와 표시할 때 한 번씩**만 한다. 계산 도중에는 반올림하지 않는다 | 누적 오차 방지 |

### 3.1 수량이 흐르는 방식

```
 사용자 입력                     환산 서비스(UNIT-F04)                 저장(INV·PRD)
 ─────────────                  ─────────────────────               ─────────────────────────────
 2 BOX  (출하 단위)    ──▶  LOT? → 품목(1 BOX=24 EA) →     ──▶  qty_delta = -48 (EA, 기준 단위)
                              공통 → 경유 → 파생                    input_unit = BOX, input_qty = 2
 98.5 M + 30.1 KG(실측) ──▶  기준 M, 보조 KG, 편차 검사(F05) ──▶  qty = 98.5 (M), qty2 = 30.1 (KG)
```

### 3.2 서비스 경계 규칙
1. API는 수량을 `{ "value": "2", "unit": "BOX" }` (값은 문자열)로 받는다.
2. 애플리케이션 서비스 진입 직후 `UnitService.toBase`로 환산한다. 이후 도메인 로직은 기준 단위만 다룬다.
3. 입력 원본(`input_unit_id`, `input_qty`)은 트랜잭션 저장 시 함께 넘긴다.
4. 응답은 기준 단위 수량과 함께, 요청한 표시 단위가 있으면 환산 값을 같이 돌려준다.
5. 환산 실패는 예외(UNIT-E001 등)로 처리한다. 0이나 1로 대체하지 않는다.

---

## 4. 데이터 모델

### 4.1 관계도

```mermaid
erDiagram
    unit_dimension ||--o{ unit : "차원"
    unit ||--o{ item_unit : "품목별 단위"
    item ||--o{ item_unit : "품목 환산·용도"
    unit ||--o{ lot_unit_measure : "실측 단위"
    item ||--o{ lot_unit_measure : "품목"
    lot ||--o{ lot_unit_measure : "LOT별 실측"
    unit ||--o{ item : "기준·보조 단위 (MD 소유 컬럼)"
    unit ||--o{ bom_line : "소요량 단위 (MD 소유 컬럼)"
    unit ||--o{ routing_operation : "공정 단위 (MD 소유 컬럼)"
    unit ||--o{ inventory_txn : "입력 단위 (INV 소유 컬럼)"
```

### 4.2 테이블 설명

| 테이블 | 소유 | 설명 | tenant_id | 주요 컬럼 |
|---|---|---|---|---|
| `unit_dimension` | UNIT | 차원 9종. 시스템 고정 | 항상 NULL | dimension_code, ref_unit_code |
| `unit` | UNIT | 단위 마스터. 시스템 표준(`tenant_id NULL`) + 고객사 단위 | NULL 허용 | unit_code, dimension_code, dim_factor, decimals, rounding_mode, std_code |
| `item_unit` | UNIT | 품목별 환산 계수와 용도, 포장 계층, 유효기간 | NOT NULL | item_id, unit_id, factor_to_base, is_variable, use_*, valid_from/to |
| `lot_unit_measure` | UNIT | LOT별 실측 환산 (1 ROLL = 98.5 M) | NOT NULL | lot_id, unit_id, factor_to_base, source |
| `item` 단위 컬럼 | MD | `base_unit_id`, `secondary_unit_id`, `catch_weight`, `cw_expected_factor`, `cw_tolerance_pct` | – | UNIT은 조회·검증만 |
| `bom_header`·`bom_line` 단위 컬럼 | MD | `base_qty`, `base_unit_id` / `qty_per`, `unit_id`, `loss_rate` | – | UNIT-F06 계산 입력 |
| `routing_operation.op_unit_id` | MD | 공정 단위(NULL = 품목 기준 단위) | – | UNIT-F07 검증 |
| 수량 컬럼 | INV·LOT·PRD | `inventory_txn.qty_delta/qty2_delta/input_unit_id/input_qty`, `inventory_balance.qty/qty2`, `lot.qty/qty2/base_unit_id`, `wip_op_record.op_unit_id/op_good_qty` | – | 저장은 각 소유 파트 |

> `lot_unit_measure.lot_id`는 `lot(id)`를 가리키지만 DDL 실행 순서(PLT → MD → **UNIT → LOT**)상 LOT 테이블이 뒤에 생기므로 FK를 걸지 않고 주석으로 표시한다. 무결성은 UNIT-F03 서비스가 `LotQuery`로 확인한다.

### 4.3 차원

| 차원 코드 | 이름 | 차원 기준 단위 | 비고 |
|---|---|---|---|
| `COUNT` | 개수 | EA | 정수 단위 |
| `MASS` | 질량 | KG | |
| `LENGTH` | 길이 | M | |
| `AREA` | 면적 | M2 | |
| `VOLUME` | 부피 | L | |
| `TIME` | 시간 | SEC | 공정·설비 시간 |
| `ENERGY` | 에너지 | KWH | 확장(에너지 관리) |
| `RATIO` | 비율 | PCT | 함량, 수율 |
| `PACKAGE` | 포장 | 없음 | **고정 계수 없음.** 반드시 품목 또는 LOT 환산 필요 |

### 4.4 표준 단위 (시스템 제공, `tenant_id IS NULL`)

`dim_factor`: 1 단위 = dim_factor × 차원 기준 단위. 모두 정의상 정확한 값이다.

| 코드 | 이름(ko) | 차원 | dim_factor | 소수 자릿수 | UN/ECE Rec 20 |
|---|---|---|---|---|---|
| EA | 개 | COUNT | 1 | 0 | C62 (one) / EA (each) |
| PR | 쌍 | COUNT | 2 | 0 | PR |
| DZ | 다스 | COUNT | 12 | 0 | DZN |
| MG | 밀리그램 | MASS | 0.000001 | 0 | MGM |
| G | 그램 | MASS | 0.001 | 1 | GRM |
| KG | 킬로그램 | MASS | 1 | 3 | KGM |
| TON | 톤(미터톤) | MASS | 1000 | 3 | TNE |
| LB | 파운드 | MASS | 0.45359237 | 3 | LBR |
| MM | 밀리미터 | LENGTH | 0.001 | 1 | MMT |
| CM | 센티미터 | LENGTH | 0.01 | 1 | CMT |
| M | 미터 | LENGTH | 1 | 2 | MTR |
| IN | 인치 | LENGTH | 0.0254 | 2 | INH |
| FT | 피트 | LENGTH | 0.3048 | 2 | FOT |
| YD | 야드 | LENGTH | 0.9144 | 2 | YRD |
| M2 | 제곱미터 | AREA | 1 | 3 | MTK |
| FT2 | 제곱피트 | AREA | 0.09290304 | 2 | FTK |
| YD2 | 제곱야드 | AREA | 0.83612736 | 2 | YDK |
| ML | 밀리리터 | VOLUME | 0.001 | 0 | MLT |
| L | 리터 | VOLUME | 1 | 3 | LTR |
| KL | 킬로리터 | VOLUME | 1000 | 3 | KLT |
| M3 | 세제곱미터 | VOLUME | 1000 | 3 | MTQ |
| GAL | 갤런(US) | VOLUME | 3.785411784 | 3 | GLL |
| BBL | 배럴(US, 석유) | VOLUME | 158.987294928 | 3 | BLL |
| SEC | 초 | TIME | 1 | 0 | SEC |
| MIN | 분 | TIME | 60 | 2 | MIN |
| HR | 시간 | TIME | 3600 | 2 | HUR |
| KWH | 킬로와트시 | ENERGY | 1 | 3 | KWH |
| PCT | 퍼센트 | RATIO | 1 | 3 | P1 |
| PPM | ppm | RATIO | 0.0001 | 1 | 59 |
| BOX | 박스 | PACKAGE | – | 0 | (포장 코드, OI-UNIT-01) |
| PLT | 팔레트 | PACKAGE | – | 0 | |
| ROLL | 롤 | PACKAGE | – | 0 | |
| COIL | 코일 | PACKAGE | – | 0 | |
| DRUM | 드럼 | PACKAGE | – | 0 | |
| BAG | 포대 | PACKAGE | – | 0 | |
| REEL | 릴 | PACKAGE | – | 0 | |
| SET | 세트 | PACKAGE | – | 0 | SET |

- 고객사는 자기 단위를 추가할 수 있다(`tenant_id` 있는 행). 예: 사출 SHOT(PACKAGE 차원 + 품목별 1 SHOT = 4 EA).
- 시스템 표준 단위는 고객사가 수정·삭제할 수 없다(BR-UNIT-02). 비활성 요청은 고객사별 표시 숨김으로 처리한다(OI-UNIT-08).
- SET은 구성이 품목마다 다르므로 PACKAGE 차원이다(1 SET = 품목별 환산).
- 이름·기호 번역은 PLT `i18n_text(entity_type='UNIT', entity_id, field, lang, value)`. 화면은 기본적으로 **코드**를 표시하고 툴팁·보고서에 이름을 표시한다.

### 4.5 품목 유형별 단위 용도

| 용도 | 자재 RM | 반제품 SF | 공정상 제품 WIP | 완제품 FG |
|---|---|---|---|---|
| 기준(재고) 단위 | 필수 | 필수 | 생산 품목 기준 단위 사용 | 필수 |
| 구매 단위 (`use_purchase`) | 주로 사용 | 외주 시 | – | 상품 시 |
| 입고 포장 단위 (`use_receipt`) | ROLL, COIL, DRUM | – | – | – |
| 투입·불출 단위 (`use_issue`) | 주로 사용 | 주로 사용 | – | 세트 구성 시 |
| 공정 단위 (`op_unit_id`, MD) | – | 공정별 | 공정별 | 공정별 |
| 생산 실적 단위 (`use_production`) | – | 필수 | 필수 | 필수 |
| 판매·출하 단위 (`use_sales`) | 드묾 | 드묾 | – | 필수 |
| 출하 포장 단위 (`use_shipping_pack`) | – | – | – | BOX, PLT |
| 보조 단위(이중) | 필요 시 | 필요 시 | 생산 품목 설정 | 필요 시 |

- 기준 단위는 모든 용도에 항상 허용한다. `item_unit` 행이 없어도 된다.
- **WIP**: 공정 LOT 수량은 생산 품목 기준 단위로 저장한다(`lot.qty`). 실적은 공정 단위로 받아 환산하고 입력값은 `wip_op_record.op_good_qty`에 남긴다(PRD).
- **SF**: 독립 품목으로 자기 기준 단위를 가진다. 상위 BOM에서는 라인 단위로 소요량을 계산하고 반제품 기준 단위로 차감한다.
- **FG**: 포장 계층(EA → BOX → PLT)은 `item_unit`에 각각 **기준 단위 기준 계수**로 저장한다(BOX = 24, PLT = 960). 계층은 `pack_parent_unit_id`(PLT의 부모 = BOX)로 표시한다.

| 업종 | 생산 품목(기준) | 공정 | op_unit | 환산 근거 |
|---|---|---|---|---|
| 원단 | 가공 원단 (M) | 제직 → 염색 → 검단·권취 | M → M → ROLL | 권취 공정은 ROLL별 실측 길이를 LOT별 환산으로 기록 |
| 정유 | 경유 (KL, 15°C) | 증류 → 수첨 → 저장 | BBL(관측) → BBL → KL | 파생 환산(온도·밀도), 정유 SPI |
| 자동차부품 | 브래킷 (EA) | 프레스 → 용접 → 도장 | EA → EA → EA | 변화 없음 |
| 사출 | 커버 (EA) | 사출 → 조립 | SHOT → EA | 품목별 1 SHOT = 4 EA (캐비티 수) |
| 주조 | 나사 (EA) | 주조 → 코팅 | KG → EA | 품목별 1 KG = 40 EA(개당 25 g)를 기본값으로 쓰고 LOT별로 수정 가능. 용해액(SF, KG)은 별도 품목 |

---

## 5. 상태 모델

UNIT 테이블에는 업무 상태가 없다. 마스터는 `is_active`(활성·비활성)만 가진다.

| 대상 | 상태 | 전이 조건 |
|---|---|---|
| `unit` (고객사 단위) | 활성 → 비활성 | 활성 `item_unit`·품목 기준·보조 단위·라우팅 공정 단위에서 쓰지 않을 때 |
| `unit` (시스템 단위) | 변경 불가 | 마이그레이션으로만 추가·수정 |
| `item_unit` | 활성 → 비활성 | 기준 단위 행은 없음. 입수 변경은 비활성 대신 **새 유효기간 행** 추가(BR-UNIT-10) |

---

## 6. 기능 명세

공통: 모든 쓰기는 PLT 공통 파이프라인(인증 → 테넌트 설정 → 멱등성 → 검증 → 잠금 → 처리 → 커밋)을 따른다. 마스터 수정은 `version` 낙관적 잠금(불일치 시 PLT-E015), 변경은 `AuditService.record`로 감사로그를 남긴다.

### UNIT-F01 단위 마스터

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-UNIT-01 · `GET/POST /api/v1/unit/units`, `PATCH /api/v1/unit/units/{id}`, `POST /api/v1/unit/units/{id}/deactivate` · `GET /api/v1/unit/dimensions` |
| 권한 | 조회 `UNIT_VIEW`, 등록·수정 `UNIT_MANAGE` |
| 입력 | unit_code, unit_name, dimension_code, dim_factor(PACKAGE 외 필수), decimals(0~6), rounding_mode, std_code, 이름 번역(언어별) |
| 검증 | ① unit_code 형식 `^[A-Z0-9_-]{1,20}$` (PLT-E010) ② 시스템 단위 코드와 같거나 테넌트 안 중복 (UNIT-E012) ③ PACKAGE면 dim_factor 없어야 하고, 아니면 dim_factor > 0 필수 (PLT-E010) ④ 수정·비활성 대상이 시스템 단위 (UNIT-E011) ⑤ 차원·dim_factor 변경 시 사용 중 단위(품목 기준·보조, `item_unit`, 공정 단위) (UNIT-E013) ⑥ 비활성 시 활성 품목·`item_unit`·공정 단위에서 사용 중 (UNIT-E014) |
| 처리 | 1. `unit` INSERT/UPDATE (`tenant_id` = 현재 테넌트) 2. 이름 번역은 PLT `i18n_text` 저장 3. 감사로그 4. 단위 캐시 무효화(프로세스 내부 알림) |
| 출력 | unit(id, unit_code, dimension_code, dim_factor, decimals, is_system) |
| 이벤트 | 없음 (§12) |

- 시스템 단위와 차원은 DDL 시드(§14)로 들어간다. 업종 프로파일(`unit.industry_profile`)은 테넌트 생성 시 고객사 단위(예: SHOT)를 추가한다(§7 BR-UNIT-13).

### UNIT-F02 품목 단위·환산

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-UNIT-02 (MD 품목 화면의 "단위" 탭으로도 열림) · `GET/POST /api/v1/unit/item-units`, `PATCH /api/v1/unit/item-units/{id}` |
| 권한 | 조회 `UNIT_VIEW`, 등록·수정 `UNIT_ITEM_MANAGE` |
| 입력 | item_id, unit(코드), factor_to_base 또는 is_variable, pack_parent_unit, 용도 플래그(use_purchase, use_receipt, use_issue, use_production, use_sales, use_shipping_pack), is_default_purchase, is_default_sales, valid_from, valid_to |
| 검증 | ① 품목 존재·활성 (PLT-E012) ② 단위 활성 (UNIT-E014) ③ 단위가 품목 기준 단위와 같음 → 행 불필요 (UNIT-E013) ④ `is_variable = false`이고 공통 환산이 안 되는 단위(기준 단위와 다른 차원 또는 PACKAGE)면 factor_to_base > 0 필수, `is_variable = true`면 factor_to_base 비움 (UNIT-E013) ⑤ 같은 차원이고 공통 환산이 되는 단위(예: 기준 KG에 G)는 계수 입력 금지, 용도 플래그만 허용(factor_to_base 비움) (UNIT-E013) ⑥ 같은 (품목, 단위) 유효기간이 겹침 (UNIT-E013) ⑦ `pack_parent_unit`이 같은 품목의 `item_unit`에 있고, 부모 계수 < 자식 계수, 자식 계수가 부모 계수의 정수배 (UNIT-E013) ⑧ 이미 문서에서 쓰인 행의 factor_to_base 수정 (UNIT-E013 → 새 유효기간 행으로 추가하도록 안내, BR-UNIT-10) ⑨ 기본 구매·판매 단위는 품목·기간당 1개 |
| 처리 | 1. `item_unit` INSERT (입수 변경은 기존 행 `valid_to` = 새 `valid_from` − 1일로 닫고 새 행 INSERT) 2. 감사로그 3. 품목 단위 캐시 무효화 |
| 출력 | 품목 단위 목록(기준 단위 포함, 유효 행만, 계층 정렬) |
| 이벤트 | 없음 |

- 계수 방향은 **항상 기준 단위를 향하는 한 방향**만 저장한다(BR-UNIT-05). "1 BOX = 24 EA"는 BOX 행에 24. 역방향(1 EA = 1/24 BOX)은 계산한다.
- 기준 단위가 큰 단위이고 대상이 작은 단위면 계수는 1보다 작다. 같은 차원은 공통 환산으로 처리하므로 행이 필요 없다.

### UNIT-F03 LOT 실측 환산

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 서비스 `UnitService.registerLotMeasure(cmd)` — INV-F01(입고, 포장 단위 입력), PRD-F04(권취 공정처럼 실측이 생기는 공정 실적)가 같은 트랜잭션에서 호출. 정정은 W-UNIT-03 · `POST /api/v1/unit/lot-measures`, `PATCH /api/v1/unit/lot-measures/{id}` |
| 권한 | 내부 호출은 호출 기능의 권한, 화면 정정은 `UNIT_LOT_MEASURE` |
| 입력 | lot_id, item_id, unit(가변 단위), factor_to_base(1 단위 = f × 기준 단위) 또는 측정 수량(기준 단위)·포장 수, source(MANUAL/SCALE/METER/SUPPLIER), ref_doc_type·ref_doc_id |
| 검증 | ① LOT 존재·같은 품목 (`LotQuery` 조회, 없으면 LOT-E001) ② 단위가 품목의 `item_unit`에 있음 (UNIT-E008) ③ factor_to_base > 0 (PLT-E010) ④ 정정 시: 해당 LOT에 입고·생성 외 재고 트랜잭션이 있으면 정정 불가 (UNIT-E013, 이미 기준 단위로 저장된 수량은 바뀌지 않음) |
| 처리 | 1. `lot_unit_measure` UPSERT (lot_id, unit_id 기준) 2. 정정이면 감사로그 |
| 출력 | lot_unit_measure 행 |
| 이벤트 | 없음 |

- 측정 수량으로 입력하면 계수 = 측정 기준 수량 ÷ 포장 수. 예: COIL 1개 실측 5,230 KG → 1 COIL = 5,230 KG.
- `lot_unit_measure`는 캐시하지 않는다(입고 직후 바로 쓰임).

**중량 기준 개수 환산 (기본값 = 품목 환산, LOT별 수정)**: 주조처럼 중량으로 재서 개수를 얻는 공정은 공정 단위(`op_unit_id`)를 KG로 두고 품목에 `item_unit`(KG, `factor_to_base` = 1 KG당 개수)을 등록한다. 이 값이 **기본값**이다. 개당 중량(예: 25 g)은 화면 표시용으로 `1 ÷ factor_to_base`를 보여 주며 따로 저장하지 않는다. 작업자·반장이 실적 입력(PRD-F04)에서 계수를 고치면 `registerLotMeasure`가 그 LOT의 `lot_unit_measure`(source MANUAL, `ref_doc_type = PROD_REPORT`)에 저장하고, §6.8 환산이 LOT → 품목 순이므로 이후 실적은 수정값으로 계산된다(BR-UNIT-16).

### UNIT-F04 환산 서비스

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 서비스 `UnitService` (모든 파트), 화면 미리보기 `POST /api/v1/unit/conversions` (저장 없음) |
| 권한 | API는 `UNIT_VIEW`. 내부 호출은 권한 검사 없음 |
| 입력 | `Quantity`, 대상 단위, `ConversionContext(tenantId, itemId?, lotId?, asOfDate?, use?)` |
| 검증 | 단위 존재·활성 (UNIT-E014), 정수 단위 소수 입력 (UNIT-E003), 용도 허용 (UNIT-E008), 가변 단위 실측 (UNIT-E004), 환산 경로 (UNIT-E001, UNIT-E002) |
| 처리 | §6.8 환산 알고리즘. 계산은 반올림 없이 수행, 결과를 `roundForStorage`로 6자리 HALF_UP |
| 출력 | `Quantity` (+ API는 `factorPath`: 사용한 계수 출처 LOT/ITEM/COMMON/VIA/DERIVED) |
| 이벤트 | 없음 |

**UnitService 계약**

```
UnitService
  toBase(q: Quantity, ctx): Quantity                    # ctx.itemId 필수. 결과는 저장 반올림 적용
  convert(q: Quantity, to: UnitCode, ctx): Quantity      # 반올림 없음(내부 계산용) — 저장 전 roundForStorage
  fromBase(baseQty: Decimal, to: UnitCode, ctx): Quantity
  factorToBase(unit: UnitCode, ctx): Decimal              # §6.8 단계 4
  roundForStorage(q: Quantity): Quantity                # 소수 6자리 HALF_UP
  roundForDisplay(q: Quantity): Quantity                # unit.decimals, unit.rounding_mode
  formatMixedPack(baseQty, itemId, asOfDate): string    # "2 PLT 5 BOX 5 EA" (unit.display_mixed_pack)
  validateInput(q: Quantity): void                      # 정수 단위 소수 거부 (UNIT-E003)
  validateUse(itemId, unit, use, asOfDate): void         # 용도 허용 (UNIT-E008)
  registerLotMeasure(cmd): LotUnitMeasure                # UNIT-F03
  checkCatchWeight(primary, secondary, itemId, siteId): CwResult    # UNIT-F05
  proportionalQty2(balQty, balQty2, qtyDelta): Decimal  # UNIT-F05

ConversionContext
  tenantId, itemId?, lotId?, asOfDate?, use?            # asOfDate: item_unit 유효기간 조회 기준 (기본: 사이트 현지 오늘)

Quantity      { value: Decimal, unit: UnitCode }   # 같은 단위끼리만 plus/minus, 다르면 예외
DualQuantity  { primary: Quantity, secondary: Quantity? }
```

- `use` 값: PURCHASE, RECEIPT, ISSUE, PRODUCTION, SALES, SHIPPING_PACK. 값이 있으면 `validateUse`를 함께 수행한다.
- 캐시: `unit`, `item_unit`은 테넌트별 캐시(무효화: F01·F02 저장). `lot_unit_measure`는 캐시하지 않는다.

### UNIT-F05 이중 단위 검사

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 서비스 `UnitService.checkCatchWeight`, `proportionalQty2` — INV(입고·조정·출하·post), PRD(실적·생산입고) |
| 권한 | 호출 기능의 권한 |
| 입력 | 기준 수량(qty), 보조 수량(qty2), item_id, site_id / 비례 계산은 잔량 qty·qty2와 변동 수량 |
| 검증 | ① 이중 단위 품목인데 보조 수량 없음: 이동·불출·투입(비례 계산 업무)이 아니면 `unit.catch_weight_check`에 따라 경고 또는 UNIT-E015 ② 편차 = \|qty2 − qty × cw_expected_factor\| ÷ (qty × cw_expected_factor) × 100 이 `cw_tolerance_pct` 초과 → OFF 무시 / WARN 경고(409) / BLOCK UNIT-E006 ③ 이중 단위 품목이 아닌데 보조 수량 입력 (PLT-E010) |
| 처리 | 검사 결과 반환(저장 없음). 비례 계산: `qty2Delta = roundForStorage(qtyDelta × balQty2 ÷ balQty)`. 단, `|qtyDelta| = balQty`(잔량 전부)이면 `qty2Delta = −balQty2` (BR-UNIT-09) |
| 출력 | `CwResult { ok, deviationPct, expectedQty2, level(OK/WARN/BLOCK) }` |
| 이벤트 | 없음 |

**운영 규칙 (v0.1 §8.2 이관)**
1. 품목(MD)에 `catch_weight = true`, `secondary_unit_id`, `cw_expected_factor`(1 기준 단위당 보조 단위 기대값), `cw_tolerance_pct`(허용 편차, 3.0000 = ±3%)를 설정한다.
2. 재고 변동이 생기는 입력(입고, 생산 실적·입고, 출하, 조정)에 **보조 수량 입력란**이 나타난다. 저울 연동(2차) 시 자동 입력.
3. 보조 수량을 입력하지 않는 업무(이동, 불출, 투입, 분할)는 **출발 잔량 행의 비율**(`balance.qty2 ÷ balance.qty`)로 비례 계산한다. v0.1의 "LOT 평균 비율"을 잔량 행 단위로 적용한 것이며 정상 운영에서는 같은 값이다.
4. 재고·트랜잭션은 `qty`와 `qty2`를 함께 저장한다. 보조 수량 합계도 트랜잭션 누적과 같아야 한다(INV-F11 검증).
5. 잔량이 0이 되면 `qty2`도 0으로 맞춘다. 비례 계산 끝자리 오차는 마지막 차감에서 정리한다(BR-UNIT-09).

| 업종 | 기준 단위 | 보조 단위 | 이유 |
|---|---|---|---|
| 원단 | M | KG | 길이로 거래, 원사 투입·수율은 무게 |
| 정유 | KL(15°C) | TON | 부피로 출하, 무게로 정산 |
| 코일 강판 | KG | M | 무게로 구매, 길이로 가공 |
| 육가공·식품 | EA | KG | 개수로 판매, 무게로 가격 |

### UNIT-F06 소요량 계산 지원

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 서비스 `RequirementCalculator.calc(parentQty, bomLine, ctx)` — WO-F03(확정 시 `wo_material` 소요량), PRD-F04(백플러시 수량) |
| 권한 | 호출 기능의 권한 |
| 입력 | parentQty(`Quantity`, 상위 품목), bomLine(bom_header.base_qty·base_unit_id, bom_line.qty_per·unit_id·loss_rate, 자재 item_id), ctx(asOfDate) |
| 검증 | ① parentQty를 상위 품목 기준 단위로 환산 가능 (UNIT-E001) ② 라인 단위 → 자재 기준 단위 환산 가능, 가변 단위 금지 (UNIT-E001, UNIT-E004) ③ base_qty > 0, loss_rate ≥ 0 (PLT-E010) |
| 처리 | 아래 식. 중간 반올림 없음 |
| 출력 | `RequirementResult { lineQty: Quantity(라인 단위, 미반올림), baseQty: Quantity(자재 기준 단위, 미반올림), issueQty: Quantity(자재 기준 단위, 반올림 적용) }` |
| 이벤트 | 없음 |

```
P   = toBase(parentQty, 상위 품목) 를 bom_header.base_unit_id 로 환산         (보통 같은 단위)
필요량(라인 단위)      = P ÷ bom_header.base_qty × bom_line.qty_per × (1 + bom_line.loss_rate)
필요량(자재 기준 단위) = convert(필요량, bom_line.unit → 자재 기준 단위, 자재 품목)
issueQty               = 자재 기준 단위 decimals = 0 이면 unit.requirement_round_integer(기본 CEIL) 로 정수화
                         아니면 roundForStorage(6자리 HALF_UP)
```

- 백플러시는 실적 수량(양품 + 불량, 기준 단위)을 parentQty로 넘긴다. 실제 차감 LOT 선택은 PRD·INV가 한다.
- BOM 헤더 `base_qty`·`base_unit_id`로 "100 M당 원사 30 KG"을 그대로 저장할 수 있다.

### UNIT-F07 기준정보 단위 검증 (MD 훅)

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | MD가 정의한 SPI `MasterDataValidator`의 UNIT 구현체 `UnitMasterDataValidator`. MD-F01(품목), MD-F03(BOM), MD-F05(라우팅), MD-F13(엑셀 일괄 등록) 저장 트랜잭션 안에서 MD가 호출 |
| 권한 | MD 기능의 권한 |
| 입력 | 변경 전·후 엔티티(item / bom_header + bom_line / routing_operation) |
| 검증 | 아래 표 순서대로. 첫 오류에서 중단하지 않고 행별 오류 목록을 모아 돌려준다(엑셀 일괄 등록 대응) |
| 처리 | 저장 없음. 결과 `ValidationResult { errors[{field, code, args}], warnings[] }`를 MD에 반환, MD가 오류 응답 |
| 출력 | ValidationResult |
| 이벤트 | 없음 |

| 대상 | 순서 | 검사 | 오류 |
|---|---|---|---|
| item | 1 | `base_unit_id` 단위 존재·활성 | UNIT-E014 |
| item | 2 | 기준 단위가 PACKAGE 차원 아님 (BR-UNIT-03) | UNIT-E009 |
| item | 3 | `catch_weight = true`면 `secondary_unit_id`·`cw_expected_factor` > 0 필수, `cw_tolerance_pct` 0~100 | UNIT-E010 |
| item | 4 | 보조 단위 차원 ≠ 기준 단위 차원, 보조 단위가 PACKAGE 아님 | UNIT-E010 |
| item | 5 | 기준 단위 변경 시 `UnitUsageProbe` 결과 사용 중 아님 (BR-UNIT-04) | UNIT-E007 |
| item | 6 | 이중 단위 해제(`catch_weight` true → false) 시에도 5와 같은 사용 검사 | UNIT-E007 |
| bom_header | 7 | `base_unit_id`가 상위 품목 기준 단위로 환산 가능, `base_qty` > 0 | UNIT-E001 |
| bom_line | 8 | 라인 `unit_id`가 자재 기준 단위로 품목·공통 환산 가능 (LOT 실측 없이) | UNIT-E001 |
| bom_line | 9 | 라인 단위가 가변 단위(`item_unit.is_variable`) 아님 | UNIT-E004 |
| bom_line | 10 | `loss_rate` ≥ 0 | PLT-E010 |
| routing_operation | 11 | `op_unit_id`(NULL 제외)가 생산 품목 기준 단위로 환산 가능 (BR-UNIT-11). 가변 단위는 허용하되 "실적 시 LOT 실측 필요" 경고 | UNIT-E005 |

**`UnitUsageProbe` SPI** (기준 단위 잠금 판단, UNIT이 정의)

```
UnitUsageProbe
  usage(tenantId, itemId): UsageResult { inUse: bool, reasons: [code, count] }
```

| 구현 파트 | 사용 중 판단 |
|---|---|
| INV | `inventory_balance.qty > 0` 행 존재, 또는 DRAFT 입고·OPEN/PICKING 출하 지시 라인 존재 |
| LOT | 종료 상태가 아닌 LOT 존재 (PROCESS 단계 포함) |
| WO | PLANNED·RELEASED·IN_PROGRESS·ON_HOLD 작업지시(생산 품목 또는 자재) 존재, 미결 자재 요청 |

- UNIT은 하위 파트(INV·LOT·WO)를 직접 호출하지 않는다. 각 파트가 `UnitUsageProbe`를 구현해 등록하면 UNIT이 모아서 판단한다(의존성 역전).
- 과거 트랜잭션은 `lot.base_unit_id` 스냅샷으로 해석하므로, 잔량·미결 문서가 없으면 기준 단위를 바꿀 수 있다.

### 6.8 환산 알고리즘 (UNIT-F04 공통)

```
convert(qty, fromUnit, toUnit, ctx{itemId?, lotId?, asOfDate?}) -> Quantity
  1. fromUnit == toUnit                               → 그대로 반환
  2. 같은 차원이고 둘 다 dim_factor 있음            → qty × from.dim_factor ÷ to.dim_factor
  3. itemId 없음                                    → 차원이 다르면 UNIT-E002, 포장 단위면 UNIT-E001
  4. 품목 기준 단위 B 기준 계수 f(u) = factorToBase(u, itemId, lotId, asOfDate):
       ① lot_unit_measure(lotId, u)                   있으면 사용
       ② item_unit(itemId, u, asOfDate 유효)          factor_to_base 있으면 사용 (is_variable 이고 ① 없으면 UNIT-E004,
                                                       factor 없는 용도 전용 행은 ③으로)
       ③ u 와 B 가 같은 차원                         → u.dim_factor ÷ B.dim_factor
       ④ u 와 같은 차원의 item_unit 단위 v 가 있음    → (u.dim_factor ÷ v.dim_factor) × f(v)
       ⑤ DerivedConversionProvider(itemId, lotId, u, B) 가 값을 줌 → 사용
       ⑥ 없음                                        → UNIT-E001
  5. 결과 = qty × f(from) ÷ f(to)
  6. 내부 계산은 Decimal/DECIMAL(최소 38자리 유효숫자)으로 반올림 없이, 저장 시 roundForStorage
```

**예: 원단 품목(기준 M)에서 50 YD → KG**
- f(YD) = 0.9144 (③ 같은 길이 차원)
- f(KG) = 1 ÷ 0.3 = 3.333… (② 품목별 1 KG = 3.333… M, 또는 ⑤ 폭·평량 파생)
- 50 × 0.9144 ÷ 3.333… = 45.72 × 0.3 = **13.716 KG**

**파생 환산 SPI**

```
DerivedConversionProvider        (SPI, 업종 확장)
  supports(itemId, fromUnit, toUnit): bool
  factor(ctx, fromUnit, toUnit): Decimal?      # 구현 예: FabricWidthGsmProvider, PetroleumDensityProvider

VolumeCorrectionProvider         (SPI, 정유)
  toStandardVolume(observed: Quantity, tempC: Decimal, density15: Decimal): Quantity
```

- 원단: `KG per M = 폭(mm) ÷ 1000 × 평량(g/m²) ÷ 1000`. 폭 1,500 mm, 평량 200 g/m² → 1 M = 1.5 m² × 200 g = 300 g = **0.3 KG**. 폭·평량은 `item.ext` 또는 `lot.ext` 속성.
- 정유: `표준 부피 = 관측 부피 × VCF(관측 온도, 밀도)` (ASTM D1250 / API MPMS 11.1), `질량(KG) = 표준 부피(L) × 15°C 밀도(KG/L)`. 밀도는 LOT 속성.

### 6.9 업무별 단위 처리 (다른 파트 참조용)

| 업무 | 담당 | 입력 단위 | 환산 범위 | 저장 | 특이 사항 |
|---|---|---|---|---|---|
| 원자재 입고 | INV-F01 | 구매·포장 단위 | LOT(실측) → 품목 → 공통 | qty, qty2, input_unit, input_qty | 가변 포장 단위면 UNIT-F03 실측 필수 |
| 이동·불출 | INV-F02·F03 | 기준 또는 포장 단위 | LOT → 품목 → 공통 | qty_delta(±) | 이중 단위는 비례 계산 |
| 자재 투입(스캔) | PRD-F03 | BOM 라인 단위 또는 기준 단위 | LOT → 품목 → 공통 | CON(−) | 투입 단위 ≠ 기준 단위면 화면에 둘 다 표시 |
| 자재 투입(백플러시) | PRD-F04 | 계산값 | UNIT-F06 | CON(−) | 정수 단위 자재는 올림 |
| 공정 실적 | PRD-F04 | 공정 `op_unit` | LOT → 품목 → 공통 → 파생 | 기준 단위 + op_good_qty(원본) | |
| 생산입고 | PRD-F05 | (실적에서 자동) | – | PRD(+) | 이중 단위 품목은 보조 수량 입력 |
| 출하 | INV-F07~F09 | 판매·포장 단위 | 품목 → 공통 | SHP(−) | ERP에 판매 단위 수량 회신 |
| 재고 조정 | INV-F04 | 기준 단위 권장 | – | ADJ(±) | |
| 검사 측정값 | QC-F02 | 검사항목 단위 | 공통 | 검사 결과 | 수량과 별도(BR-UNIT-12) |

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-UNIT-01 | 모든 재고·실적 수량은 품목 기준 단위로 저장한다 | 코어 강제 |
| BR-UNIT-02 | 시스템 표준 단위는 고객사가 수정·삭제할 수 없다 | 코어 강제 (저장소 기반 클래스 + 서비스) |
| BR-UNIT-03 | 품목 기준 단위는 PACKAGE 차원일 수 없다 | 코어 강제 (UNIT-F07) |
| BR-UNIT-04 | 기준 단위 변경은 재고·진행 중 작업지시·미결 문서가 없을 때만 허용한다 | 코어 강제 (UNIT-F07) |
| BR-UNIT-05 | 품목별 환산은 기준 단위를 향하는 한 방향만 저장한다 | 코어 강제 |
| BR-UNIT-06 | 가변 단위(`is_variable`)로 입력하면 LOT별 실측 환산이 있어야 한다 | 코어 강제 |
| BR-UNIT-07 | 반올림은 저장 시와 표시 시에만 한다 | 설계 규칙 |
| BR-UNIT-08 | 이중 단위 품목의 재고 변동 입력에는 보조 수량이 있어야 한다(이동·불출·투입 제외) | 설정 `unit.catch_weight_check` |
| BR-UNIT-09 | 잔량이 0이 되면 보조 수량도 0으로 정리한다 | 코어 강제 |
| BR-UNIT-10 | 포장 입수(1 BOX = n EA) 변경은 유효기간을 둔 새 행으로 추가한다. 쓰인 행의 계수는 수정하지 않는다 | 코어 강제 |
| BR-UNIT-11 | 라우팅 공정 단위는 생산 품목 기준 단위로 환산 가능해야 한다 | 저장 시 검증 (UNIT-F07) |
| BR-UNIT-12 | 검사 측정값 단위는 재고 단위와 무관하며 검사항목에 정의한다 | 설계 규칙 |
| BR-UNIT-13 | 고객사 단위 코드는 시스템 단위 코드와 같을 수 없다 | 코어 강제 (트리거 + 서비스) |
| BR-UNIT-14 | 정수 단위(decimals = 0)에는 소수를 입력할 수 없다. 소요량 계산 결과만 올림으로 정수화한다 | 코어 강제 |
| BR-UNIT-15 | BOM 라인 단위는 가변 단위일 수 없다(LOT 실측 없이 계산 불가) | 저장 시 검증 (UNIT-F07) |
| BR-UNIT-16 | 중량 등 다른 차원 단위로 입력한 실적은 `item_unit` 계수를 기본값으로 환산하고, 사용자가 계수를 고치면 그 LOT의 `lot_unit_measure`로 저장해 이후 실적부터 적용한다. 이미 저장된 수량은 바뀌지 않는다. 환산 결과가 정수 단위(decimals = 0)이면 정수로 HALF_UP 반올림하고, 입력 원본은 `op_good_qty`에 남긴다 | UNIT-F03·F04, PRD-F04 |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `unit.industry_profile` | TENANT | 없음 | 초기 시드 프로파일 AUTO / TEXTILE / PETROLEUM / FOOD (§8.1) |
| `unit.qty_compare_epsilon` | TENANT | 0.000001 | 수량 합계 비교 허용 오차 |
| `unit.requirement_round_integer` | TENANT | CEIL | 정수 단위 소요량 정수화 방식 CEIL / HALF_UP |
| `unit.catch_weight_check` | ITEM_SITE | WARN | 보조 수량 누락·편차 초과 시 OFF / WARN / BLOCK |
| `unit.display_mixed_pack` | SITE | true | "2 PLT 5 BOX 5 EA" 혼합 표시 |
| `unit.standard_temperature` | SITE | 15 | 정유 표준 온도(°C). 60°F 기준이면 15.56 |

### 8.1 업종별 프로파일 (시드 기본값)

| 업종 | 품목 유형 | 예 | 기준 단위 | 용도별 단위 | 비고 |
|---|---|---|---|---|---|
| 자동차부품 | RM | 강판 코일 | KG | 구매 TON, 입고 COIL(실측) | 이중 단위(M) 선택 |
| 자동차부품 | RM | 볼트 | EA | 구매 BOX(1,000 EA) | 정수 |
| 자동차부품 | RM | 도료 | KG | 입고 DRUM(200 L, 실측 KG) | 밀도로 L ↔ KG |
| 자동차부품 | SF | 블랭크 | EA | 공정 EA | BOM: 코일 0.85 KG/EA |
| 자동차부품 | FG | 브래킷 | EA | 출하 BOX(24), PLT(960) | 포장 계층 |
| 원단 | RM | 원사 | KG | 구매 KG, 입고 BAG(실측) | |
| 원단 | SF | 생지 | M | 공정 M | 이중 단위 KG |
| 원단 | FG | 가공 원단 | M | 판매 M·YD, 포장 ROLL(실측 M) | 이중 단위 KG, 폭·평량·염색 LOT 속성 |
| 정유 | RM | 원유 | BBL(표준 온도) | 구매 BBL, 정산 TON | 이중 단위 TON |
| 정유 | SF | 중간 유분 | KL(표준 온도) | 공정 BBL(관측) | |
| 정유 | FG | 경유 | KL(표준 온도) | 출하 L·KL, 정산 TON | 이중 단위 TON |
| 식품·화학 | RM | 분말 원료 | KG | 입고 BAG(25 KG) | |
| 식품·화학 | FG | 포장 제품 | EA | 출하 BOX | 이중 단위 KG(정량 검사) |

- 프로파일은 테넌트 생성 시 고객사 단위(SHOT 등)와 품목 단위 템플릿을 넣는다(`tenant_id`가 필요한 데이터이므로 DDL 시드가 아니라 애플리케이션 시드).

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `UNIT_VIEW` | 단위·품목 단위·LOT 실측 조회, 환산 미리보기 | 전체 역할 |
| `UNIT_MANAGE` | 고객사 단위 등록·수정·비활성 | TENANT_ADMIN |
| `UNIT_ITEM_MANAGE` | 품목 단위·환산 등록·수정 | TENANT_ADMIN, MASTER_MGR |
| `UNIT_LOT_MEASURE` | LOT 실측 환산 정정 | TENANT_ADMIN, WAREHOUSE, QC |

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-UNIT-01 | 단위 마스터 | 고객사 관리자 | 차원별 단위 목록(시스템 단위는 잠금 표시), 고객사 단위 추가·비활성, 이름 번역, UN/ECE 코드 |
| W-UNIT-02 | 품목 단위·환산 | 기준정보 담당 | 품목 선택 → 기준·보조 단위(MD 값 표시), 용도별 단위 표(계수, 가변 여부, 용도 체크), 포장 계층 트리, 유효기간 이력, "새 입수 적용" 버튼 |
| W-UNIT-03 | LOT 실측 환산 | 창고, 품질 | LOT 번호로 조회, 단위별 실측 계수·출처·측정자, 정정(사유 필수) |
| W-UNIT-04 | 환산 계산기 | 전체 | 품목·LOT·수량·단위 입력 → 대상 단위 결과와 계수 경로 표시, 소요량 계산 미리보기 |
| (공통 부품) | 수량 입력 컴포넌트 | 모든 화면 | 값 + 단위 선택(품목에 허용된 용도 단위만), 기준 단위 환산 미리보기, 이중 단위 품목은 보조 수량 칸과 편차 표시 |

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| GET | `/api/v1/unit/dimensions` | F01 | – | items[dimensionCode, refUnitCode, name] |
| GET | `/api/v1/unit/units` | F01 | ?dimension=&includeInactive= | items[id, unitCode, dimensionCode, dimFactor, decimals, isSystem, name] |
| POST | `/api/v1/unit/units` | F01 | clientRequestId, unitCode, unitName, dimensionCode, dimFactor, decimals, roundingMode, stdCode, names{lang:value} | id, version |
| PATCH | `/api/v1/unit/units/{id}` | F01 | version, unitName, decimals, roundingMode, stdCode | id, version |
| POST | `/api/v1/unit/units/{id}/deactivate` | F01 | clientRequestId, version | id, isActive |
| GET | `/api/v1/unit/item-units` | F02 | ?itemId=&asOfDate=&use= | items[id, unitCode, factorToBase, isVariable, packParentUnit, uses[], validFrom, validTo] |
| POST | `/api/v1/unit/item-units` | F02 | clientRequestId, itemId, unit, factorToBase, isVariable, packParentUnit, uses[], isDefaultPurchase, isDefaultSales, validFrom, validTo | id, version |
| PATCH | `/api/v1/unit/item-units/{id}` | F02 | version, uses[], validTo, isActive | id, version |
| GET | `/api/v1/unit/lot-measures` | F03 | ?lotId= | items[unitCode, factorToBase, source, measuredAt] |
| POST | `/api/v1/unit/lot-measures` | F03 | clientRequestId, lotId, unit, factorToBase \| measuredQty+packageCount, source, reason | id |
| PATCH | `/api/v1/unit/lot-measures/{id}` | F03 | version, factorToBase, reason | id, version |
| POST | `/api/v1/unit/conversions` | F04 | quantity{value,unit}, toUnit, itemId?, lotId?, asOfDate? | quantity{value,unit}, factorPath, display |
| POST | `/api/v1/unit/catch-weight-checks` | F05 | itemId, quantity, quantity2 | ok, deviationPct, expectedQty2, level |
| POST | `/api/v1/unit/requirements` | F06 | parentItemId, parentQty, bomLineId, asOfDate | lineQty, baseQty, issueQty |

- 조회·계산 API(`conversions`, `catch-weight-checks`, `requirements`)는 저장이 없으므로 `clientRequestId`가 필요 없다.

---

## 12. 이벤트

### 12.1 발행
UNIT은 도메인 이벤트를 발행하지 않는다(기준 문서 §8에 UNIT 이벤트 없음). 단위·품목 단위 캐시 무효화는 같은 프로세스 안의 알림으로 처리한다(여러 서버 운영 시 캐시 TTL 5분 + 저장 서버 즉시 무효화).

### 12.2 구독
없음. UNIT 서비스는 다른 파트가 동기 호출한다.

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| UNIT-E001 | `unit.error.conversion_not_found` | 환산 경로 없음 |
| UNIT-E002 | `unit.error.dimension_mismatch` | 차원이 달라 공통 환산 불가(품목 정보 없음) |
| UNIT-E003 | `unit.error.integer_required` | 정수 단위에 소수 입력 |
| UNIT-E004 | `unit.error.lot_measure_required` | 가변 포장 단위에 LOT 실측값 없음(또는 BOM 라인에 가변 단위 사용) |
| UNIT-E005 | `unit.error.op_unit_not_convertible` | 공정 단위가 생산 품목 기준 단위로 환산되지 않음 |
| UNIT-E006 | `unit.error.catch_weight_out_of_tolerance` | 보조 수량 편차 초과 |
| UNIT-E007 | `unit.error.base_unit_locked` | 재고·미결 문서가 있어 기준 단위(또는 이중 단위 설정) 변경 불가 |
| UNIT-E008 | `unit.error.unit_not_allowed_for_use` | 이 업무(용도)에 허용되지 않은 단위 |
| UNIT-E009 | `unit.error.base_unit_package_not_allowed` | 기준 단위로 포장 차원 단위 사용 불가 |
| UNIT-E010 | `unit.error.catch_weight_setting_invalid` | 이중 단위 설정 오류(보조 단위·기대 비율·허용 편차·차원) |
| UNIT-E011 | `unit.error.system_unit_readonly` | 시스템 표준 단위는 수정 불가 |
| UNIT-E012 | `unit.error.unit_code_duplicate` | 단위 코드 중복(시스템 단위 코드 포함) |
| UNIT-E013 | `unit.error.item_unit_invalid` | 품목 단위 정의 오류(기준 단위 행, 계수 누락·방향, 유효기간 겹침, 포장 계층, 사용된 계수 수정) |
| UNIT-E014 | `unit.error.unit_inactive` | 비활성 단위 사용 또는 사용 중 단위 비활성 |
| UNIT-E015 | `unit.error.catch_weight_qty2_required` | 이중 단위 품목에 보조 수량 누락(BLOCK 설정) |

> 기준 문서 §9는 UNIT 범위를 E001~E008(v0.1 유지)로 적었다. E009~E015는 v1.0에서 추가했다.

---

## 14. DDL

```sql
-- =====================================================================
-- UNIT 단위 (실행 순서: PLT → MD → UNIT → LOT → ...)
-- 사용: PLT 공통 규칙(§14.1) — DECIMAL(18,6)·DECIMAL(38,18), 코드 컬럼 정렬 규칙
-- 참조: MD item(id)
-- =====================================================================

-- ===== 차원 (시스템 공통, tenant_id 항상 NULL) =====
CREATE TABLE unit_dimension (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid,                                   -- 항상 NULL (시스템 공통 행)
    dimension_code  varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- COUNT / MASS / LENGTH / AREA / VOLUME / TIME / ENERGY / RATIO / PACKAGE
    dimension_name  varchar(100) NOT NULL,
    ref_unit_code    varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                                 -- 차원 기준 단위 코드 (PACKAGE 는 NULL)
    sort_order      int NOT NULL DEFAULT 0,
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    CONSTRAINT uq_unit_dimension_code UNIQUE (dimension_code),
    CONSTRAINT ck_unit_dimension_system CHECK (tenant_id IS NULL),
    CONSTRAINT ck_unit_dimension_code CHECK (dimension_code IN
        ('COUNT','MASS','LENGTH','AREA','VOLUME','TIME','ENERGY','RATIO','PACKAGE')),
    CONSTRAINT ck_unit_dimension_ref CHECK ((dimension_code = 'PACKAGE') = (ref_unit_code IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 단위 (시스템 표준: tenant_id NULL, 고객사 단위: tenant_id 값) =====
CREATE TABLE unit (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid,                                   -- NULL = 시스템 표준 단위
    unit_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    unit_name        varchar(100) NOT NULL,                  -- 기본 언어 이름. 번역은 i18n_text(entity_type='UNIT')
    dimension_code  varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    dim_factor      decimal(38,18) CHECK (dim_factor > 0),                               -- 1 단위 = dim_factor × 차원 기준 단위. PACKAGE 는 NULL
    decimals        smallint     NOT NULL DEFAULT 3,
    rounding_mode   varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'HALF_UP',
    std_code        varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                            -- UN/ECE Rec 20
    is_system       boolean AS (tenant_id IS NULL) PERSISTENT,
    is_active       boolean NOT NULL DEFAULT true,
    ext             json NOT NULL DEFAULT '{}',
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    uk_unit_code varchar(78) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), unit_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_unit_code UNIQUE (uk_unit_code),
    CONSTRAINT ck_unit_code_format CHECK (unit_code REGEXP '^[A-Z0-9_-]{1,20}$'),
    CONSTRAINT ck_unit_decimals CHECK (decimals BETWEEN 0 AND 6),
    CONSTRAINT ck_unit_rounding CHECK (rounding_mode IN ('HALF_UP','UP','DOWN')),
    CONSTRAINT ck_unit_factor CHECK (
        (dimension_code = 'PACKAGE' AND dim_factor IS NULL) OR
        (dimension_code <> 'PACKAGE' AND dim_factor IS NOT NULL)),
    CONSTRAINT fk_unit_dimension_code FOREIGN KEY (dimension_code) REFERENCES unit_dimension(dimension_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_unit_dimension ON unit (dimension_code);
CREATE INDEX ix_unit_tenant ON unit (tenant_id);

-- BR-UNIT-13: 고객사 단위 코드는 시스템 단위 코드와 같을 수 없다
DELIMITER //
CREATE TRIGGER trg_unit_code_not_system_ins BEFORE INSERT ON unit FOR EACH ROW
BEGIN
    IF NEW.tenant_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM unit s WHERE s.tenant_id IS NULL AND s.unit_code = NEW.unit_code
    ) THEN
        SIGNAL SQLSTATE '23000' SET MESSAGE_TEXT = 'UNIT-E012 unit code duplicates system unit';
    END IF;
END//
CREATE TRIGGER trg_unit_code_not_system_upd BEFORE UPDATE ON unit FOR EACH ROW
BEGIN
    IF NEW.tenant_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM unit s WHERE s.tenant_id IS NULL AND s.unit_code = NEW.unit_code
    ) THEN
        SIGNAL SQLSTATE '23000' SET MESSAGE_TEXT = 'UNIT-E012 unit code duplicates system unit';
    END IF;
END//
DELIMITER ;


-- ===== 품목별 환산과 용도 =====
CREATE TABLE item_unit (
    id                   uuid        PRIMARY KEY,
    tenant_id            uuid NOT NULL,
    item_id              uuid NOT NULL,
    unit_id               uuid NOT NULL,
    factor_to_base       decimal(38,18) CHECK (factor_to_base > 0),                                  -- 1 unit = factor × 품목 기준 단위. 가변·공통 환산 단위는 NULL
    is_variable          boolean NOT NULL DEFAULT false,        -- ROLL, COIL 처럼 LOT마다 다름 → lot_unit_measure 필수
    pack_parent_unit_id   uuid,            -- 포장 계층 표시용 (PLT 의 부모 = BOX)
    use_purchase         boolean NOT NULL DEFAULT false,
    use_receipt          boolean NOT NULL DEFAULT false,
    use_issue            boolean NOT NULL DEFAULT false,        -- 투입·불출·BOM
    use_production       boolean NOT NULL DEFAULT false,
    use_sales            boolean NOT NULL DEFAULT false,
    use_shipping_pack    boolean NOT NULL DEFAULT false,
    is_default_purchase  boolean NOT NULL DEFAULT false,
    is_default_sales     boolean NOT NULL DEFAULT false,
    valid_from           date        NOT NULL DEFAULT DATE '1900-01-01',
    valid_to             date,                                      -- NULL = 계속 유효 (포함 날짜)
    is_active            boolean NOT NULL DEFAULT true,
    ext                  json NOT NULL DEFAULT '{}',
    created_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by           uuid NOT NULL,
    updated_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by           uuid NOT NULL,
    version              int NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_unit UNIQUE (tenant_id, item_id, unit_id, valid_from),
    CONSTRAINT ck_item_unit_variable CHECK (NOT (is_variable AND factor_to_base IS NOT NULL)),
    CONSTRAINT ck_item_unit_period CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_item_unit_parent CHECK (pack_parent_unit_id IS NULL OR pack_parent_unit_id <> unit_id),
    CONSTRAINT fk_item_unit_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_item_unit_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id),
    CONSTRAINT fk_item_unit_pack_parent_unit_id FOREIGN KEY (pack_parent_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 고정 계수 필수 여부(PACKAGE 차원 단위는 is_variable 또는 factor 필수)는 unit 차원 조회가 필요하므로 서비스(UNIT-F02)에서 검증
CREATE INDEX ix_item_unit_item ON item_unit (tenant_id, item_id);

-- ===== LOT별 실측 환산 =====
CREATE TABLE lot_unit_measure (
    id              uuid        PRIMARY KEY,
    tenant_id       uuid NOT NULL,
    site_id         uuid NOT NULL,
    lot_id          uuid NOT NULL,                  -- ref: lot(id)  (LOT 파트가 UNIT 뒤에 생성되어 FK 없음)
    item_id         uuid NOT NULL,
    unit_id          uuid NOT NULL,
    factor_to_base  decimal(38,18) NOT NULL CHECK (factor_to_base > 0),                  -- 예: 1 ROLL = 98.5 M
    source          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    measured_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    measured_by     uuid NOT NULL,
    ref_doc_type    varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                           -- RECEIPT / PROD_REPORT / MANUAL_FIX
    ref_doc_id      uuid,
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    CONSTRAINT uq_lot_unit_measure UNIQUE (tenant_id, lot_id, unit_id),
    CONSTRAINT ck_lot_unit_measure_source CHECK (source IN ('MANUAL','SCALE','METER','SUPPLIER')),
    CONSTRAINT fk_lot_unit_measure_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_lot_unit_measure_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_lot_unit_measure_item ON lot_unit_measure (tenant_id, item_id);
```

```sql
-- ===== 시드: 차원 (시스템 공통) =====
INSERT INTO unit_dimension (id, tenant_id, dimension_code, dimension_name, ref_unit_code, sort_order, created_by, updated_by) VALUES
 ('00000000-0000-7000-8000-00000000d001', NULL, 'COUNT',   '개수',   'EA',   1, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d002', NULL, 'MASS',    '질량',   'KG',   2, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d003', NULL, 'LENGTH',  '길이',   'M',    3, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d004', NULL, 'AREA',    '면적',   'M2',   4, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d005', NULL, 'VOLUME',  '부피',   'L',    5, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d006', NULL, 'TIME',    '시간',   'SEC',  6, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d007', NULL, 'ENERGY',  '에너지', 'KWH',  7, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d008', NULL, 'RATIO',   '비율',   'PCT',  8, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d009', NULL, 'PACKAGE', '포장',   NULL,   9, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000');

-- ===== 시드: 시스템 표준 단위 (tenant_id NULL) =====
INSERT INTO unit (id, tenant_id, unit_code, unit_name, dimension_code, dim_factor, decimals, std_code, created_by, updated_by)
SELECT v.id, NULL, v.code, v.name, v.dim, v.factor, v.dec_, v.std,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT '00000000-0000-7000-8000-000000000101' AS id, 'EA' AS code, '개' AS name, 'COUNT' AS dim, '1' AS factor, 0 AS dec_, 'C62' AS std
  UNION ALL SELECT '00000000-0000-7000-8000-000000000102', 'PR', '쌍', 'COUNT', '2', 0, 'PR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000103', 'DZ', '다스', 'COUNT', '12', 0, 'DZN'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000111', 'MG', '밀리그램', 'MASS', '0.000001', 0, 'MGM'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000112', 'G', '그램', 'MASS', '0.001', 1, 'GRM'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000113', 'KG', '킬로그램', 'MASS', '1', 3, 'KGM'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000114', 'TON', '톤(미터톤)', 'MASS', '1000', 3, 'TNE'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000115', 'LB', '파운드', 'MASS', '0.45359237', 3, 'LBR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000121', 'MM', '밀리미터', 'LENGTH', '0.001', 1, 'MMT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000122', 'CM', '센티미터', 'LENGTH', '0.01', 1, 'CMT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000123', 'M', '미터', 'LENGTH', '1', 2, 'MTR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000124', 'IN', '인치', 'LENGTH', '0.0254', 2, 'INH'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000125', 'FT', '피트', 'LENGTH', '0.3048', 2, 'FOT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000126', 'YD', '야드', 'LENGTH', '0.9144', 2, 'YRD'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000131', 'M2', '제곱미터', 'AREA', '1', 3, 'MTK'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000132', 'FT2', '제곱피트', 'AREA', '0.09290304', 2, 'FTK'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000133', 'YD2', '제곱야드', 'AREA', '0.83612736', 2, 'YDK'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000141', 'ML', '밀리리터', 'VOLUME', '0.001', 0, 'MLT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000142', 'L', '리터', 'VOLUME', '1', 3, 'LTR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000143', 'KL', '킬로리터', 'VOLUME', '1000', 3, 'KLT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000144', 'M3', '세제곱미터', 'VOLUME', '1000', 3, 'MTQ'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000145', 'GAL', '갤런(US)', 'VOLUME', '3.785411784', 3, 'GLL'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000146', 'BBL', '배럴(US, 석유)', 'VOLUME', '158.987294928', 3, 'BLL'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000151', 'SEC', '초', 'TIME', '1', 0, 'SEC'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000152', 'MIN', '분', 'TIME', '60', 2, 'MIN'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000153', 'HR', '시간', 'TIME', '3600', 2, 'HUR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000161', 'KWH', '킬로와트시', 'ENERGY', '1', 3, 'KWH'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000171', 'PCT', '퍼센트', 'RATIO', '1', 3, 'P1'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000172', 'PPM', 'ppm', 'RATIO', '0.0001', 1, '59'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000181', 'BOX', '박스', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000182', 'PLT', '팔레트', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000183', 'ROLL', '롤', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000184', 'COIL', '코일', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000185', 'DRUM', '드럼', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000186', 'BAG', '포대', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000187', 'REEL', '릴', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000188', 'SET', '세트', 'PACKAGE', NULL, 0, 'SET') AS v;
```

- 시드의 `created_by`·`updated_by`는 시스템 사용자 `00000000-0000-0000-0000-000000000000`이다(PLT 시스템 계정과 맞춘다).
- 표준 단위 id는 고정 값이다. MD·테스트 시드가 EA·KG 등을 id로 참조할 수 있다.
- 공유 테이블 규칙(PLT §4.1): **조회는 `tenant_id IS NULL OR tenant_id = 현재 테넌트`, 쓰기는 `tenant_id = 현재 테넌트`만** 허용한다. PLT의 공유 저장소 기반 클래스(`SharedRepository`)가 이 조건을 모든 쿼리에 붙인다(MariaDB에는 RLS가 없다). 그래서 고객사는 시스템 단위를 바꿀 수 없다(BR-UNIT-02). 시드는 마이그레이션 계정(`mes_owner`)으로 넣는다.
- 기간 겹침 방지(BR-UNIT-10)는 DB 제약(MariaDB에는 기간 배타 제약이 없다) 대신 서비스에서 검증한다.

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-UNIT-01 | 공통 환산: 2.5 KG → G | 2,500 G |
| TS-UNIT-02 | 공통 환산(영미 단위): 50 YD → M | 45.72 M |
| TS-UNIT-03 | 포장 계층 출하: 브래킷(EA), 1 BOX = 24, 1 PLT = 960, 출하 2 PLT 5 BOX | 2×960 + 5×24 = **2,040 EA** 차감, input = 2 PLT, 5 BOX(2행) |
| TS-UNIT-04 | 정수 단위 소수 입력: 볼트 3.5 EA | UNIT-E003 |
| TS-UNIT-05 | 소요량 올림: 볼트 0.31 EA/개 × 120개 | 37.2 → **38 EA** (issueQty), baseQty 37.2 |
| TS-UNIT-06 | 차원 간 BOM 계산: 블랭크 1,000 EA, 코일 0.85 KG/EA, 로스 3% | 1,000 × 0.85 × 1.03 = **875.5 KG** |
| TS-UNIT-07 | LOT별 실측: 원단 ROLL 입고, ROLL-0012 실측 98.5 M, 30.1 KG | lot_unit_measure(ROLL = 98.5), qty = 98.5 M, qty2 = 30.1 KG |
| TS-UNIT-08 | 이중 단위 편차 검사: 위 ROLL, 기대 0.3 KG/M, 허용 ±3% | 기대 29.55 KG, 편차 (30.1 − 29.55) ÷ 29.55 = +1.86% → 통과 |
| TS-UNIT-09 | 이중 단위 편차 초과: 같은 ROLL, 실측 31.0 KG | 편차 1.45 ÷ 29.55 = +4.91% → WARN(409) 또는 BLOCK 시 UNIT-E006 |
| TS-UNIT-10 | 이중 단위 부분 이동: ROLL-0012에서 40 M 이동 | qty2 = 40 × (30.1 ÷ 98.5) = **12.223350 KG**(6자리), 남은 58.5 M · 17.876650 KG |
| TS-UNIT-11 | 이어서 남은 58.5 M 전부 이동 | qty2 = −17.876650 (비례 계산 대신 잔량 전부, BR-UNIT-09), 출발 잔량 0 · 0 |
| TS-UNIT-12 | 파생 환산(원단): 폭 1,500 mm, 평량 200 g/m², 50 YD → KG | 45.72 M × 0.3 = **13.716 KG** |
| TS-UNIT-13 | 가변 단위 실측 누락: ROLL로 입고, 실측 없음 | UNIT-E004 |
| TS-UNIT-14 | 정유 표준 부피·질량: 관측 1,000 BBL, VCF 0.9875(예시값), 밀도 0.845 KG/L | 표준 987.5 BBL = 156,999.954 L ≈ **157.000 KL**, 질량 ≈ **132.665 TON** |
| TS-UNIT-15 | 공정 단위 실적: 사출 커버, 1 SHOT = 4 EA, 실적 250 SHOT | 기준 1,000 EA 저장, op_good_qty = 250 |
| TS-UNIT-16 | 포장 입수 변경: 2027-01-01부터 1 BOX = 20 EA (새 행) | asOfDate 2026-12-31 문서는 24, 2027-01-01 이후 문서는 20 적용. 기존 행 valid_to = 2026-12-31 |
| TS-UNIT-17 | 기준 단위 변경 시도: 재고 있는 품목 | UnitUsageProbe(INV) inUse → UNIT-E007 |
| TS-UNIT-18 | 반올림 누적: 기준 KG, 1 EA = 0.333333333333333333 KG 품목을 1 EA씩 3번 투입 | 건별 0.333333 KG 저장, 합계 0.999999 KG. 1 KG과 차이 0.000001 ≤ `unit.qty_compare_epsilon` → 같다고 판정, LOT 잔량 0 정리 규칙으로 마감 |
| TS-UNIT-19 | 기준 단위를 BOX로 품목 저장 | UNIT-E009 |
| TS-UNIT-20 | 이중 단위 품목: 기준 M, 보조 CM | 같은 길이 차원 → UNIT-E010 |
| TS-UNIT-21 | 고객사 단위 코드 "KG" 등록 | UNIT-E012 (트리거·서비스) |
| TS-UNIT-22 | 고객사 사용자가 시스템 단위 EA의 decimals 수정 | UNIT-E011 (저장소 기반 클래스가 시스템 행 쓰기를 거부) |
| TS-UNIT-23 | 라우팅 공정 단위 KG, 생산 품목 브래킷(EA, KG 환산 없음) | UNIT-E005 |
| TS-UNIT-24 | 혼합 표시: 브래킷 2,045 EA | "2 PLT 5 BOX 5 EA" (1,920 + 120 + 5) |
| TS-UNIT-25 | 역방향 표시: 25 EA → BOX | 25 ÷ 24 = **1.041667 BOX**(저장 반올림), 표시는 혼합 "1 BOX 1 EA" |
| TS-UNIT-26 | BOM 기준 수량: 커버 1,000 EA, BOM base_qty 100 EA, 수지 2.5 KG, 로스 2% | 1,000 ÷ 100 × 2.5 × 1.02 = **25.5 KG** |
| TS-UNIT-27 | BOM 라인 단위 ROLL(가변) 저장 | UNIT-E004 |
| TS-UNIT-28 | 같은 차원 경유 환산: 원단(기준 M), item_unit KG = 3.333…M, 입력 500 G | f(G) = (0.001 ÷ 1) × 3.333… = 0.003333… → 500 G = **1.666667 M** |
| TS-UNIT-29 | 용도 외 단위: 볼트(구매 BOX만 허용)를 출하 단위 BOX로 입력 | UNIT-E008 |
| TS-UNIT-30 | 다른 테넌트의 고객사 단위 조회 | 저장소 기반 클래스가 `tenant_id` 조건을 붙여 0건, 시스템 단위는 조회됨 |
| TS-UNIT-31 | 나사 `item_unit` KG = 40(1 KG = 40 EA), 주조 실적 28.3 KG, LOT 실측 없음 | 기본값 40 적용, 1,132 EA(정수 HALF_UP), 원본 28.3 KG 보존, 개당 중량 표시 25 g |
| TS-UNIT-32 | 같은 LOT에서 계수를 38로 수정 후 실적 19 KG | `lot_unit_measure` KG = 38(MANUAL, PROD_REPORT) 저장, 722 EA. 수정 전 보고 수량은 그대로 |
| TS-UNIT-33 | 나사에 `item_unit` KG 행이 없고 LOT 실측도 없는 상태에서 KG 실적 | UNIT-E001, 화면은 W-UNIT-02 등록 안내 |

> TS-UNIT-14의 VCF 값은 계산 흐름을 보여주기 위한 예시다. 실제 값은 ASTM D1250 표준 표로 계산한다.
> 검산: 987.5 × 158.987294928 = 156,999.953741 L. × 0.845 = 132,664.960911 KG.

---

## 16. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-UNIT-01 | 포장 단위(BOX, ROLL 등)의 국제 표준 코드: UN/ECE Rec 20과 Rec 21(포장 코드) 중 선택 | EDI 연동 | 검토 |
| OI-UNIT-02 | 고객사별 단위 코드 별칭("EA" 대신 "PCS") 허용 방식 | 화면 표시, ERP | 2차 |
| OI-UNIT-03 | 기준 단위를 사이트별로 다르게 둘 필요(현재안: 품목당 하나) | item vs item_site | 현재안 유지 |
| OI-UNIT-04 | 정유 질량: 공기 중 vs 진공 중 질량 | 정유 정산 | 업종 확장 시 |
| OI-UNIT-05 | 화학·제약 함량(PCT) 보정 투입량 계산 | BOM 계산 | 3차 |
| OI-UNIT-06 | 환산 계수 변경 뒤 과거 보고서 재계산 기준 | 보고서 | 현재안: 저장된 기준 단위 수량 사용 |
| OI-UNIT-07 | 시간 단위(표준시간, 사이클타임)를 같은 단위 마스터로 관리 | 라우팅, OEE | 현재안: 같은 마스터 |
| OI-UNIT-08 | 시스템 단위를 고객사별로 숨기는 방법(현재: 수정 불가, 숨김 설정 미정) | W-UNIT-01 | 검토 |
| OI-UNIT-09 | `item.cw_tolerance_pct` 표기(3.0000 = 3%)가 기준 문서 비율 규칙(`rate` 0.0300 = 3%)과 다름. MD 컬럼 정의와 함께 확정 | MD·UNIT-F05 | MD와 협의 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v0.1 | 2026-12-02 | SPEC-UOM-001 최초 작성 (archive) |
| v1.0 | 2026-12-03 | 통합본 작성. 9개 파트 체계로 재구성: 품목·BOM·라우팅 단위 컬럼은 MD 소유로 이관(ALTER 제거), UNIT 소유 테이블 4개로 정리, `lot_unit_measure` FK 제거(DDL 순서), 공통 컬럼·RLS·시드 추가, UNIT-F01~F07 기능 명세, `MasterDataValidator` 구현·`UnitUsageProbe` SPI, 오류 코드 E009~E015, 테스트 시나리오 확장 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
| v1.3 | 2026-12-07 | 중량 기반 개수 환산 추가(D-PRD-08): 공정 단위가 KG 등 다른 차원이면 item_unit 계수를 기본값으로 쓰고 LOT별 수정값은 lot_unit_measure로 저장. BR-UNIT-16, 주조 예시, TS-UNIT-31~33. 스키마 변경 없음. |
