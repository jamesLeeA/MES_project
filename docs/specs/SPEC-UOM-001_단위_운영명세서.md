# SPEC-UOM-001 단위(UOM) 운영명세서: 자재 · 반제품 · 공정상 제품 · 완제품

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-UOM-001 |
| 버전 | v0.1 (초안) |
| 상태 | 작성 중, 계속 보완 |
| 작성일 | 2026-12-02 |
| 관련 문서 | [SPEC-LOT-001 자재 LOT · 공정 LOT 운영명세서](./SPEC-LOT-001_자재LOT_공정LOT_운영명세서.md) |
| 대상 독자 | 기획, DB 설계, 백엔드·프런트엔드 개발, 구축 컨설턴트 |

> 표기 규칙
> - `BR-UOM-xx`: 비즈니스 규칙, `UOM-Exxx`: 오류 코드, `CFG-UOM-xx`: 설정 항목, `OI-UOM-xx`: 미결 사항
> - 환산 계수는 **"1 대상 단위 = f × 기준 단위"** 방향으로 표기합니다. 예: `1 BOX = 24 EA` → f = 24
> - DDL은 PostgreSQL 16 기준입니다.

---

## 목차
1. [목적과 범위](#1-목적과-범위)
2. [용어 정의](#2-용어-정의)
3. [설계 원칙](#3-설계-원칙)
4. [전체 구조](#4-전체-구조)
5. [단위 마스터](#5-단위-마스터)
6. [환산 체계](#6-환산-체계)
7. [품목 유형별 단위 운영](#7-품목-유형별-단위-운영)
8. [이중 단위 (Catch Weight)](#8-이중-단위-catch-weight)
9. [업무 처리별 단위 처리](#9-업무-처리별-단위-처리)
10. [정밀도와 반올림](#10-정밀도와-반올림)
11. [업종별 프로파일](#11-업종별-프로파일)
12. [DB 설계](#12-db-설계)
13. [프로그램 구조](#13-프로그램-구조)
14. [비즈니스 규칙](#14-비즈니스-규칙)
15. [설정 항목](#15-설정-항목)
16. [오류 코드](#16-오류-코드)
17. [테스트 시나리오 (계산 예 포함)](#17-테스트-시나리오-계산-예-포함)
18. [미결 사항](#18-미결-사항)
19. [변경 이력](#19-변경-이력)

---

## 1. 목적과 범위

### 1.1 목적
- 자동차부품, 원단, 정유 등 **단위 체계가 서로 다른 업종**을 하나의 MES 코어로 지원하기 위한 단위 운영 기준을 정의합니다.
- 자재(RM), 반제품(SF), 공정상 제품(WIP), 완제품(FG)이 각 업무 단계에서 어떤 단위로 입력·저장·표시되는지 정의합니다.
- DB 설계와 단위 환산 프로그램의 기준 문서로 씁니다.

### 1.2 범위

| 포함 | 제외 (확장 모듈) |
|---|---|
| 단위 마스터, 차원, 정밀도 | 정유 온도 보정 계산 로직 자체 → 업종 확장(인터페이스만 정의) |
| 공통·품목별·LOT별 환산 | 원가·금액 단위(통화) |
| 품목의 용도별 단위(구매·투입·공정·판매·포장) | 설비 계측값 단위 변환(설비 모듈) |
| 이중 단위(실측 보조 수량) | |
| 입고·불출·투입·실적·입고·출하·BOM 계산의 단위 처리 | |

---

## 2. 용어 정의

| 용어 | 정의 |
|---|---|
| 차원 (dimension) | 단위가 측정하는 물리량 종류. 개수, 질량, 길이, 면적, 부피, 시간, 에너지, 포장, 비율 |
| 기준 단위 (base UOM) | 품목의 **재고·저장 단위**. 품목당 하나. 모든 재고 수량은 이 단위로 저장 |
| 용도별 단위 | 구매, 입고, 투입, 공정, 판매, 포장 등 업무별로 쓰는 단위. 입력 시 기준 단위로 환산 |
| 보조 단위 (secondary UOM) | 이중 단위 품목에서 기준 단위와 함께 **실측값을 따로 기록**하는 단위 |
| 공통 환산 | 물리적으로 고정된 환산. 1 KG = 1000 G |
| 품목별 환산 | 품목마다 정해진 환산. FG-100: 1 BOX = 24 EA |
| LOT별 환산 | LOT마다 실측으로 정해지는 환산. ROLL-0012: 1 ROLL = 98.5 M |
| 파생 환산 | 품목·LOT 속성으로 계산하는 차원 간 환산. 원단 폭·평량으로 M ↔ KG |
| 공정 단위 (op UOM) | 라우팅 공정에서 실적을 입력하고 표시하는 단위 |
| 정밀도 | 단위의 소수 자릿수. EA = 0, KG = 3 등 |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-01 | **저장은 항상 기준 단위**입니다. 입력 단위와 입력 수량은 원본으로 함께 남깁니다 | 집계·재고 계산 단순화, 감사 추적 |
| P-02 | 단위는 **차원**을 가집니다. 같은 차원은 공통 계수로, 다른 차원은 품목·LOT·파생 환산으로만 바꿉니다 | 잘못된 환산(EA → KG를 1:1로) 방지 |
| P-03 | 환산 조회 순서는 **LOT → 품목 → 공통 → 파생** 입니다 | 가장 구체적인 값을 우선 |
| P-04 | 수량은 float이 아니라 **고정 소수(numeric)**로 계산·저장합니다 | 반올림 오차 방지 |
| P-05 | 프로그램에서 수량은 **값 + 단위**(`Quantity`)로만 주고받습니다. 단위 없는 숫자를 넘기지 않습니다 | 단위 누락 버그 방지 |
| P-06 | 고정 비율로 환산되지 않는 품목은 **이중 단위**로 실측값을 함께 저장합니다 | 원단, 정유, 육가공 대응 |
| P-07 | 단위 코드는 내부 코드를 쓰고, 국제 표준 코드(UN/ECE Rec 20)를 매핑 컬럼으로 둡니다. 표시명은 다국어입니다 | ERP·EDI 연동, 다국어 |
| P-08 | 업종 고유 계산(온도 보정 등)은 **SPI로 분리**합니다 | 코어 단순성 유지 |

---

## 4. 전체 구조

### 4.1 개념 모델

```mermaid
erDiagram
    UOM_DIMENSION ||--o{ UOM : "차원"
    UOM ||--o{ ITEM : "기준 단위"
    UOM ||--o{ ITEM : "보조 단위"
    ITEM ||--o{ ITEM_UOM : "품목별 환산·용도"
    UOM ||--o{ ITEM_UOM : ""
    LOT ||--o{ LOT_UOM_MEASURE : "LOT별 실측 환산"
    UOM ||--o{ LOT_UOM_MEASURE : ""
    ROUTING_OPERATION }o--|| UOM : "공정 단위"
    BOM_LINE }o--|| UOM : "소요량 단위"
    INVENTORY_TXN }o--|| UOM : "입력 단위"
```

### 4.2 수량이 흐르는 방식

```
 사용자 입력                     환산 서비스                       저장
 ─────────────                  ───────────────                  ─────────────────────────────
 2 BOX  (출하 단위)    ──▶  LOT? → 품목(1 BOX=24 EA) →  ──▶  qty_delta = -48 (EA, 기준 단위)
                              공통 → 파생                       input_uom = BOX, input_qty = 2
 98.5 M + 30.1 KG(실측) ──▶  기준 단위 M, 보조 단위 KG   ──▶  qty = 98.5 (M), qty2 = 30.1 (KG)
```

---

## 5. 단위 마스터

### 5.1 차원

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

> 차원 기준 단위는 같은 차원 안의 환산 계산용입니다. 품목의 기준 단위(재고 단위)와는 다른 개념입니다.

### 5.2 표준 단위 기본 데이터 (시스템 제공)

`dim_factor` = 1 단위 = dim_factor × 차원 기준 단위. 모두 정의상 정확한 값입니다.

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
| BOX | 박스 | PACKAGE | – | 0 | (포장 코드, OI-UOM-01) |
| PLT | 팔레트 | PACKAGE | – | 0 | |
| ROLL | 롤 | PACKAGE | – | 0 | |
| COIL | 코일 | PACKAGE | – | 0 | |
| DRUM | 드럼 | PACKAGE | – | 0 | |
| BAG | 포대 | PACKAGE | – | 0 | |
| REEL | 릴 | PACKAGE | – | 0 | |
| SET | 세트 | PACKAGE | – | 0 | SET |

- 고객사는 자기 단위를 추가할 수 있습니다(`tenant_id`가 있는 행). 시스템 표준 단위(`tenant_id IS NULL`)는 고객사가 수정할 수 없습니다(BR-UOM-02).
- SET은 구성이 품목마다 다르므로 PACKAGE 차원으로 둡니다(1 SET = 품목별 환산).

### 5.3 다국어 표시
- 단위 이름과 기호는 공통 다국어 테이블(`i18n_text`)에 저장합니다. 예: `KG` → ko "킬로그램", en "Kilogram", vi "Kilôgam".
- 화면에는 기본적으로 **코드(기호)**를 표시하고, 툴팁·보고서에 이름을 표시합니다.

---

## 6. 환산 체계

### 6.1 세 가지 범위와 파생 환산

| 범위 | 저장 위치 | 예 | 누가 정하나 |
|---|---|---|---|
| 공통 | `uom.dim_factor` (같은 차원) | 1 KG = 1000 G, 1 YD = 0.9144 M | 시스템 |
| 품목별 | `item_uom.factor_to_base` | FG-100: 1 BOX = 24 EA / RM-COIL: 1 EA(블랭크) = 0.85 KG | 기준정보 담당 |
| LOT별 | `lot_uom_measure.factor_to_base` | ROLL-0012: 1 ROLL = 98.5 M | 입고·생산 시 실측 |
| 파생 | SPI `DerivedConversionProvider` | 원단: 폭·평량으로 M → KG / 정유: 밀도·온도로 L → KG | 업종 확장 |

### 6.2 환산 알고리즘

```
convert(qty, fromUom, toUom, itemId?, lotId?) -> Quantity
  1. fromUom == toUom                        → 그대로 반환
  2. 같은 차원이고 둘 다 dim_factor 있음     → qty × from.dim_factor ÷ to.dim_factor
  3. 품목이 없음                              → UOM-E001 (차원이 다르거나 포장 단위)
  4. 품목 기준 단위 B로 각각 환산 계수 구하기:
       f(u) = factorToBase(u, itemId, lotId)
         ① lot_uom_measure(lotId, u)           있으면 사용
         ② item_uom(itemId, u)                  있으면 사용 (is_variable 이면 ①이 필수 → UOM-E004)
         ③ u 와 B 가 같은 차원                  → u.dim_factor ÷ B.dim_factor
         ④ u 와 같은 차원의 item_uom 단위 v 가 있음 → (u.dim_factor ÷ v.dim_factor) × f(v)
         ⑤ DerivedConversionProvider(itemId, lotId, u, B) 가 값을 줌 → 사용
         ⑥ 없음                                  → UOM-E001
  5. 결과 = qty × f(from) ÷ f(to)
  6. 내부 계산은 정밀도 손실 없이(numeric, 최소 18자리) 수행, 저장 시 §10 반올림
```

**예: 원단 품목(기준 단위 M)에서 50 YD → KG**
- f(YD) = 0.9144 (③, 같은 길이 차원)
- f(KG) = 1 ÷ 0.3 = 3.333… (②, 품목별 1 KG = 3.333 M, 또는 ⑤ 폭·평량 파생)
- 50 × 0.9144 ÷ 3.333… = 45.72 × 0.3 = **13.716 KG**

### 6.3 환산 계수 방향 규칙
- 업무에서 말하는 방향 그대로 저장합니다: "1 BOX = 24 EA"는 BOX 행에 24. 역방향(1 EA = 1/24 BOX)은 저장하지 않고 계산합니다.
- 기준 단위가 큰 단위이고 대상이 작은 단위면 계수는 1보다 작습니다: 기준 단위 KG, 대상 G → `item_uom`에 둘 필요 없이 공통 환산으로 처리.
- 순환 정의(1 BOX = 24 EA, 1 EA = 0.05 BOX처럼 서로 모순)를 막기 위해 **품목별 환산은 항상 기준 단위를 향하는 한 방향만** 저장합니다(BR-UOM-05).

---

## 7. 품목 유형별 단위 운영

### 7.1 단위 용도 매트릭스

| 용도 | 자재 RM | 반제품 SF | 공정상 제품 WIP | 완제품 FG |
|---|---|---|---|---|
| 기준(재고) 단위 | 필수 | 필수 | 생산 품목의 기준 단위를 그대로 사용 | 필수 |
| 구매 단위 | 주로 사용 | 외주 시 | – | 상품(구매 판매) 시 |
| 입고 포장 단위 | ROLL, COIL, DRUM 등 | – | – | – |
| 투입(BOM·불출) 단위 | 주로 사용 | 주로 사용 | – | 세트 구성 시 |
| 공정 단위 | – | 공정별 `op_uom` | 공정별 `op_uom` | 공정별 `op_uom` |
| 생산 실적 단위 | – | 필수 | 필수 | 필수 |
| 판매·출하 단위 | 드묾 | 드묾 | – | 필수 |
| 출하 포장 단위 | – | – | – | BOX, PLT 등 |
| 보조 단위(이중) | 필요 시 | 필요 시 | 생산 품목 설정을 따름 | 필요 시 |

### 7.2 자재 (RM)

```
구매 단위 ──(ERP 발주)──▶ 입고 입력 단위 ──(환산)──▶ 기준 단위로 재고 저장 ──▶ 투입 단위로 BOM 차감
 예) TON                 COIL 3개 (실측 KG)          KG                            KG
```

- 입고 시 포장 단위(COIL, ROLL, DRUM)로 입력하면 **LOT별 실측값**을 함께 입력받아 `lot_uom_measure`를 만듭니다(예: COIL-01 = 5,230 KG).
- 구매 단위와 기준 단위가 다르면 ERP 연동 시 입고 수량을 구매 단위로 되돌려 보낼 수 있도록 입력 단위·수량을 보존합니다(P-01).
- 투입 단위는 BOM에 정의된 단위를 따르며, 차감은 항상 기준 단위로 합니다.

### 7.3 공정상 제품 (WIP)

- WIP LOT의 수량은 **생산 품목(작업지시 품목)의 기준 단위**로 저장합니다(SPEC-LOT-001 `lot.qty`).
- 공정마다 현장에서 쓰는 단위가 다를 수 있으므로 라우팅 공정에 `op_uom`을 둡니다. 실적 입력은 `op_uom`으로 받고 기준 단위로 환산해 저장하며, 입력값은 `wip_op_record.op_good_qty`에 원본으로 남깁니다.
- `op_uom`은 생산 품목의 기준 단위로 환산 가능해야 합니다. 라우팅 저장 시 검증합니다(UOM-E005).

| 업종 | 생산 품목(기준 단위) | 공정 | op_uom | 환산 근거 |
|---|---|---|---|---|
| 원단 | 가공 원단 (M) | 제직 → 염색 → 검단·권취 | M → M → ROLL | 권취 공정은 ROLL별 실측 길이를 LOT별 환산으로 기록 |
| 정유 | 경유 (KL, 15°C 기준) | 증류 → 수첨 → 저장 | BBL(관측) → BBL → KL | 파생 환산(온도·밀도), 정유 SPI |
| 자동차부품 | 브래킷 (EA) | 프레스 → 용접 → 도장 | EA → EA → EA | 단위 변화 없음 |
| 사출 | 커버 (EA) | 사출 → 조립 | SHOT → EA | 품목별 1 SHOT = 4 EA (캐비티 수) |

> 사출의 SHOT처럼 공정 전용 단위는 PACKAGE 차원의 고객사 단위로 추가하고 품목별 환산을 정의합니다.

### 7.4 반제품 (SF)

- 반제품은 독립 품목이므로 자기 기준 단위를 가집니다. 생산 실적은 자기 라우팅의 마지막 공정 `op_uom`으로 입력되어 기준 단위로 저장됩니다.
- 상위 품목 BOM에서 반제품을 투입할 때는 BOM 라인 단위로 소요량을 계산하고 반제품 기준 단위로 차감합니다.
- 예: 반제품 "블랭크"(기준 EA)를 코일(기준 KG)로 만드는 경우, 블랭크 BOM: 블랭크 1 EA당 코일 0.85 KG, 로스 3%.

### 7.5 완제품 (FG)

- 생산 실적은 기준 단위(대부분 EA)로 저장합니다.
- 출하는 출하 포장 단위로 지시·피킹할 수 있습니다. 품목별 환산(1 BOX = 24 EA, 1 PLT = 40 BOX)으로 기준 단위 수량을 계산합니다.
- 포장 계층(EA → BOX → PLT)은 `item_uom`에 각각 **기준 단위 기준 계수**로 저장합니다: BOX = 24, PLT = 960. 계층 관계는 `pack_parent_uom_id`로 표시합니다(화면에서 "2 PLT 5 BOX" 같은 혼합 표시용).

---

## 8. 이중 단위 (Catch Weight)

### 8.1 언제 쓰나
기준 단위와 다른 단위 사이의 비율이 **LOT이나 거래마다 달라서**, 두 값을 모두 실측으로 관리해야 할 때 씁니다.

| 업종 | 기준 단위 | 보조 단위 | 이유 |
|---|---|---|---|
| 원단 | M | KG | 길이로 거래하지만 원사 투입·수율은 무게로 관리 |
| 정유 | KL(15°C) | TON | 부피로 출하, 무게로 정산 |
| 코일 강판 | KG | M | 무게로 구매, 길이로 가공 |
| 육가공·식품 | EA | KG | 개수로 판매, 무게로 가격 산정 |

### 8.2 운영 규칙
1. 품목에 `catch_weight = true`, `secondary_uom_id`, `cw_expected_factor`(기대 비율, 1 기준 단위당 보조 단위), `cw_tolerance_pct`(허용 편차)를 설정합니다.
2. 재고 변동이 생기는 모든 입력(입고, 생산 실적, 출하, 조정)에서 **보조 수량 입력란**이 나타납니다. 계량기·저울 연동 시 자동 입력합니다.
3. 입력값 검증: `|qty2 − qty × cw_expected_factor| ÷ (qty × cw_expected_factor) ≤ cw_tolerance_pct`. 벗어나면 `CFG-UOM-04`에 따라 경고 또는 차단(UOM-E006).
4. 보조 수량을 입력하지 않는 업무(예: 이동)에서는 **LOT의 평균 비율**(`lot.qty2 ÷ lot.qty`)로 비례 계산합니다.
5. 재고와 트랜잭션은 `qty`와 `qty2`를 함께 저장합니다. 보조 수량의 합계도 트랜잭션 누적과 일치해야 합니다.
6. LOT의 잔량이 0이 되면 `qty2`도 0으로 맞춥니다. 비례 계산으로 생긴 끝자리 오차는 마지막 차감에서 정리합니다(BR-UOM-09).

---

## 9. 업무 처리별 단위 처리

| 업무 | 입력 단위 | 환산 범위 | 저장 | 특이 사항 |
|---|---|---|---|---|
| 원자재 입고 | 구매·포장 단위 | LOT(실측) → 품목 → 공통 | qty(기준), qty2, input_uom, input_qty | 포장 단위 입력 시 LOT별 실측 필수 |
| 이동·불출 | 기준 또는 포장 단위 | LOT → 품목 → 공통 | qty_delta(±) | 이중 단위는 평균 비율로 qty2 계산 |
| 자재 투입 (스캔) | BOM 라인 단위 또는 기준 단위 | LOT → 품목 → 공통 | CON qty_delta(−) | 투입 단위 ≠ 기준 단위면 화면에 둘 다 표시 |
| 자재 투입 (백플러시) | 계산값 | BOM 계산(§9.1) | CON | 정수 단위 자재는 올림 |
| 공정 실적 | 공정 `op_uom` | LOT → 품목 → 공통 → 파생 | 기준 단위 + op_good_qty(원본) | |
| 생산입고 | (실적에서 자동) | – | PRD | 이중 단위 품목은 보조 수량 입력 |
| 출하 | 판매·포장 단위 | 품목 → 공통 | SHP | ERP로 판매 단위 수량 회신 |
| 재고 조정 | 기준 단위 권장 | – | ADJ | |
| 검사 측정값 | 검사항목 단위 | 공통 | 검사 결과 테이블 | 수량과 별도. 규격도 같은 단위 |

### 9.1 BOM 소요량 계산

```
필요량(투입 단위) = 생산 수량(상위 품목 기준 단위) ÷ BOM 기준 수량 × 라인 소요량 × (1 + 로스율)
필요량(자재 기준 단위) = convert(필요량, 라인 단위 → 자재 기준 단위, 자재 품목)
불출·백플러시 수량 = 자재 기준 단위 정밀도로 반올림. 단, 자재 기준 단위가 정수(decimals = 0)이면 올림(CEIL)
```

- 상위 품목 생산 수량이 기준 단위가 아닌 단위로 입력되었다면 먼저 상위 품목 기준 단위로 환산합니다.
- BOM 헤더에는 `base_qty`와 `base_uom_id`(상위 품목 기준 단위)를 둡니다. "100 M당 원사 30 KG" 같은 표현을 그대로 저장할 수 있습니다.

---

## 10. 정밀도와 반올림

| 항목 | 규칙 |
|---|---|
| DB 저장 | 수량 `numeric(18,6)` (`qty_t`), 환산 계수 `numeric(38,18)` (`factor_t`) |
| 내부 계산 | 고정 소수 연산(예: Java BigDecimal, C# decimal, Python Decimal, JS는 decimal 라이브러리). float/double 금지 |
| 저장 시 반올림 | 기준 단위 수량은 소수 6자리 HALF_UP |
| 표시 | 단위의 `decimals`로 반올림 표시. 단위별 `rounding_mode`(HALF_UP 기본) |
| 정수 단위 입력 | `decimals = 0` 단위는 소수 입력 거부(UOM-E003) |
| 정수 단위 소요량 | 올림(CEIL). 예: 볼트 소요 37.2 EA → 38 EA |
| 정수 포장 단위 표시 | 기준 단위 수량을 포장 단위로 바꾸면 소수가 될 수 있습니다(예: 25 EA = 1.041667 BOX). 저장은 기준 단위로 하므로 문제없고, 화면은 소수 또는 혼합 표시(1 BOX 1 EA)로 보여줍니다 |
| 합계 비교 | 허용 오차 `CFG-UOM-02`(기본 0.000001) 이내면 같다고 봄 |

> 원칙: **반올림은 저장할 때와 표시할 때 한 번씩만** 합니다. 계산 도중에는 반올림하지 않습니다(BR-UOM-07).

---

## 11. 업종별 프로파일

구축 시작 시 업종 프로파일을 불러와 단위·환산 기본값을 채웁니다(설정 데이터 시드).

### 11.1 자동차부품

| 품목 유형 | 예 | 기준 단위 | 용도별 단위 | 비고 |
|---|---|---|---|---|
| RM | 강판 코일 | KG | 구매 TON, 입고 COIL(실측) | 이중 단위(M) 선택 |
| RM | 볼트 | EA | 구매 BOX(1,000 EA) | 정수 |
| RM | 도료 | KG | 입고 DRUM(200 L, 실측 KG) | 밀도로 L ↔ KG |
| SF | 블랭크 | EA | 공정 EA | BOM: 코일 0.85 KG/EA |
| FG | 브래킷 | EA | 출하 BOX(24), PLT(960) | 포장 계층 |

### 11.2 원단

| 품목 유형 | 예 | 기준 단위 | 용도별 단위 | 비고 |
|---|---|---|---|---|
| RM | 원사 | KG | 구매 KG, 입고 BAG(실측) | |
| RM | 염료 | KG | DRUM | |
| SF | 생지 | M | 공정 M | 이중 단위 KG |
| FG | 가공 원단 | M | 판매 M 또는 YD, 포장 ROLL(실측 M) | 이중 단위 KG, 속성: 폭(mm)·평량(g/m²)·염색 LOT |

파생 환산(원단 SPI): `KG per M = 폭(mm) ÷ 1000 × 평량(g/m²) ÷ 1000`
예: 폭 1,500 mm, 평량 200 g/m² → 1 M = 1.5 m² × 200 g = 300 g = **0.3 KG**

### 11.3 정유

| 품목 유형 | 예 | 기준 단위 | 용도별 단위 | 비고 |
|---|---|---|---|---|
| RM | 원유 | BBL(표준 온도) | 구매 BBL, 정산 TON | 이중 단위 TON |
| RM | 첨가제 | KG | DRUM | |
| SF | 중간 유분 | KL(표준 온도) | 공정 BBL(관측) | |
| FG | 경유 | KL(표준 온도) | 출하 L, KL, 정산 TON | 이중 단위 TON |

- 관측 부피 → 표준 부피(15°C 또는 60°F): `표준 부피 = 관측 부피 × VCF(관측 온도, 밀도)`. VCF는 ASTM D1250(API MPMS 11.1) 표준을 따르며, **정유 SPI**(`VolumeCorrectionProvider`)가 계산합니다.
- 표준 부피 → 질량: `질량(KG) = 표준 부피(L) × 15°C 밀도(KG/L)`. 밀도는 LOT(탱크·배치) 속성으로 기록합니다.
- 진공 중 질량과 공기 중 질량 구분은 미결 사항입니다(OI-UOM-04).

### 11.4 식품·화학 (참고)

| 품목 유형 | 기준 단위 | 비고 |
|---|---|---|
| RM 분말 원료 | KG | 입고 BAG(25 KG) |
| RM 액상 원료 | KG | 입고 L·DRUM, 밀도로 환산 |
| FG 포장 제품 | EA | 이중 단위 KG(정량 검사), 출하 BOX |
| 함량 관리 | 원료 함량 PCT를 LOT 속성으로 두고 투입량 보정(확장, OI-UOM-05) |

---

## 12. DB 설계

### 12.1 DDL

```sql
-- ===== 도메인 (qty_t 는 SPEC-LOT-001 과 공통, 한 번만 생성) =====
CREATE DOMAIN qty_t    AS numeric(18,6);
CREATE DOMAIN factor_t AS numeric(38,18) CHECK (VALUE > 0);

-- ===== 차원 =====
CREATE TABLE uom_dimension (
    code          varchar(10) PRIMARY KEY,      -- COUNT / MASS / LENGTH / AREA / VOLUME / TIME / ENERGY / RATIO / PACKAGE
    ref_uom_code  varchar(10)                   -- 차원 기준 단위 (PACKAGE 는 NULL)
);

-- ===== 단위 =====
CREATE TABLE uom (
    id             uuid PRIMARY KEY,
    tenant_id      uuid,                        -- NULL = 시스템 표준 단위
    code           varchar(10) NOT NULL,
    dimension      varchar(10) NOT NULL REFERENCES uom_dimension(code),
    dim_factor     factor_t,                    -- 1 단위 = dim_factor × 차원 기준 단위. PACKAGE 는 NULL
    decimals       smallint    NOT NULL DEFAULT 3 CHECK (decimals BETWEEN 0 AND 6),
    rounding_mode  varchar(10) NOT NULL DEFAULT 'HALF_UP',   -- HALF_UP / UP / DOWN
    std_code       varchar(10),                 -- UN/ECE Rec 20
    active         boolean     NOT NULL DEFAULT true,
    CONSTRAINT uq_uom_code UNIQUE NULLS NOT DISTINCT (tenant_id, code),
    CONSTRAINT ck_uom_factor CHECK (
        (dimension = 'PACKAGE' AND dim_factor IS NULL) OR
        (dimension <> 'PACKAGE' AND dim_factor IS NOT NULL)
    )
);
-- 이름·기호는 공통 다국어 테이블: i18n_text(entity_type='UOM', entity_id, field, lang, value)

-- ===== 품목 단위 속성 (item 확장 컬럼) =====
ALTER TABLE item ADD COLUMN base_uom_id          uuid NOT NULL REFERENCES uom(id);
ALTER TABLE item ADD COLUMN catch_weight         boolean NOT NULL DEFAULT false;
ALTER TABLE item ADD COLUMN secondary_uom_id     uuid REFERENCES uom(id);
ALTER TABLE item ADD COLUMN cw_expected_factor   factor_t;          -- 1 기준 단위당 보조 단위 기대값
ALTER TABLE item ADD COLUMN cw_tolerance_pct     numeric(7,4);      -- 예: 3.0000 = ±3%
ALTER TABLE item ADD CONSTRAINT ck_item_cw CHECK (
    NOT catch_weight OR (secondary_uom_id IS NOT NULL AND cw_expected_factor IS NOT NULL)
);

-- ===== 품목별 환산과 용도 =====
CREATE TABLE item_uom (
    id                   uuid PRIMARY KEY,
    tenant_id            uuid        NOT NULL,
    item_id              uuid        NOT NULL REFERENCES item(id),
    uom_id               uuid        NOT NULL REFERENCES uom(id),
    factor_to_base       factor_t,              -- 1 uom = factor × 기준 단위. is_variable 이면 NULL 가능(LOT 실측 필수)
    is_variable          boolean     NOT NULL DEFAULT false,   -- ROLL, COIL 처럼 LOT마다 다름
    pack_parent_uom_id   uuid REFERENCES uom(id),              -- 포장 계층 표시용 (PLT의 부모 = BOX)
    use_purchase         boolean     NOT NULL DEFAULT false,
    use_receipt          boolean     NOT NULL DEFAULT false,
    use_issue            boolean     NOT NULL DEFAULT false,   -- 투입·불출
    use_production       boolean     NOT NULL DEFAULT false,
    use_sales            boolean     NOT NULL DEFAULT false,
    use_shipping_pack    boolean     NOT NULL DEFAULT false,
    is_default_purchase  boolean     NOT NULL DEFAULT false,
    is_default_sales     boolean     NOT NULL DEFAULT false,
    valid_from           date,                                 -- 포장 입수 변경 이력 대응
    valid_to             date,
    CONSTRAINT uq_item_uom UNIQUE (item_id, uom_id, valid_from),
    CONSTRAINT ck_item_uom_factor CHECK (is_variable OR factor_to_base IS NOT NULL)
);
CREATE INDEX ix_item_uom_item ON item_uom (item_id);

-- ===== LOT별 실측 환산 =====
CREATE TABLE lot_uom_measure (
    lot_id          uuid     NOT NULL REFERENCES lot(id),
    uom_id          uuid     NOT NULL REFERENCES uom(id),
    tenant_id       uuid     NOT NULL,
    factor_to_base  factor_t NOT NULL,         -- 예: 1 ROLL = 98.5 M
    measured_at     timestamptz NOT NULL DEFAULT now(),
    measured_by     uuid     NOT NULL,
    source          varchar(10) NOT NULL DEFAULT 'MANUAL',  -- MANUAL / SCALE / METER / SUPPLIER
    PRIMARY KEY (lot_id, uom_id)
);

-- ===== BOM 단위 =====
ALTER TABLE bom_header ADD COLUMN base_qty      qty_t NOT NULL DEFAULT 1;
ALTER TABLE bom_header ADD COLUMN base_uom_id   uuid  NOT NULL REFERENCES uom(id);   -- 상위 품목 기준 단위
ALTER TABLE bom_line   ADD COLUMN qty_per       qty_t NOT NULL;
ALTER TABLE bom_line   ADD COLUMN uom_id        uuid  NOT NULL REFERENCES uom(id);   -- 라인 소요량 단위
ALTER TABLE bom_line   ADD COLUMN loss_rate     numeric(7,4) NOT NULL DEFAULT 0;     -- 0.0300 = 3%

-- ===== 라우팅 공정 단위 =====
ALTER TABLE routing_operation ADD COLUMN op_uom_id uuid REFERENCES uom(id);          -- NULL = 품목 기준 단위

-- ===== 트랜잭션·LOT 수량 컬럼 (SPEC-LOT-001 테이블과 동일) =====
-- lot.qty, lot.qty2, lot.base_uom_id
-- inventory_balance.qty, qty2
-- inventory_txn.qty_delta, qty2_delta, input_uom_id, input_qty
-- wip_op_record.op_uom_id, op_good_qty
```

### 12.2 품목 저장 시 검증 (애플리케이션)
- 기준 단위는 PACKAGE 차원일 수 없습니다(BR-UOM-03).
- `catch_weight = true`면 보조 단위의 차원이 기준 단위와 달라야 합니다.
- 기준 단위 변경은 재고·미결 트랜잭션이 없을 때만 허용합니다(BR-UOM-04).
- 고객사 단위 코드는 시스템 표준 단위 코드와 같을 수 없습니다(DB 제약으로는 막히지 않으므로 저장 시 검증).

---

## 13. 프로그램 구조

### 13.1 값 객체

```
Quantity
  value: Decimal            # 고정 소수
  uom:   UomCode
  # 연산은 같은 단위끼리만 허용, 다르면 예외
  plus(other: Quantity): Quantity
  minus(other: Quantity): Quantity
  isZero(): bool

DualQuantity
  primary:   Quantity       # 기준 단위
  secondary: Quantity?      # 보조 단위 실측 (이중 단위 품목)
```

### 13.2 환산 서비스 인터페이스

```
UomService
  convert(q: Quantity, to: UomCode, ctx: ConversionContext): Quantity
  toBase(q: Quantity, ctx): Quantity                        # ctx.itemId 필수
  fromBase(baseQty: Decimal, to: UomCode, ctx): Quantity
  factorToBase(uom: UomCode, ctx): Decimal                  # §6.2 단계 4
  roundForStorage(q: Quantity): Quantity                    # 6자리 HALF_UP
  roundForDisplay(q: Quantity): Quantity                    # uom.decimals, rounding_mode
  validateInput(q: Quantity): void                          # 정수 단위 검사 (UOM-E003)
  checkCatchWeight(primary, secondary, itemId): Result      # §8.2 허용 편차

ConversionContext
  tenantId, itemId?, lotId?, asOfDate?                      # asOfDate: item_uom 유효기간 조회용

DerivedConversionProvider   (SPI)
  supports(itemId, fromUom, toUom): bool
  factor(ctx, fromUom, toUom): Decimal?
  # 구현 예: FabricWidthGsmProvider, PetroleumDensityProvider

VolumeCorrectionProvider    (SPI, 정유)
  toStandardVolume(observed: Quantity, tempC: Decimal, density15: Decimal): Quantity
```

### 13.3 서비스 경계 규칙
1. API는 수량을 `{ "value": "2", "uom": "BOX" }` 형태(문자열 값)로 받습니다.
2. 애플리케이션 서비스 진입 직후 `toBase`로 환산하고, 이후 도메인 로직은 기준 단위만 다룹니다.
3. 입력 원본(`input_uom`, `input_qty`)은 트랜잭션 저장 시 함께 넘깁니다.
4. 응답은 기준 단위 수량과 함께, 요청한 표시 단위가 있으면 환산 값을 같이 돌려줍니다.

### 13.4 캐시
- `uom`, `item_uom` 은 변경이 드물어 테넌트별 캐시(무효화: 기준정보 저장 이벤트).
- `lot_uom_measure` 는 캐시하지 않습니다(입고 직후 바로 쓰임).

### 13.5 구현 체크리스트
- [ ] 수량 컬럼에 float/double 타입 사용 금지 (DB, 코드 모두)
- [ ] 단위 없는 숫자 수량을 서비스 사이에 넘기지 않음
- [ ] 환산 실패는 예외로 처리, 0이나 1로 대체하지 않음
- [ ] 정수 단위 올림 규칙은 소요량 계산에만 적용
- [ ] 화면 입력란 옆에 단위 선택(품목에 허용된 용도별 단위만)과 기준 단위 환산값 미리보기

---

## 14. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-UOM-01 | 모든 재고 수량은 품목 기준 단위로 저장합니다 | 코어 강제 |
| BR-UOM-02 | 시스템 표준 단위는 고객사가 수정·삭제할 수 없습니다. 비활성만 가능합니다 | 코어 강제 |
| BR-UOM-03 | 품목 기준 단위는 PACKAGE 차원일 수 없습니다 | 코어 강제 |
| BR-UOM-04 | 기준 단위 변경은 재고·진행 중 작업지시·미결 문서가 없을 때만 허용합니다 | 코어 강제 |
| BR-UOM-05 | 품목별 환산은 기준 단위를 향하는 한 방향만 저장합니다 | 코어 강제 |
| BR-UOM-06 | `is_variable` 단위로 입력하면 LOT별 실측 환산이 있어야 합니다 | 코어 강제 |
| BR-UOM-07 | 반올림은 저장 시와 표시 시에만 합니다 | 설계 규칙 |
| BR-UOM-08 | 이중 단위 품목의 재고 변동 입력에는 보조 수량이 있어야 합니다(이동 제외) | 설정(경고/차단) |
| BR-UOM-09 | LOT 잔량이 0이 되면 보조 수량도 0으로 정리합니다 | 코어 강제 |
| BR-UOM-10 | 포장 입수(1 BOX = n EA) 변경은 유효기간을 둔 새 행으로 추가합니다. 기존 행은 수정하지 않습니다 | 코어 강제 |
| BR-UOM-11 | 라우팅 공정 단위는 생산 품목 기준 단위로 환산 가능해야 합니다 | 저장 시 검증 |
| BR-UOM-12 | 검사 측정값 단위는 재고 단위와 무관하며 검사항목에 정의합니다 | 설계 규칙 |

---

## 15. 설정 항목

| ID | 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|---|
| CFG-UOM-01 | `industry_profile` | 테넌트 | 없음 | 초기 시드 프로파일(AUTO, TEXTILE, PETROLEUM, FOOD) |
| CFG-UOM-02 | `qty_compare_epsilon` | 테넌트 | 0.000001 | 수량 비교 허용 오차 |
| CFG-UOM-03 | `requirement_round_integer` | 테넌트 | CEIL | 정수 단위 소요량 반올림 방식 |
| CFG-UOM-04 | `catch_weight_check` | 품목 | WARN | 보조 수량 편차 초과 시 OFF/WARN/BLOCK |
| CFG-UOM-05 | `display_mixed_pack` | 사이트 | true | "2 PLT 5 BOX" 혼합 표시 |
| CFG-UOM-06 | `standard_temperature` | 사이트 | 15°C | 정유 표준 온도 (15°C / 60°F) |

---

## 16. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| UOM-E001 | `uom.error.conversion_not_found` | 환산 경로 없음 |
| UOM-E002 | `uom.error.dimension_mismatch` | 차원이 달라 공통 환산 불가 |
| UOM-E003 | `uom.error.integer_required` | 정수 단위에 소수 입력 |
| UOM-E004 | `uom.error.lot_measure_required` | 가변 포장 단위에 LOT 실측값 없음 |
| UOM-E005 | `uom.error.op_uom_not_convertible` | 공정 단위가 품목 기준 단위로 환산되지 않음 |
| UOM-E006 | `uom.error.catch_weight_out_of_tolerance` | 보조 수량 편차 초과 |
| UOM-E007 | `uom.error.base_uom_locked` | 재고가 있어 기준 단위 변경 불가 |
| UOM-E008 | `uom.error.uom_not_allowed_for_use` | 이 업무에 허용되지 않은 단위 |

---

## 17. 테스트 시나리오 (계산 예 포함)

| ID | 시나리오 | 입력 | 기대 결과 |
|---|---|---|---|
| TS-UOM-01 | 공통 환산 | 2.5 KG → G | 2,500 G |
| TS-UOM-02 | 공통 환산(영미 단위) | 50 YD → M | 45.72 M |
| TS-UOM-03 | 포장 계층 출하 | 브래킷(EA), 1 BOX = 24, 1 PLT = 960, 출하 2 PLT 5 BOX | 2×960 + 5×24 = **2,040 EA** 차감, input = 2 PLT 5 BOX(2행) |
| TS-UOM-04 | 정수 단위 소수 입력 | 볼트 3.5 EA | UOM-E003 |
| TS-UOM-05 | 소요량 올림 | 볼트 소요 0.31 EA/개 × 120개 | 37.2 → **38 EA** |
| TS-UOM-06 | 차원 간 BOM 계산 | 블랭크 1,000 EA, 코일 0.85 KG/EA, 로스 3% | 1,000 × 0.85 × 1.03 = **875.5 KG** |
| TS-UOM-07 | LOT별 실측 | 원단 ROLL 입고, ROLL-0012 실측 98.5 M, 30.1 KG | lot_uom_measure(ROLL = 98.5), qty = 98.5 M, qty2 = 30.1 KG |
| TS-UOM-08 | 이중 단위 편차 검사 | 위 ROLL, 기대 0.3 KG/M, 허용 ±3% | 기대 29.55 KG, 편차 +1.86% → 통과 |
| TS-UOM-09 | 이중 단위 편차 초과 | 같은 ROLL, 실측 31.0 KG | 편차 +4.91% → WARN 또는 UOM-E006 |
| TS-UOM-10 | 이중 단위 부분 이동 | ROLL-0012에서 40 M 이동 | qty2 = 40 × (30.1 ÷ 98.5) = 12.223350 KG(6자리) |
| TS-UOM-11 | 파생 환산(원단) | 폭 1,500 mm, 평량 200 g/m², 50 YD → KG | 45.72 M × 0.3 = **13.716 KG** |
| TS-UOM-12 | 가변 단위 실측 누락 | ROLL로 입고, 실측 없음 | UOM-E004 |
| TS-UOM-13 | 정유 표준 부피·질량 | 관측 1,000 BBL, VCF 0.9875(예시값), 밀도 0.845 KG/L | 표준 987.5 BBL = 156,999.954 L ≈ **157.000 KL**, 질량 ≈ **132.665 TON** |
| TS-UOM-14 | 공정 단위 실적 | 사출 커버, 1 SHOT = 4 EA, 실적 250 SHOT | 기준 1,000 EA 저장, op_good_qty = 250 |
| TS-UOM-15 | 포장 입수 변경 | 2027-01-01부터 1 BOX = 20 EA | 이전 날짜 문서는 24, 이후 문서는 20 적용 |
| TS-UOM-16 | 기준 단위 변경 시도 | 재고 있는 품목 | UOM-E007 |
| TS-UOM-17 | 반올림 누적 | 기준 단위 KG, 1 EA = 0.333333333333333333 KG 품목을 1 EA씩 3번 투입 | 건별 0.333333 KG 저장, 합계 0.999999 KG. 1 KG과의 차이가 허용 오차(0.000001) 이내라 같다고 판정, LOT 잔량 0 정리 규칙으로 마감 |

> TS-UOM-13의 VCF 값은 계산 흐름을 보여주기 위한 예시입니다. 실제 값은 ASTM D1250 표준 표로 계산합니다.

---

## 18. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-UOM-01 | 포장 단위(BOX, ROLL 등)의 국제 표준 코드 매핑: UN/ECE Rec 20과 Rec 21(포장 코드) 중 어느 쪽을 쓸지 | EDI 연동 | 검토 |
| OI-UOM-02 | 고객사별 단위 코드 별칭(예: "EA" 대신 "PCS") 허용 방식 | 화면 표시, ERP 연동 | 검토 |
| OI-UOM-03 | 기준 단위를 사이트별로 다르게 둘 필요가 있는지(현재안: 품목당 하나) | item vs item_site | 현재안 유지 |
| OI-UOM-04 | 정유 질량: 공기 중 질량 vs 진공 중 질량 | 정유 정산 | 업종 확장 시 결정 |
| OI-UOM-05 | 화학·제약 함량(PCT) 보정 투입량 계산 | BOM 계산 | 확장 |
| OI-UOM-06 | 단위 환산 이력이 바뀐 뒤 과거 보고서 재계산 기준 | 보고서 | 현재안: 저장된 기준 단위 수량 사용 |
| OI-UOM-07 | 시간 단위(표준시간, 사이클타임)를 같은 단위 마스터로 관리할지 | 라우팅, OEE | 현재안: 같은 마스터 |

---

## 19. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v0.1 | 2026-12-02 | 최초 작성: 차원·단위 마스터, 3단계 + 파생 환산, 품목 유형별 운영, 이중 단위, DDL, 프로그램 구조, 업종 프로파일 |
