# FLOW-UNIT 단위 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-UNIT |
| 버전 | v1.1 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 명세 | [SPEC-UNIT 단위 운영명세서](../05_파트명세/SPEC-UNIT_단위.md) |

> UNIT은 업무 트랜잭션을 만들지 않는 서비스 파트다. 환산·검사·계산(FLOW-UNIT-01~04)은 호출한 파트의 트랜잭션 안에서 실행되며 저장도 이벤트도 없다.
> 저장이 있는 흐름(FLOW-UNIT-05)만 PLT 공통 파이프라인(인증 → 테넌트 설정 → 멱등성 → 검증 → 잠금 → 처리 → 커밋)을 따른다.
> 계수는 "1 대상 단위 = f × 기준 단위" 방향으로만 적는다. 수량은 `Quantity(value, unit)`이며 float는 쓰지 않는다. 반올림은 저장할 때와 표시할 때 한 번씩만 한다.

---

## 1. 처리흐름 목록

| 흐름 ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-UNIT-01 | 수량 입력 → 기준 단위 저장 | UNIT-F04 | 입고·불출·투입·실적·출하 등 수량을 입력하는 모든 업무 |
| FLOW-UNIT-02 | 환산 해석 (LOT → 품목 → 공통 → 경유 → 파생) | UNIT-F04 | `toBase`·`convert`·`fromBase` 호출, 환산 미리보기 API |
| FLOW-UNIT-03 | 이중 단위(보조 수량) 처리 | UNIT-F05 | 입고·조정·출하·생산 실적 입력, 이동·불출·투입(비례 계산) |
| FLOW-UNIT-04 | BOM 소요량 계산 | UNIT-F06 | WO 확정 시 `wo_material` 생성, PRD 백플러시 |
| FLOW-UNIT-05 | 품목 단위·LOT 실측 환산 등록과 기준정보 저장 검증 | UNIT-F02, UNIT-F03, UNIT-F07 | W-UNIT-02 등록, 입고·실적의 실측 기록, MD 품목·BOM·라우팅 저장 |

---

## 2. FLOW-UNIT-01 수량 입력 → 기준 단위 저장

### 목적 / 트리거 / 참여자
- **목적**: 사용자가 입력한 단위 수량을 즉시 품목 기준 단위로 환산해 저장하고, 입력 원본(`input_unit_id`, `input_qty`)을 함께 남긴다.
- **트리거**: 수량을 받는 모든 애플리케이션 서비스 진입 직후(INV-F01·F02·F03·F04·F07, PRD-F03·F04·F05 등).
- **참여자**: 화면 수량 입력 컴포넌트(공통 부품) / 서비스 `UnitService.validateInput`·`validateUse`·`toBase` / 테이블 `unit`, `item_unit`, `lot_unit_measure`(조회), 저장은 INV·PRD·LOT 소유 테이블(`inventory_txn.qty_delta`·`input_unit_id`·`input_qty` 등).

### 흐름도

```mermaid
flowchart TD
    A["API 수량 수신 - value 문자열 + unit"] --> B{"단위가 존재하고 활성인가?"}
    B -->|아니오| E1["UNIT-E014"]
    B -->|예| C{"정수 단위에 소수를 입력했는가?"}
    C -->|예| E2["UNIT-E003"]
    C -->|아니오| D{"업무 용도에 허용된 단위인가?"}
    D -->|아니오| E3["UNIT-E008"]
    D -->|예| F{"입력 단위가 품목 기준 단위와 같은가?"}
    F -->|예| H["환산 없이 그대로 사용"]
    F -->|아니오| G["환산 해석 - FLOW-UNIT-02"]
    G --> G2{"환산 성공?"}
    G2 -->|아니오| E4["UNIT-E001 UNIT-E002 UNIT-E004"]
    G2 -->|예| I["저장 반올림 - 소수 6자리 HALF_UP"]
    H --> I
    I --> J["도메인 로직은 기준 단위만 사용"]
    J --> K["저장 - qty 기준 단위 + input_unit_id + input_qty"]
    K --> L["응답 - 기준 수량 + 표시 단위 환산값"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | API가 수량을 `{ "value": "2", "unit": "BOX" }` 형태(값은 문자열)로 받아 `Quantity`로 변환 | API 계층 | PLT-E010 |
| 2 | 단위 코드 존재·활성 확인 (테넌트별 캐시 사용) | `UnitService` / `unit` | UNIT-E014 |
| 3 | 정수 단위(`decimals = 0`)에 소수 입력 거부 | `UnitService.validateInput` | UNIT-E003 |
| 4 | 업무 용도(PURCHASE, RECEIPT, ISSUE, PRODUCTION, SALES, SHIPPING_PACK)에 허용된 단위인지 확인. 기준 단위는 항상 허용 | `UnitService.validateUse` / `item_unit` | UNIT-E008 |
| 5 | 품목 기준 단위로 환산(`toBase`, ctx에 itemId 필수, 필요 시 lotId·asOfDate) | `UnitService.toBase` | UNIT-E001, UNIT-E002, UNIT-E004 |
| 6 | 결과를 `roundForStorage`(소수 6자리 HALF_UP)로 반올림 | `UnitService.roundForStorage` | – |
| 7 | 호출 업무가 기준 수량과 입력 원본을 함께 저장(예: `qty_delta`, `input_unit_id`, `input_qty`) | INV·PRD·LOT | 호출 업무 오류 |
| 8 | 응답에 기준 단위 수량을 돌려주고, 요청 표시 단위가 있으면 `fromBase`로 환산해 함께 반환 | `UnitService.fromBase`, `roundForDisplay` | UNIT-E001 |

### 트랜잭션·잠금
- 호출 업무의 트랜잭션 안에서 읽기만 한다. UNIT은 잠금을 걸지 않고 자체 커밋도 없다.
- `unit`, `item_unit`은 테넌트별 캐시(저장 서버 즉시 무효화 + TTL 5분)를 쓰고, `lot_unit_measure`는 입고 직후 바로 쓰이므로 캐시하지 않는다.
- 환산 실패는 예외로 처리한다. 0이나 1로 대체하지 않는다(서비스 경계 규칙 5).

### 생성·변경 데이터
- UNIT 테이블 변경 없음.
- 호출 업무가 저장: 기준 단위 수량(`qty`, `qty_delta`), 보조 수량, `input_unit_id`, `input_qty`. 예) 2 BOX 출하 → `qty_delta = -48`(EA), `input_unit = BOX`, `input_qty = 2`.

### 이벤트
- 없음. UNIT은 도메인 이벤트를 발행하지 않는다.

### 시퀀스 다이어그램

```mermaid
sequenceDiagram
    participant UI as 화면 수량 입력
    participant API as 호출 업무 API (예 INV 출하 지시)
    participant U as UnitService
    participant DB as unit, item_unit 캐시
    participant S as 저장 (INV 소유 테이블)
    UI->>API: quantity {value 2, unit BOX}
    API->>U: validateInput, validateUse(SALES)
    U->>DB: 단위·용도 조회
    DB-->>U: 활성, 허용
    API->>U: toBase(Quantity 2 BOX, ctx itemId)
    U->>U: 환산 해석 (FLOW-UNIT-02) 1 BOX = 24 EA
    U-->>API: Quantity 48 EA (6자리 HALF_UP)
    API->>S: 저장 qty 48, input_unit BOX, input_qty 2
    API-->>UI: 기준 수량 48 EA + 표시 단위 환산값
```

---

## 3. FLOW-UNIT-02 환산 해석 (LOT → 품목 → 공통 → 경유 → 파생)

### 목적 / 트리거 / 참여자
- **목적**: 환산 계수를 가장 구체적인 출처부터 찾아(LOT 실측 → 품목 → 공통 → 같은 차원 품목 단위 경유 → 파생) 단위 변환 결과를 만든다.
- **트리거**: `UnitService.toBase`·`convert`·`fromBase`·`factorToBase` 호출, 환산 계산기 W-UNIT-04, `POST /api/v1/unit/conversions`(저장 없음).
- **참여자**: 화면 W-UNIT-04 / 서비스 `UnitService`, SPI `DerivedConversionProvider`·`VolumeCorrectionProvider`(업종 확장) / 테이블 `unit`, `unit_dimension`, `item_unit`, `lot_unit_measure`(조회).

### 흐름도

```mermaid
flowchart TD
    A["convert - qty, fromUnit, toUnit, ctx"] --> B{"fromUnit과 toUnit이 같은가?"}
    B -->|예| R0["그대로 반환"]
    B -->|아니오| C{"같은 차원이고 둘 다 dim_factor가 있는가?"}
    C -->|예| R1["qty x from.dim_factor / to.dim_factor"]
    C -->|아니오| D{"ctx에 itemId가 있는가?"}
    D -->|아니오| D2{"차원이 다른가?"}
    D2 -->|예| E1["UNIT-E002"]
    D2 -->|아니오| E2["UNIT-E001 포장 단위"]
    D -->|예| F["단위 u마다 f u 계수 찾기 - 기준 단위 B 기준"]
    F --> G{"1 LOT 실측 lot_unit_measure 있는가?"}
    G -->|예| Z["f u 확정 - 출처 LOT"]
    G -->|아니오| H{"2 item_unit 유효 행에 factor_to_base 있는가?"}
    H -->|예| Z2["f u 확정 - 출처 ITEM"]
    H -->|아니오| H2{"is_variable이고 실측 없음?"}
    H2 -->|예| E3["UNIT-E004"]
    H2 -->|아니오| I{"3 u와 B가 같은 차원인가?"}
    I -->|예| Z3["f u = u.dim_factor / B.dim_factor - 출처 COMMON"]
    I -->|아니오| J{"4 같은 차원 item_unit 단위 v가 있는가?"}
    J -->|예| Z4["f u = u.dim_factor / v.dim_factor x f v - 출처 VIA"]
    J -->|아니오| K{"5 DerivedConversionProvider가 값을 주는가?"}
    K -->|예| Z5["파생 계수 - 출처 DERIVED"]
    K -->|아니오| E4["UNIT-E001"]
    Z --> L["결과 = qty x f from / f to"]
    Z2 --> L
    Z3 --> L
    Z4 --> L
    Z5 --> L
    L --> M["내부 계산은 반올림 없이 - 저장 시 roundForStorage"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 단위가 같으면 그대로 반환 | `UnitService.convert` | – |
| 2 | 같은 차원이고 둘 다 `dim_factor`가 있으면 `qty × from.dim_factor ÷ to.dim_factor` (예: 50 YD → M) | `unit` | – |
| 3 | itemId가 없으면 여기서 종료: 차원이 다르면 UNIT-E002, 포장 단위면 UNIT-E001 | `UnitService` | UNIT-E002, UNIT-E001 |
| 4-① | `lot_unit_measure(lotId, u)`가 있으면 사용 (LOT 실측, 예: 1 ROLL = 98.5 M) | `lot_unit_measure` | – |
| 4-② | `item_unit(itemId, u)`가 `asOfDate`에 유효하고 `factor_to_base`가 있으면 사용. 가변 단위인데 ①이 없으면 오류. 계수 없는 용도 전용 행은 ③으로 | `item_unit` | UNIT-E004 |
| 4-③ | u와 기준 단위 B가 같은 차원이면 `u.dim_factor ÷ B.dim_factor` | `unit` | – |
| 4-④ | u와 같은 차원인 `item_unit` 단위 v가 있으면 `(u.dim_factor ÷ v.dim_factor) × f(v)` | `unit`, `item_unit` | – |
| 4-⑤ | `DerivedConversionProvider.supports`가 true면 `factor`를 사용(원단 폭·평량, 정유 밀도·온도). 정유 부피는 `VolumeCorrectionProvider.toStandardVolume` | SPI 구현체 | UNIT-E001 |
| 4-⑥ | 어느 단계에서도 못 찾으면 오류 | `UnitService` | UNIT-E001 |
| 5 | 결과 = `qty × f(from) ÷ f(to)`. 계산은 numeric(최소 38자리 유효숫자)로 반올림 없이 | `UnitService` | – |
| 6 | 저장하는 값은 `roundForStorage`(소수 6자리 HALF_UP), 표시하는 값은 `roundForDisplay`(`unit.decimals`, `rounding_mode`) | `UnitService` | – |
| 7 | API는 사용한 계수 출처를 `factorPath`(LOT/ITEM/COMMON/VIA/DERIVED)로 반환 | `POST /api/v1/unit/conversions` | – |

**예: 원단 품목(기준 M)에서 50 YD → KG**
- f(YD) = 0.9144 (단계 ③ 같은 길이 차원)
- f(KG) = 1 ÷ 0.3 = 3.333… (단계 ② 품목별 1 KG = 3.333… M, 또는 ⑤ 폭·평량 파생)
- 50 × 0.9144 ÷ 3.333… = **13.716 KG**
- 파생 계수: `KG per M = 폭(mm) ÷ 1000 × 평량(g/m²) ÷ 1000`. 폭 1,500 mm, 평량 200 g/m²이면 1 M = 0.3 KG.

### 트랜잭션·잠금
- 읽기 전용. 잠금과 트랜잭션 경계는 호출 업무를 따른다.
- 캐시: `unit`, `item_unit`은 테넌트별 캐시. `lot_unit_measure`는 캐시하지 않는다.
- `asOfDate`는 `item_unit` 유효기간 조회 기준이다(기본: 사이트 현지 오늘). 과거 문서를 해석할 때는 문서 일자를 넘긴다.

### 생성·변경 데이터
- 없음 (조회 전용). 미리보기 API는 저장하지 않으므로 `clientRequestId`가 필요 없다.

### 이벤트
- 없음.

---

## 4. FLOW-UNIT-03 이중 단위(보조 수량) 처리

### 목적 / 트리거 / 참여자
- **목적**: 고정 비율로 환산되지 않는 품목(원단, 정유, 육가공)의 기준 수량·보조 수량을 함께 실측으로 관리한다. 입력이 있으면 편차를 검사하고, 입력이 없는 업무(이동·불출·투입·분할)는 잔량 비율로 비례 계산한다.
- **트리거**: INV(입고·조정·출하·`post`), PRD(실적·생산입고)가 `UnitService.checkCatchWeight`·`proportionalQty2`를 호출.
- **참여자**: 화면 수량 입력 컴포넌트(보조 수량 칸·편차 표시) / 서비스 `UnitService.checkCatchWeight`, `proportionalQty2`, `ConfigService.get(unit.catch_weight_check)` / 테이블 `item`(MD, `catch_weight`·`secondary_unit_id`·`cw_expected_factor`·`cw_tolerance_pct`), `inventory_balance`·`inventory_txn`(INV 저장).

### 흐름도

```mermaid
flowchart TD
    A["재고 변동 입력 - 기준 수량 qty"] --> B{"품목이 이중 단위 catch_weight인가?"}
    B -->|아니오| B1{"보조 수량이 입력됐는가?"}
    B1 -->|예| E1["PLT-E010"]
    B1 -->|아니오| Z["보조 수량 처리 없음"]
    B -->|예| C{"비례 계산 업무인가? 이동 불출 투입 분할"}
    C -->|예| D["proportionalQty2 - qtyDelta x 잔량 qty2 / 잔량 qty"]
    D --> D2{"qtyDelta 절대값이 잔량 전부인가?"}
    D2 -->|예| D3["qty2Delta = 마이너스 잔량 qty2 - BR-UNIT-09"]
    D2 -->|아니오| D4["roundForStorage 6자리 HALF_UP"]
    C -->|아니오| F{"보조 수량 qty2가 입력됐는가?"}
    F -->|아니오| G{"unit.catch_weight_check 설정?"}
    G -->|BLOCK| E2["UNIT-E015"]
    G -->|WARN| W1["경고 - 추정값 qty x cw_expected_factor"]
    G -->|OFF| W2["추정값 사용"]
    F -->|예| H["편차 = qty2 - qty x factor 절대값 / qty x factor x 100"]
    H --> I{"편차가 cw_tolerance_pct 이하인가?"}
    I -->|예| OK["CwResult OK"]
    I -->|아니오| J{"unit.catch_weight_check 설정?"}
    J -->|OFF| OK
    J -->|WARN| W3["409 경고 - level WARN"]
    J -->|BLOCK| E3["UNIT-E006"]
    D3 --> S["호출 업무가 qty와 qty2를 함께 저장"]
    D4 --> S
    OK --> S
    W1 --> S
    W2 --> S
    W3 --> S
    S --> T{"잔량 qty가 0이 되었는가?"}
    T -->|예| U["qty2도 0으로 정리"]
    T -->|아니오| V["완료 - 정합성 배치 C3로 검증"]
    U --> V
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 품목 이중 단위 설정 확인: `catch_weight`, `secondary_unit_id`, `cw_expected_factor`(1 기준 단위당 보조 단위 기대값), `cw_tolerance_pct` | `item` (MD 조회) | – |
| 2 | 이중 단위가 아닌 품목에 보조 수량이 들어오면 거부 | `UnitService.checkCatchWeight` | PLT-E010 |
| 3 | 비례 계산 업무(이동·불출·투입·분할)는 출발 잔량 행의 비율로 계산: `qty2Delta = roundForStorage(qtyDelta × balQty2 ÷ balQty)` | `UnitService.proportionalQty2` | – |
| 4 | 잔량 전부를 빼는 경우(`|qtyDelta| = balQty`)는 `qty2Delta = −balQty2`로 끝자리 오차를 정리 (BR-UNIT-09) | `UnitService.proportionalQty2` | – |
| 5 | 입력 업무(입고·생산 실적·생산입고·출하·조정): 보조 수량이 없으면 `unit.catch_weight_check`(OFF/WARN/BLOCK)에 따라 처리 (BR-UNIT-08) | `ConfigService`, `UnitService` | UNIT-E015 (BLOCK) |
| 6 | 편차 계산: `|qty2 − qty × cw_expected_factor| ÷ (qty × cw_expected_factor) × 100`, 허용 편차 `cw_tolerance_pct`와 비교 | `UnitService.checkCatchWeight` | UNIT-E006 (BLOCK), WARN은 409 경고 |
| 7 | `CwResult { ok, deviationPct, expectedQty2, level }` 반환. 저장은 하지 않음 | `UnitService` | – |
| 8 | 호출 업무가 `qty`·`qty2`를 함께 저장. INV `post`는 (−)행 `qty2`를 `proportionalQty2`로, MOV·STS (+)행은 짝의 반대 값으로 채움 | `InventoryService.post` 4단계 | – |
| 9 | 잔량이 0이 되면 `qty2`도 0으로 정리 (`post` 6단계) | `InventoryService.post` | – |
| 10 | 보조 수량 합계가 트랜잭션 누적과 같은지는 INV 정합성 배치 C3가 검증 | `INV-F11` | – |

**예: 원단 ROLL-0012(98.5 M · 30.1 KG)에서 40 M 이동**
- `qty2Delta = −40 × 30.1 ÷ 98.5 = −12.223350`, 출발 잔량 58.5 M · 17.876650 KG.
- 이어서 남은 58.5 M 전부 이동하면 `qty2Delta = −17.876650`(잔량 전부, BR-UNIT-09).

### 트랜잭션·잠금
- 검사와 비례 계산은 저장이 없고 호출 업무의 트랜잭션 안에서 읽은 잔량 행(INV가 이미 `FOR UPDATE`로 잠근 상태) 값을 입력으로 받는다. UNIT은 잠금을 걸지 않는다.
- 비례 계산 끝자리 오차는 마지막 차감에서 정리한다.

### 생성·변경 데이터
- UNIT 테이블 변경 없음. 보조 수량 저장은 `inventory_txn.qty2_delta`, `inventory_balance.qty2`, `lot.qty2`(INV·LOT 소유).

### 이벤트
- 없음.

---

## 5. FLOW-UNIT-04 BOM 소요량 계산

### 목적 / 트리거 / 참여자
- **목적**: 상위 품목 수량으로 자재 소요량을 라인 단위·자재 기준 단위·불출 수량으로 계산한다. 중간 반올림 없이 계산하고 마지막에만 정수화·저장 반올림한다.
- **트리거**: WO-F03 작업지시 확정(`wo_material` 소요량), PRD-F04 백플러시(실적 수량 = 양품 + 불량, 기준 단위).
- **참여자**: 서비스 `RequirementCalculator.calc(parentQty, bomLine, ctx)`, `UnitService.toBase`·`convert`, `ConfigService.get(unit.requirement_round_integer)` / 테이블 `bom_header`, `bom_line`, `item`(MD 조회), `item_unit`, `unit`.

### 흐름도

```mermaid
flowchart TD
    A["calc - parentQty, bomLine, ctx"] --> B["parentQty를 상위 품목 기준 단위로 환산"]
    B --> B2{"환산 가능한가?"}
    B2 -->|아니오| E1["UNIT-E001"]
    B2 -->|예| C["bom_header.base_unit_id 단위로 환산 - 보통 같은 단위"]
    C --> D{"base_qty가 0보다 크고 loss_rate가 0 이상인가?"}
    D -->|아니오| E2["PLT-E010"]
    D -->|예| E["필요량 라인 단위 = P / base_qty x qty_per x 1 + loss_rate"]
    E --> F{"라인 단위가 가변 단위인가?"}
    F -->|예| E3["UNIT-E004"]
    F -->|아니오| G["convert - 라인 단위에서 자재 기준 단위로"]
    G --> G2{"환산 가능한가?"}
    G2 -->|아니오| E4["UNIT-E001"]
    G2 -->|예| H{"자재 기준 단위 decimals가 0인가?"}
    H -->|예| I["정수화 - unit.requirement_round_integer CEIL 또는 HALF_UP"]
    H -->|아니오| J["roundForStorage 6자리 HALF_UP"]
    I --> K["RequirementResult - lineQty baseQty issueQty"]
    J --> K
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 입력 확인: `parentQty`, `bom_header.base_qty`·`base_unit_id`, `bom_line.qty_per`·`unit_id`·`loss_rate`, 자재 `item_id`, `asOfDate` | `RequirementCalculator` / `bom_header`, `bom_line` | – |
| 2 | `P = toBase(parentQty, 상위 품목)`을 `bom_header.base_unit_id`로 환산 (보통 같은 단위) | `UnitService.toBase`·`convert` | UNIT-E001 |
| 3 | `base_qty > 0`, `loss_rate ≥ 0` 확인 | `RequirementCalculator` | PLT-E010 |
| 4 | 필요량(라인 단위) = `P ÷ base_qty × qty_per × (1 + loss_rate)`. 중간 반올림 없음. 예: 100 M당 원사 30 KG | `RequirementCalculator` | – |
| 5 | 라인 단위가 가변 단위이면 계산 불가(LOT 실측 없이 환산 불가, BR-UNIT-15) | `item_unit` | UNIT-E004 |
| 6 | 필요량(자재 기준 단위) = `convert(필요량, bom_line.unit → 자재 기준 단위, 자재 품목)` | `UnitService.convert` | UNIT-E001 |
| 7 | 자재 기준 단위가 정수 단위(`decimals = 0`)면 `unit.requirement_round_integer`(기본 CEIL)로 정수화, 아니면 `roundForStorage` | `ConfigService`, `UnitService` | – |
| 8 | `RequirementResult { lineQty(라인 단위, 미반올림), baseQty(자재 기준 단위, 미반올림), issueQty(자재 기준 단위, 반올림 적용) }` 반환 | `RequirementCalculator` | – |

- WO-F03은 `issueQty`를 `wo_material` 소요량으로 쓰고, PRD-F04 백플러시는 같은 식으로 계산한 수량을 차감한다. 실제 차감 LOT 선택은 PRD·INV가 한다.
- 예: 자동차부품 블랭크 BOM은 코일 0.85 KG/EA. 브래킷 1,000 EA면 필요량 850 KG.

### 트랜잭션·잠금
- 계산 전용. 저장·잠금 없음. 호출 업무(WO 확정, PRD 실적)의 트랜잭션 안에서 실행된다.
- 정수 단위 자재만 올림으로 정수화하며, 그 밖의 수량은 반올림하지 않은 값을 끝까지 유지한다(BR-UNIT-14).

### 생성·변경 데이터
- 없음. 호출 업무가 결과(`issueQty`)를 자기 테이블(`wo_material` 등)에 저장한다.

### 이벤트
- 없음.

---

## 6. FLOW-UNIT-05 품목 단위·LOT 실측 환산 등록과 기준정보 저장 검증

세 가지 저장·검증 경로를 한 흐름으로 묶는다. (A) 품목 단위·환산 등록(UNIT-F02), (B) LOT 실측 환산 등록(UNIT-F03), (C) MD 기준정보 저장 시 단위 검증(UNIT-F07).

### 목적 / 트리거 / 참여자
- **목적**: 환산에 쓰는 계수 데이터를 올바르게 등록하고(품목별 한 방향 계수, LOT 실측), MD가 품목·BOM·라우팅을 저장할 때 단위 설정을 검증해 잘못된 기준정보가 들어가지 않게 한다.
- **트리거**: (A) W-UNIT-02 등록·수정, (B) INV-F01 입고(포장 단위 입력)·PRD-F04(권취 등 실측 공정) 내부 호출, W-UNIT-03 정정, (C) MD-F01(품목), MD-F03(BOM), MD-F05(라우팅), MD-F13(엑셀 일괄 등록) 저장 트랜잭션.
- **참여자**: 화면 W-UNIT-02, W-UNIT-03 / 서비스 `UnitService.registerLotMeasure`, `UnitMasterDataValidator`(MD의 `MasterDataValidator` SPI 구현), `UnitUsageProbe`(INV·LOT·WO가 구현), `AuditService.record` / 테이블 `item_unit`, `lot_unit_measure`, `unit`, `item`·`bom_header`·`bom_line`·`routing_operation`(MD, 조회·검증만).

### 흐름도

```mermaid
flowchart TD
    A["저장 요청 - 품목 단위 또는 LOT 실측 또는 MD 기준정보"] --> B{"어느 경로인가?"}
    B -->|A 품목 단위 등록| C{"품목 활성이고 단위 활성인가?"}
    C -->|아니오| E1["PLT-E012 또는 UNIT-E014"]
    C -->|예| D{"단위가 품목 기준 단위와 같은가?"}
    D -->|예| E2["UNIT-E013 행 불필요"]
    D -->|아니오| F{"공통 환산이 안 되는 단위인가?"}
    F -->|예| G{"is_variable 아니면 factor_to_base 양수인가?"}
    F -->|아니오| F2{"계수를 입력했는가?"}
    F2 -->|예| E3["UNIT-E013 계수 입력 금지"]
    F2 -->|아니오| H["용도 플래그만 저장"]
    G -->|아니오| E3
    G -->|예| I{"유효기간 겹침 또는 포장 계층 위반?"}
    H --> I
    I -->|예| E4["UNIT-E013"]
    I -->|아니오| J{"입수 변경인가?"}
    J -->|예| K["기존 행 valid_to를 새 valid_from 전날로 닫고 새 행 INSERT"]
    J -->|아니오| L["item_unit INSERT"]
    K --> M["감사로그 - 품목 단위 캐시 무효화"]
    L --> M
    B -->|B LOT 실측| N{"LOT 존재 같은 품목이고 단위가 item_unit에 있는가?"}
    N -->|아니오| E5["LOT-E001 또는 UNIT-E008"]
    N -->|예| O{"factor_to_base가 0보다 큰가?"}
    O -->|아니오| E6["PLT-E010"]
    O -->|예| P{"정정이면 입고 외 재고 트랜잭션이 있는가?"}
    P -->|예| E7["UNIT-E013"]
    P -->|아니오| Q["lot_unit_measure UPSERT - 정정이면 감사로그"]
    B -->|C MD 저장 검증| R["MD가 UnitMasterDataValidator 호출"]
    R --> S["item 1~6, bom_header 7, bom_line 8~10, routing_operation 11 순서 검사"]
    S --> T["행별 오류 목록 수집 - 첫 오류에서 중단하지 않음"]
    T --> U{"errors가 비었는가?"}
    U -->|아니오| E8["MD가 오류 응답 - 저장 롤백"]
    U -->|예| V["MD 저장 진행"]
```

### 처리 단계

**(A) 품목 단위·환산 등록 (UNIT-F02)**

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 품목 존재·활성, 단위 활성 | `item`, `unit` | PLT-E012, UNIT-E014 |
| 2 | 기준 단위와 같은 단위는 행 불필요 | `item_unit` | UNIT-E013 |
| 3 | 공통 환산이 안 되는 단위(다른 차원 또는 PACKAGE): `is_variable = false`면 `factor_to_base > 0` 필수, `true`면 계수 비움. 같은 차원이고 공통 환산이 되는 단위는 계수 입력 금지(용도 플래그만) | `item_unit` | UNIT-E013 |
| 4 | 같은 (품목, 단위) 유효기간 겹침 확인 | `item_unit` | UNIT-E013 |
| 5 | `pack_parent_unit`이 같은 품목의 `item_unit`에 있고 부모 계수 < 자식 계수이며 정수배인지 확인(BOX 24, PLT 960) | `item_unit` | UNIT-E013 |
| 6 | 이미 문서에 쓰인 행의 계수 수정은 거부하고 새 유효기간 행으로 추가하도록 안내 (BR-UNIT-10) | `item_unit` | UNIT-E013 |
| 7 | 기본 구매·판매 단위는 품목·기간당 1개 확인 | `item_unit` | UNIT-E013 |
| 8 | 저장: 입수 변경이면 기존 행 `valid_to` = 새 `valid_from` − 1일로 닫고 새 행 INSERT. 계수는 기준 단위를 향하는 한 방향만 저장(BR-UNIT-05) | `item_unit` | – |
| 9 | 감사로그, 품목 단위 캐시 무효화 | `AuditService.record` | – |

**(B) LOT 실측 환산 등록 (UNIT-F03)**

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 10 | LOT 존재·같은 품목 (`LotQuery` 조회) | LOT | LOT-E001 |
| 11 | 단위가 품목 `item_unit`에 있음(가변 단위) | `item_unit` | UNIT-E008 |
| 12 | `factor_to_base > 0`. 측정 수량으로 입력하면 계수 = 측정 기준 수량 ÷ 포장 수 (예: COIL 1개 실측 5,230 KG → 1 COIL = 5,230 KG) | `UnitService.registerLotMeasure` | PLT-E010 |
| 13 | 정정이면 입고·생성 외 재고 트랜잭션이 있는지 확인. 있으면 정정 불가(이미 기준 단위로 저장된 수량은 바뀌지 않음) | INV 조회 | UNIT-E013 |
| 14 | `lot_unit_measure` UPSERT (lot_id, unit_id 기준), source(MANUAL/SCALE/METER/SUPPLIER) 기록. 정정이면 감사로그 | `lot_unit_measure`, `AuditService.record` | – |

**(C) 기준정보 저장 검증 (UNIT-F07, MD 훅)**

| No | 대상 | 검사 | 오류 |
|---|---|---|---|
| 15 | item | 1. `base_unit_id` 단위 존재·활성 | UNIT-E014 |
| 16 | item | 2. 기준 단위가 PACKAGE 차원 아님 (BR-UNIT-03) | UNIT-E009 |
| 17 | item | 3. `catch_weight = true`면 `secondary_unit_id`·`cw_expected_factor` > 0 필수, `cw_tolerance_pct` 0~100 | UNIT-E010 |
| 18 | item | 4. 보조 단위 차원 ≠ 기준 단위 차원, 보조 단위가 PACKAGE 아님 | UNIT-E010 |
| 19 | item | 5. 기준 단위 변경 시 `UnitUsageProbe` 결과가 사용 중이 아님 (BR-UNIT-04) | UNIT-E007 |
| 20 | item | 6. 이중 단위 해제(true → false) 시에도 5와 같은 사용 검사 | UNIT-E007 |
| 21 | bom_header | 7. `base_unit_id`가 상위 품목 기준 단위로 환산 가능, `base_qty` > 0 | UNIT-E001 |
| 22 | bom_line | 8. 라인 `unit_id`가 자재 기준 단위로 품목·공통 환산 가능(LOT 실측 없이) | UNIT-E001 |
| 23 | bom_line | 9. 라인 단위가 가변 단위(`item_unit.is_variable`)가 아님 (BR-UNIT-15) | UNIT-E004 |
| 24 | bom_line | 10. `loss_rate` ≥ 0 | PLT-E010 |
| 25 | routing_operation | 11. `op_unit_id`(NULL 제외)가 생산 품목 기준 단위로 환산 가능 (BR-UNIT-11). 가변 단위는 허용하되 "실적 시 LOT 실측 필요" 경고 | UNIT-E005 |
| 26 | 공통 | 결과 `ValidationResult { errors[{field, code, args}], warnings[] }`를 MD에 반환. 저장은 하지 않으며 MD가 오류 응답을 만든다 | – |

- 기준 단위 잠금 판단(`UnitUsageProbe.usage(tenantId, itemId)`)은 UNIT이 정의하고 INV·LOT·WO가 구현한다. UNIT은 하위 파트를 직접 호출하지 않는다(의존성 역전).

| 구현 파트 | 사용 중 판단 |
|---|---|
| INV | `inventory_balance.qty > 0` 행 존재, 또는 DRAFT 입고·OPEN/PICKING 출하 지시 라인 존재 |
| LOT | 종료 상태가 아닌 LOT 존재 (PROCESS 단계 포함) |
| WO | PLANNED·RELEASED·IN_PROGRESS·ON_HOLD 작업지시(생산 품목 또는 자재) 존재, 미결 자재 요청 |

### 트랜잭션·잠금
- (A) 마스터 수정은 `version` 낙관적 잠금(불일치 시 PLT-E015), 같은 요청 안에서 INSERT와 감사로그를 함께 커밋한다. 멱등성은 `client_request_id`로 처리한다.
- (B) 내부 호출이면 호출 업무(입고·실적)의 트랜잭션에 참여하고 LOT 행 잠금은 그쪽이 쥔다. 화면 정정은 별도 트랜잭션이다. 입고 직후 바로 쓰이므로 캐시하지 않는다.
- (C) MD 저장 트랜잭션 안에서 호출되며 UNIT은 읽기만 한다. 호출 방향은 UNIT → MD가 아니라 MD가 정의한 SPI를 UNIT이 구현하는 구조다(P-09).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `item_unit` | (A) INSERT, 입수 변경 시 기존 행 `valid_to` UPDATE + 새 행 INSERT, 용도 플래그·`valid_to`·`is_active` 수정 |
| `lot_unit_measure` | (B) UPSERT (lot_id, unit_id) |
| `audit_log` | (A) 단위·환산 변경, (B) 정정 시 |
| (MD 테이블) | (C) 변경 없음. 검증만 |

### 이벤트
- 없음. 캐시 무효화는 같은 프로세스 안의 알림이며 여러 서버 운영 시 TTL 5분 + 저장 서버 즉시 무효화로 처리한다.

### 시퀀스 다이어그램

```mermaid
sequenceDiagram
    participant MD as MD 품목·BOM·라우팅 저장
    participant V as UnitMasterDataValidator
    participant U as UnitService
    participant P as UnitUsageProbe (INV LOT WO)
    MD->>V: validate(변경 전후 엔티티)
    V->>U: 단위 존재·활성, 차원 검사
    V->>U: 환산 가능 여부 (품목·공통, LOT 실측 없이)
    alt 기준 단위 또는 이중 단위 설정 변경
        V->>P: usage(tenantId, itemId)
        P-->>V: inUse, reasons
    end
    V-->>MD: ValidationResult (errors[], warnings[])
    alt errors 있음
        MD-->>MD: 오류 응답 - 저장 롤백
    else errors 없음
        MD->>MD: 저장 진행
    end
```

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.1 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
