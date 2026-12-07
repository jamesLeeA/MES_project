# FLOW-INV 재고·출하 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-INV |
| 버전 | v1.1 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 명세 | [SPEC-INV 재고·출하 운영명세서](../05_파트명세/SPEC-INV_재고출하.md) |

> 각 흐름은 한 DB 트랜잭션이다(조회·배치 흐름 제외). 실패하면 전체 롤백한다.
> 잠금 순서: 작업지시 → 공정 LOT → 자재 LOT(id 오름차순) → 재고 잔량(id 오름차순) → 채번 시퀀스. INV 문서 행(입고·출하 지시·출하·조정)은 업무 시작 때 먼저 잠근다.
> 재고 변경은 모두 `InventoryService.post`를 거친다. 이벤트는 `post`가 아니라 호출 업무가 `OutboxService.append`로 기록한다.

---

## 1. 처리흐름 목록

| 흐름 ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-INV-01 | 자재 입고와 LOT 생성 | INV-F01 | 입고 등록 화면·핸디 입고 스캔, 엑셀 업로드(IF-F01) |
| FLOW-INV-02 | 이동·불출 (자재 요청 이행) | INV-F02, INV-F03 | 창고 담당자 이동 스캔, WO `MaterialRequested` 뒤 불출 스캔 |
| FLOW-INV-03 | 재고 조정·폐기·반품 | INV-F04, INV-F05, INV-F06 | 실사 차이·이력 없는 재고 발견, 폐기·반품 요청, QC 불합격 처리 호출 |
| FLOW-INV-04 | 출하 지시·피킹·출하 확정 | INV-F07, INV-F08, INV-F09 | 출하 지시 등록(수동·엑셀), 피킹 스캔, 확정 버튼 |
| FLOW-INV-05 | 정합성 검증 배치 | INV-F11 | 매일 배치(`inv.check_batch_time`), 수동 실행 |
| (내부) | `InventoryService.post` 처리 순서 | 전 기능 공통 | 위 흐름과 PRD·LOT·QC 호출 |

---

## 2. FLOW-INV-01 자재 입고와 LOT 생성

### 목적 / 트리거 / 참여자
- **목적**: 입고 문서를 확정하면서 LOT을 만들고, RCV 트랜잭션으로 재고를 늘리고, 수입검사 연결 이벤트를 남긴다.
- **트리거**: W-INV-01 입고 등록(확정), T-INV-01 입고 스캔(작성+확정 한 요청), IF 엑셀 업로드.
- **참여자**: 화면 W-INV-01, T-INV-01 / 서비스 `InventoryService.post`, `LotService.create`·`getOrCreateDefault`, `UnitService`, `NumberingService.next`, `OutboxService.append`, QC(`MaterialReceived` 구독) / 테이블 `receipt`, `receipt_line`, `inventory_txn`, `inventory_balance`, `lot`, `lot_unit_measure`, `outbox_event`.

### 흐름도

```mermaid
flowchart TD
    A["입고 확정 요청"] --> B["receipt 행 잠금 - version 확인"]
    B --> C{"상태가 DRAFT인가?"}
    C -->|아니오| E1["INV-E002"]
    C -->|예| D{"공급사 활성이고 공급사 유형인가?"}
    D -->|아니오| E2["INV-E019"]
    D -->|예| F["행 반복 - line_no 순"]
    F --> G{"품목 활성, item_site 있고 로케이션 정상?"}
    G -->|아니오| E3["PLT-E012 또는 INV-E003"]
    G -->|예| H["단위 검증 - validateUse RECEIPT, validateInput, toBase"]
    H --> I{"이중 단위 품목?"}
    I -->|예| J["checkCatchWeight - UNIT-E015 UNIT-E006 또는 경고"]
    I -->|아니오| K{"LOT 관리 품목?"}
    J --> K
    K -->|아니오| L{"수입검사 대상으로 설정됨?"}
    L -->|예| E4["INV-E021"]
    L -->|아니오| M["getOrCreateDefault - 기본 LOT 사용"]
    K -->|예| N["lot_gen_rule로 LOT 구성 결정"]
    N --> O{"규칙 입력값 충분?"}
    O -->|아니오| E5["INV-E020"]
    O -->|예| P{"유효기간 필수인데 계산 불가?"}
    P -->|예| E6["LOT-E020"]
    P -->|아니오| Q["LotService.create - 초기 상태 PENDING_QC 또는 AVAILABLE"]
    Q --> R{"가변 포장 단위?"}
    R -->|예| S["registerLotMeasure - LOT별 실측 환산"]
    R -->|아니오| T["RCV TxnLine 생성"]
    S --> T
    M --> T
    T --> U{"다음 행 있음?"}
    U -->|예| F
    U -->|아니오| V["InventoryService.post - 전체 RCV 한 묶음"]
    V --> W["receipt_line.created_lot_ids 기록 - status CONFIRMED"]
    W --> X["outbox MaterialReceived"]
    X --> Y["커밋 후 QC가 수입검사 의뢰 생성"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | (작성 단계) 입고 번호 채번, 행 저장 시 `toBase`로 qty 미리 계산 | `NumberingService.next(RECEIPT)`, `receipt`, `receipt_line` | UNIT-E001, UNIT-E003 |
| 2 | 확정 요청: 멱등 처리 후 `receipt` 행 잠금, version 확인 | `IdempotencyService`, `receipt` | PLT-E015, INV-E002 |
| 3 | 공급사 활성·유형 확인 | `partner` (MD 조회) | INV-E019 |
| 4 | 행마다 품목 활성, 사이트 `item_site` 존재, 로케이션 사이트 소속·활성 확인 | MD 조회 | PLT-E012, INV-E003 |
| 5 | 단위 검증: 용도 RECEIPT 허용, 정수 단위 소수, 기준 단위 환산 | `UnitService.validateUse`·`validateInput`·`toBase` | UNIT-E008, UNIT-E003, UNIT-E001, UNIT-E004 |
| 6 | 이중 단위 품목이면 보조 수량·편차 검사 | `UnitService.checkCatchWeight` | UNIT-E015, UNIT-E006 (WARN이면 경고) |
| 7 | LOT 미관리 품목: 수입검사 대상이면 오류, 아니면 기본 LOT 확보(AVAILABLE) | `LotService.getOrCreateDefault` | INV-E021 |
| 8 | LOT 관리 품목: `lot_gen_rule`로 LOT 구성 결정. PER_SUPPLIER_LOT은 공급사 LOT 필수, PER_PACKAGE는 포장 수 1 이상(가변 포장 단위면 실측 개수 = 포장 수) | `item_site.lot_gen_rule` | INV-E020 |
| 9 | 유효기간 확인: `expiry_required`면 expiry_date 또는 `shelf_life_days` 필요, expiry_date ≥ mfg_date | `LotService` | LOT-E020, PLT-E010 |
| 10 | LOT 생성 (초기 상태 = `qc_on_receipt` ? PENDING_QC : AVAILABLE, LOT_RM 채번) | `LotService.create` (LOT-F01) / `lot`, `lot_status_history` | PLT-E020, LOT-E024 |
| 11 | 가변 포장 단위면 LOT마다 실측 환산 기록 | `UnitService.registerLotMeasure` / `lot_unit_measure` | UNIT-E013 |
| 12 | RCV TxnLine 생성 (+qty, qty2, 재고 상태 = LOT 상태, 입력 단위·수량 보존) | INV | – |
| 13 | 전체 RCV를 새 `txn_group_id`로 전기 (상세는 6장) | `InventoryService.post` / `inventory_txn`, `inventory_balance` | INV-E003, INV-E018, PLT-E014 |
| 14 | `created_lot_ids` 기록, 상태 CONFIRMED, `confirmed_at/by`, `txn_group_id` | `receipt`, `receipt_line` | – |
| 15 | `MaterialReceived` 기록 (LOT 생성마다 LOT이 `LotCreated`를 기록) | `OutboxService.append` | – |
| 16 | 커밋 후 QC가 이벤트로 수입검사 의뢰 생성(QC-F01), IF가 라벨 출력 | QC, IF (비동기) | 재전달 |

### 트랜잭션·잠금
- 입고 확정 전체가 하나의 트랜잭션이다. 한 행이라도 실패하면 LOT·채번 번호까지 함께 롤백한다(TS-INV-03).
- 잠금 순서: `receipt` 행 → (새 LOT 채번 시퀀스) → `post`의 LOT 행 → 잔량 행. 새로 만든 LOT·잔량 행은 다른 트랜잭션과 경합하지 않아 교착 위험이 없다.
- 멱등: 같은 `client_request_id`로 재요청하면 저장된 응답을 돌려준다(TS-INV-07). 잠금 대기 5초 초과 시 PLT-E014.
- 입고 취소(DRAFT → CANCELLED)는 재고 변동이 없다. 확정된 입고는 1차에서 취소하지 않고 반품·조정으로 정정한다(BR-INV-15).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `receipt` | 작성 시 INSERT(DRAFT), 확정 시 status CONFIRMED·`confirmed_at/by`·`txn_group_id` |
| `receipt_line` | INSERT(qty, qty2, input_unit_id, input_qty, supplier_lot_no 등), 확정 시 `created_lot_ids` |
| `lot` · `lot_status_history` | LOT 서비스가 생성. 수량은 `post` 8단계에서 동기화 |
| `lot_unit_measure` | 가변 포장 단위일 때 LOT별 INSERT |
| `inventory_txn` | RCV(+) 행마다 1건 |
| `inventory_balance` | (사이트, 로케이션, LOT, 재고 상태) 행 생성 후 qty 증가 |
| `numbering_sequence` | RECEIPT, LOT_RM 시퀀스 증가 |
| `outbox_event` | `MaterialReceived`, `LotCreated` |

### 이벤트
- 발행: `MaterialReceived` (receiptNo, supplierId, lines[{itemId, qty, unit, qcRequired, lots[]}]). 구독: QC(수입검사 의뢰), IF(ERP 입고 송신).
- INV는 QC를 직접 호출하지 않는다.

### 시퀀스 다이어그램

```mermaid
sequenceDiagram
    participant U as 핸디 T-INV-01
    participant API as INV 입고 API
    participant UNIT as UnitService
    participant LOT as LotService
    participant INV as InventoryService
    participant OB as OutboxService
    participant QC as QC (구독)
    U->>API: POST /inv/receipts (confirm, clientRequestId)
    API->>API: receipt 잠금, 검증
    loop 행마다
        API->>UNIT: validateUse, toBase, checkCatchWeight
        API->>LOT: create (LOT_RM 채번)
        LOT-->>API: lotId, lotNo, status
        API->>UNIT: registerLotMeasure (가변 포장일 때)
    end
    API->>INV: post (RCV 묶음)
    INV-->>API: txnGroupId, balances
    API->>OB: append MaterialReceived
    API-->>U: receipt CONFIRMED, 생성 LOT 목록
    OB-->>QC: 커밋 후 전달 - 수입검사 의뢰
```

---

## 3. FLOW-INV-02 이동·불출 (자재 요청 이행)

### 목적 / 트리거 / 참여자
- **목적**: LOT 번호를 유지한 채 위치만 옮긴다(이동). 불출은 WO 자재 요청을 보고 창고에서 현장으로 옮기고 WO에 이행을 알린다.
- **트리거**: T-INV-02 이동 스캔, W-INV-05 이동 바로가기, T-INV-03 불출 스캔. 불출 대기 목록은 WO의 `MaterialRequested`로 갱신된다.
- **참여자**: 화면 T-INV-02, T-INV-03, W-INV-05 / 서비스 `InventoryService.post`, `InventoryQuery.available`, `UnitService`, `OutboxService.append`, WO(`StockMoved` 구독) / 테이블 `inventory_txn`, `inventory_balance`, `lot`(조회), `material_request`·`material_request_line`(WO, 조회만).

### 흐름도

```mermaid
flowchart TD
    A["스캔 요청 - 이동 또는 불출"] --> B{"불출인가?"}
    B -->|예| C{"자재 요청이 REQUESTED 또는 PARTIAL인가?"}
    C -->|아니오| E1["INV-E013"]
    C -->|예| D{"LOT 품목이 요청 행 품목과 같은가?"}
    D -->|아니오| E2["INV-E004"]
    D -->|예| F["도착 로케이션 = 요청의 to_location_id"]
    B -->|아니오| G{"출발과 도착이 다른가?"}
    G -->|아니오| E3["INV-E007"]
    G -->|예| H["도착 로케이션 = 입력값"]
    F --> I["LOT 존재와 STOCK 단계 확인"]
    H --> I
    I --> J{"두 로케이션이 사이트 소속이고 활성인가?"}
    J -->|아니오| E4["INV-E003"]
    J -->|예| K["수량 환산 - 기준 단위"]
    K --> L{"불출인가?"}
    L -->|예| M{"LOT 상태 AVAILABLE?"}
    M -->|아니오| E5["LOT-E002 또는 LOT-E009"]
    M -->|예| N{"유효기간 경과?"}
    N -->|예 BLOCK| E6["LOT-E005"]
    N -->|아니오 또는 WARN| O{"선입선출 위반?"}
    O -->|예 BLOCK| E7["INV-E009"]
    O -->|예 WARN| W1["409 경고 - confirmWarnings 재요청"]
    O -->|아니오| P{"누계가 요청 수량 x 1 + 허용률 이하?"}
    W1 --> P
    P -->|아니오| E8["INV-E014"]
    P -->|예| Q{"출발 가용 수량이 충분한가?"}
    L -->|아니오| Q
    Q -->|아니오| E9["INV-E006"]
    Q -->|예| R["MOV 짝 생성 - 출발 마이너스, 도착 플러스"]
    R --> S["InventoryService.post"]
    S --> T["outbox StockMoved"]
    T --> U["WO가 issued_qty와 요청 상태 갱신 - 비동기"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 멱등 처리(`client_request_id`), 사용자 사이트 확인 | `IdempotencyService` | PLT-E003 |
| 2 | (불출) 자재 요청 조회: 같은 사이트, 상태 REQUESTED·PARTIAL | `material_request` (WO 조회) | INV-E013 |
| 3 | (불출) LOT 품목 = 요청 행 품목 | `lot`, `material_request_line` | INV-E004 |
| 4 | LOT 존재·STOCK 단계 | `lot` | LOT-E001, INV-E017 |
| 5 | (이동) 출발 ≠ 도착 | – | INV-E007 |
| 6 | 두 로케이션 모두 요청 사이트 소속·활성 | `location` (MD 조회) | INV-E003 |
| 7 | 수량 > 0, 용도(불출은 ISSUE) 단위 검증, 기준 단위 환산 | `UnitService.validateUse`·`toBase` | INV-E008, UNIT-E003, UNIT-E008 |
| 8 | (불출) LOT·잔량 상태 AVAILABLE | `inventory_balance` | LOT-E002, LOT-E009 |
| 9 | (불출) 유효기간: `inv.expired_lot_policy` BLOCK이면 오류, WARN이면 경고 | `ConfigService` | LOT-E005 |
| 10 | (불출) 선입선출: `issue_rule`(FIFO/FEFO/NONE)·`issue_rule_enforce`에 따라 무시·경고·차단. 입고 날짜 또는 유효기간 날짜가 엄격히 앞선 가용 LOT이 있을 때만 위반 | `InventoryQuery.available` | INV-E009 (WARN은 409 경고) |
| 11 | (불출) 누계 = 요청 행을 참조한 MOV(+) 합계 − 역분개. 누계 + 이번 ≤ 요청 × (1 + `inv.over_issue_rate`) | `inventory_txn` | INV-E014 |
| 12 | 출발 가용 수량(잔량 − 피킹 예약) ≥ 수량 | `inventory_balance`, `shipment_line` | INV-E006 |
| 13 | MOV 짝 생성 (같은 LOT·재고 상태, 이동은 ref MOVE, 불출은 ref MAT_REQUEST와 요청 행 id) | INV | – |
| 14 | 이중 단위 품목은 보조 수량을 비례 계산해 짝에 넣음 | `UnitService.proportionalQty2` (post 4단계) | – |
| 15 | `post` 호출 | `InventoryService.post` | INV-E016, INV-E006, PLT-E014 |
| 16 | `StockMoved` 기록 (불출은 행별 `issuedTotal` 포함) | `OutboxService.append` | – |

### 트랜잭션·잠금
- 한 요청(여러 행 가능) = 한 트랜잭션, 한 `txn_group_id`. 출발·도착 잔량 행은 LOT 행 잠금 뒤 id 오름차순으로 잠근다.
- 같은 LOT을 두 단말이 동시에 이동하면 한쪽만 성공하고 다른 쪽은 INV-E006 또는 PLT-E014다(TS-INV-34).
- 불출 누계는 INV 트랜잭션에서 계산한다. WO `issued_qty`는 이벤트로 늦게 갱신되므로 검증에 쓰지 않는다. INV는 WO 서비스를 호출하지 않는다.
- 이중 단위 LOT 전량 이동이면 보조 수량은 잔량 전부(−qty2)로 맞춘다(BR-UNIT-09, TS-INV-09).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `inventory_txn` | MOV 두 건(출발 −, 도착 +)이 한 짝. 행마다 짝 생성 |
| `inventory_balance` | 출발 행 감소, 도착 행 upsert 후 증가. LOT 합계는 변하지 않음 |
| `lot` | qty 변동 없음(동기화 결과 동일) |
| `outbox_event` | `StockMoved` |

### 이벤트
- 발행: `StockMoved` (txnGroupId, refDocType, refDocId = materialRequestId, lines[{refLineId, lotNo, qty, fromLocationId, toLocationId, issuedTotal}]). 구독: WO가 `material_request_line.issued_qty`와 요청 상태(PARTIAL·FULFILLED) 갱신.
- 구독: `MaterialRequested`(WO 발행)는 불출 대기 배지만 갱신한다.

### 시퀀스 다이어그램

```mermaid
sequenceDiagram
    participant W as 창고 핸디 T-INV-03
    participant API as INV 불출 API
    participant Q as InventoryQuery
    participant INV as InventoryService
    participant OB as OutboxService
    participant WO as WO (구독)
    W->>API: GET /inv/issue-requests
    API-->>W: 불출 대기 요청 목록
    W->>API: POST /inv/issues (LOT 스캔, 수량)
    API->>API: 요청 상태, 품목, 상태, 유효기간 검증
    API->>Q: available (FIFO FEFO 위반 확인)
    Q-->>API: 더 앞선 LOT 여부
    API->>API: 누계 검증 (MOV 합계 - 역분개)
    API->>INV: post (MOV 짝, MAT_REQUEST)
    INV-->>API: txnGroupId
    API->>OB: append StockMoved (issuedTotal)
    API-->>W: 불출 수량, 누계, 남은 수량
    OB-->>WO: 커밋 후 issued_qty·요청 상태 갱신
```

---

## 4. FLOW-INV-03 재고 조정·폐기·반품

### 목적 / 트리거 / 참여자
- **목적**: 실물과 장부의 차이 조정, 불량·만료 재고 폐기, 공급사 반품을 사유·승인과 함께 기록하고 LOT을 종료한다.
- **트리거**: W-INV-02 요청, 승인·반려·취소. QC-F04 불합격 처리에서 `InventoryService.scrap`·`returnToSupplier` 호출(승인 생략, 즉시 POSTED).
- **참여자**: 화면 W-INV-02 / 서비스 `InventoryService.post`·`scrap`·`returnToSupplier`, `LotService.create`·`closeIfEmpty`, `NumberingService.next`, `AuditService.record`, `OutboxService.append` / 테이블 `inventory_adjustment`, `inventory_txn`, `inventory_balance`, `lot`.

### 흐름도

```mermaid
flowchart TD
    A["요청 - 조정 폐기 반품 또는 QC 호출"] --> B{"사유가 입력됐는가?"}
    B -->|아니오| E1["INV-E011"]
    B -->|예| C{"유형은?"}
    C -->|조정| D{"기존 LOT인가?"}
    D -->|예| D1["LOT 존재와 STOCK 확인 - 플러스 조정은 종료 LOT 불가"]
    D -->|아니오| D2{"새 LOT 수량 양수이고 LOT 관리 품목?"}
    D2 -->|아니오| E2["INV-E020"]
    D2 -->|예| F
    D1 --> F["로케이션 사이트 소속과 변동 수량 확인"]
    C -->|폐기| G{"상태가 AVAILABLE 또는 ON_HOLD?"}
    G -->|아니오| E3["INV-E005"]
    G -->|예| F
    C -->|반품| H{"상태가 ON_HOLD이고 공급사 유형 정상?"}
    H -->|아니오| E4["INV-E005 또는 INV-E019"]
    H -->|예| F
    F --> I{"마이너스이면 잔량 - 예약 이상인가?"}
    I -->|아니오| E5["INV-E006"]
    I -->|예| J["adj_no 채번 - 장부 수량 기록"]
    J --> K{"승인 필요인가?"}
    K -->|예| L["REQUESTED로 저장 후 종료"]
    L --> M["승인자가 승인"]
    M --> N{"요청자와 다른 사람인가?"}
    N -->|아니오| E6["INV-E012"]
    N -->|예| O["조정 행 잠금 - 잔량 재확인"]
    K -->|아니오 - QC 호출 포함| O
    O --> P{"새 LOT인가?"}
    P -->|예| Q["LotService.create - origin ADJUST, AVAILABLE"]
    P -->|아니오| R["post - ADJ SCR RTN"]
    Q --> R
    R --> S{"잔량 0이고 기본 LOT 아님?"}
    S -->|예| T["LOT 종료 - CONSUMED SCRAPPED RETURNED"]
    S -->|아니오| U["POSTED 기록"]
    T --> U
    U --> V["감사로그와 InventoryAdjusted"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 사유 필수 확인 | INV | INV-E011 |
| 2 | LOT 확인: 존재·STOCK 단계. (+)조정은 종료 상태 LOT 불가 | `lot` | LOT-E001, INV-E017, LOT-E002 |
| 3 | 새 LOT 조정: 수량 > 0, LOT 관리 대상 품목 | `item_site` | INV-E020 |
| 4 | 유형별 재고 상태 확인: 폐기 AVAILABLE·ON_HOLD, 반품 ON_HOLD만 | `inventory_balance` | INV-E005 |
| 5 | 반품은 공급사(기본 `lot.supplier_id`) 존재·유형 확인 | `partner` | INV-E019 |
| 6 | 로케이션 사이트 소속, 변동 수량 ≠ 0 | `location` | INV-E003, INV-E008 |
| 7 | (−) 변동: 잔량 − 피킹 예약 ≥ 변동 절대값 | `inventory_balance`, `shipment_line` | INV-E006 |
| 8 | 요청 저장: `adj_no` 채번, 장부 수량(`book_qty`) 기록. `inv.adjust_approval_required = true`면 REQUESTED로 종료 | `NumberingService.next(ADJUSTMENT)`, `inventory_adjustment` | PLT-E020 |
| 9 | 승인: 상태 REQUESTED, 승인자 ≠ 요청자, 잔량 재확인. 반려·취소는 상태만 변경 | `inventory_adjustment` | INV-E002, INV-E012, INV-E006 |
| 10 | 반영 시작: 조정 행 잠금 | `inventory_adjustment` | PLT-E014 |
| 11 | 새 LOT이면 생성 (origin ADJUST, 상태 AVAILABLE) | `LotService.create` | LOT-E020 |
| 12 | 해당 유형 트랜잭션 전기: ADJ(±), SCR(−), RTN(−). ref ADJUSTMENT | `InventoryService.post` | INV-E006, INV-E016 |
| 13 | 잔량 0이면 `post` 9단계에서 LOT 종료: ADJ → CONSUMED, SCR → SCRAPPED, RTN → RETURNED | `LotService.closeIfEmpty` | – |
| 14 | 상태 POSTED, `posted_at`, `txn_group_id`. 감사로그 | `inventory_adjustment`, `AuditService.record` | – |
| 15 | `InventoryAdjusted` 기록 | `OutboxService.append` | – |

### 트랜잭션·잠금
- 요청, 승인 각각 별도 트랜잭션이다. 반영은 즉시 처리(승인 불필요·QC 호출)면 요청과 같은 트랜잭션, 아니면 승인 트랜잭션이다.
- 잠금 순서: 조정 행 → (새 LOT 채번) → LOT 행 → 잔량 행. 폐기·반품 LOT이 두 로케이션에 나뉘어 있으면 잔량 행마다 조정 문서 1건씩, 같은 `txn_group_id`로 처리한다(TS-INV-26).
- 실물 수량으로 입력하면 변동 = 실물 − 장부. 승인 시점 장부가 요청 시점과 다르면 INV-E002와 함께 "다시 요청"을 안내한다.
- 피킹 예약된 재고는 조정·폐기·이동할 수 없다(BR-INV-10).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `inventory_adjustment` | INSERT(REQUESTED 또는 즉시 POSTED), 승인·반려·취소 시 status 변경 |
| `inventory_txn` | ADJ / SCR / RTN 1건 이상 |
| `inventory_balance` | qty 증감 (qty = 0이면 qty2도 0) |
| `lot` | (+)조정 새 LOT 생성, qty 동기화, 0이면 종료 상태 |
| `audit_log` | 조정·폐기·반품 반영 기록 |
| `outbox_event` | `InventoryAdjusted` |

### 이벤트
- 발행: `InventoryAdjusted` (adjNo, adjType, reasonCode, lotNo, qtyDelta, partnerId, lotClosedStatus). 구독: 반품(adjType = RETURN)은 IF가 ERP 반품 송신.

---

## 5. FLOW-INV-04 출하 지시·피킹·출하 확정

### 목적 / 트리거 / 참여자
- **목적**: 고객 출하 지시를 받아 LOT을 스캔해 예약(피킹)하고, 확정 때 SHP로 재고를 줄이고 LOT을 종료하며 ERP 송신 이벤트를 남긴다.
- **트리거**: W-INV-03 지시 등록·엑셀 업로드, T-INV-04 피킹 스캔·확정 버튼, 지시 취소·잔량 마감.
- **참여자**: 화면 W-INV-03, T-INV-04, W-INV-04 / 서비스 `InventoryService.post`, `InventoryQuery.available`, `UnitService`, `NumberingService.next`, `OutboxService.append`, IF(`ShipmentConfirmed` 구독) / 테이블 `ship_order`, `ship_order_line`, `shipment`, `shipment_line`, `inventory_txn`, `inventory_balance`, `lot`.

### 흐름도

```mermaid
flowchart TD
    A["출하 지시 등록"] --> B{"고객 활성이고 고객 유형인가?"}
    B -->|아니오| E1["INV-E019"]
    B -->|예| C["단위 SALES 검증 - toBase - 채번 SHIP_ORDER"]
    C --> D["ship_order OPEN"]
    D --> F["피킹 시작 - shipment PICKING 생성"]
    F --> G["LOT 스캔"]
    G --> H{"지시 OPEN 또는 PICKING이고 출하 PICKING인가?"}
    H -->|아니오| E2["INV-E002"]
    H -->|예| I{"LOT 품목 = 지시 행 품목이고 STOCK 단계?"}
    I -->|아니오| E3["INV-E004 또는 INV-E017"]
    I -->|예| J{"LOT 상태 AVAILABLE?"}
    J -->|아니오| E4["LOT-E002 또는 LOT-E009"]
    J -->|예| K{"유효기간 지남?"}
    K -->|예 BLOCK| E5["LOT-E005"]
    K -->|아니오| L{"선입선출 FEFO 위반?"}
    L -->|예 BLOCK| E6["INV-E009"]
    L -->|아니오| M{"행 피킹 합계 이하이고 가용 수량 충분?"}
    M -->|아니오| E7["INV-E006"]
    M -->|예| N["shipment_line UPSERT - 재고 예약만"]
    N --> O{"더 스캔?"}
    O -->|예| G
    O -->|아니오| P["출하 확정 요청"]
    P --> Q["ship_order 잠금 후 shipment 잠금"]
    Q --> R{"피킹 행이 1개 이상인가?"}
    R -->|아니오| E8["INV-E022"]
    R -->|예| S["행 재검증 - 상태 유효기간 잔량 누계"]
    S --> T{"모두 통과?"}
    T -->|아니오| E9["LOT-E002 LOT-E009 LOT-E005 INV-E006 - 전체 롤백"]
    T -->|예| U["SHP 전기 - post"]
    U --> V["잔량 0 LOT는 SHIPPED로 종료"]
    V --> W["채번 SHIPMENT - shipment CONFIRMED"]
    W --> X{"모든 행 shipped_qty 이상인가?"}
    X -->|예| Y["ship_order SHIPPED"]
    X -->|아니오| Z{"분할 출하 허용인가?"}
    Z -->|아니오| E10["INV-E023"]
    Z -->|예| Z1["ship_order PICKING 유지"]
    Y --> AA["outbox ShipmentConfirmed"]
    Z1 --> AA
```

### 처리 단계

**출하 지시 (INV-F07)**

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 고객 활성·고객 유형, 품목 활성 | `partner`, `item` (MD 조회) | INV-E019, PLT-E012 |
| 2 | 단위 `validateUse(SALES)`, 수량 > 0, 기준 단위 환산 | `UnitService` | UNIT-E008, INV-E008 |
| 3 | `ship_order_no` 채번, 헤더·행 INSERT, 상태 OPEN | `NumberingService.next(SHIP_ORDER)`, `ship_order`, `ship_order_line` | PLT-E020 |
| 4 | 수정·취소는 OPEN이고 피킹 없을 때만. 잔량 마감은 PICKING이고 피킹 중 출하 없을 때(`closed_short = true`, SHIPPED, 감사로그) | `ship_order` | INV-E002 |

**피킹 (INV-F08)**

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 5 | 시작: 지시 행 잠금, PICKING 출하가 없으면 `shipment` INSERT (지시당 PICKING 1건) | `shipment` (`uq_shipment_picking`) | INV-E002 |
| 6 | 스캔 검증: 지시·출하 상태, LOT 존재·STOCK, LOT 품목 = 지시 행 품목 | `lot` | INV-E002, LOT-E001, INV-E017, INV-E004 |
| 7 | LOT·잔량 상태 AVAILABLE (출하검사 대기 PENDING_QC 제품은 피킹 불가) | `inventory_balance` | LOT-E002, LOT-E009 |
| 8 | 유효기간 정책, 선입선출·FEFO 강제 수준 | `ConfigService`, `InventoryQuery.available` | LOT-E005, INV-E009 |
| 9 | 행 피킹 합계 ≤ (qty − shipped_qty) × (1 + `inv.over_ship_rate`), 로케이션 가용(잔량 − 다른 피킹 예약) ≥ 수량 | `shipment_line` | INV-E006 |
| 10 | `shipment_line` UPSERT(같은 행·LOT·로케이션이면 수량 합산). 지시가 OPEN이면 PICKING. **재고 트랜잭션 없음** | `shipment_line`, `ship_order` | – |
| 11 | 피킹 취소(unpick)는 행 삭제. 출하 취소(cancel)는 CANCELLED, 행 삭제, 확정 이력이 없으면 지시 OPEN | `shipment_line`, `shipment` | INV-E002 |

**출하 확정 (INV-F09)**

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 12 | `ship_order` 잠금 → `shipment` 잠금, version 확인 | 두 테이블 | PLT-E015, PLT-E014 |
| 13 | 출하·지시 상태 PICKING, 행 1개 이상 | `shipment` | INV-E002, INV-E022 |
| 14 | 행 재검증(피킹 뒤 보류·판정이 바뀔 수 있음): 상태, 유효기간, 잔량, 이중 단위 보조 수량·편차, 지시 행 누계 | `inventory_balance`, `UnitService.checkCatchWeight` | LOT-E002, LOT-E009, LOT-E005, INV-E006, UNIT-E015, UNIT-E006 |
| 15 | SHP TxnLine 생성 (−qty, −qty2, AVAILABLE, ref SHIPMENT와 shipment_line) | INV | – |
| 16 | `post` 호출. 잔량 0 LOT은 `closeIfEmpty(SHIPPED)` | `InventoryService.post`, `LotService.closeIfEmpty` | INV-E006, PLT-E014 |
| 17 | `shipment_line.inventory_txn_id` 기록 | `shipment_line` | – |
| 18 | `shipment_no` 채번 (잠금 순서상 마지막) | `NumberingService.next(SHIPMENT)` | PLT-E020 |
| 19 | shipment CONFIRMED, `ship_date`, `confirmed_at/by`, `txn_group_id` | `shipment` | – |
| 20 | `ship_order_line.shipped_qty` 누적. 전 행 달성이면 SHIPPED, 아니면 PICKING 유지(`inv.allow_partial_shipment = false`면 INV-E023) | `ship_order_line`, `ship_order` | INV-E023 |
| 21 | `ShipmentConfirmed` 기록 | `OutboxService.append` | – |

### 트랜잭션·잠금
- 지시 등록, 피킹 스캔 1회, 출하 확정은 각각 별도 트랜잭션이다. 피킹은 재고 트랜잭션을 만들지 않고 `shipment_line` 합계로 예약을 표현한다(OI-INV-08).
- 같은 LOT을 두 단말이 동시에 피킹하면 예약이 반영된 가용 수량으로 한쪽만 성공한다(TS-INV-29).
- 확정 순서: 지시 → 출하 → (`post`의 LOT, 잔량) → 출하번호 채번. 채번이 마지막이라 교착이 생기지 않는다. 확정 중 하나라도 재검증에 실패하면 전체 롤백한다(TS-INV-30).
- 확정된 출하는 1차에서 취소할 수 없다(OI-INV-04).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `ship_order` · `ship_order_line` | 등록 INSERT(OPEN), 상태 OPEN → PICKING → SHIPPED, `shipped_qty` 누적, 잔량 마감 `closed_short` |
| `shipment` | 피킹 시작 INSERT(PICKING), 확정 시 CONFIRMED·출하번호, 취소 시 CANCELLED |
| `shipment_line` | 피킹 UPSERT, 확정 시 `inventory_txn_id` 연결 (고객 ↔ LOT 정방향 추적) |
| `inventory_txn` | SHP(−) 행마다 1건 |
| `inventory_balance` | 감소 |
| `lot` | qty 동기화, 0이면 SHIPPED |
| `numbering_sequence` | SHIP_ORDER, SHIPMENT 증가 |
| `outbox_event` | `ShipmentConfirmed` |

### 이벤트
- 발행: `ShipmentConfirmed` (shipmentNo, shipOrderNo, customerId, shipDate, erpRef, lines[{lotNo, qty, qty2, unit, inputQty, inputUnit}]). 구독: IF가 ERP 출하 송신. 출하 지시·피킹은 이벤트가 없다.

### 시퀀스 다이어그램

```mermaid
sequenceDiagram
    participant H as 핸디 T-INV-04
    participant API as INV 출하 API
    participant Q as InventoryQuery
    participant INV as InventoryService
    participant LOT as LotService
    participant NS as NumberingService
    participant OB as OutboxService
    H->>API: POST /shipments (shipOrderId) - 피킹 시작
    loop LOT 스캔
        H->>API: POST /shipments/{id}/picks (lotNo, quantity)
        API->>Q: available (FIFO FEFO, 예약 반영)
        API->>API: shipment_line UPSERT (재고 예약)
        API-->>H: 행별 피킹 합계와 남은 수량
    end
    H->>API: POST /shipments/{id}/confirm
    API->>API: ship_order, shipment 잠금, 행 재검증
    API->>INV: post (SHP 묶음)
    INV->>LOT: adjustQty, closeIfEmpty (SHIPPED)
    INV-->>API: txnIds, closedLots
    API->>NS: next (SHIPMENT)
    API->>API: shipment CONFIRMED, shipped_qty 누적
    API->>OB: append ShipmentConfirmed
    API-->>H: 출하번호, 지시 상태, 종료 LOT
```

---

## 6. FLOW-INV-05 정합성 검증 배치

### 목적 / 트리거 / 참여자
- **목적**: 잔량·트랜잭션·LOT 수량의 불일치를 매일 찾아낸다. 자동 수정은 하지 않는다.
- **트리거**: 매일 배치(`inv.check_batch_time`, 기본 03:00 사이트 현지), W-INV-08 수동 실행(`INV_CHECK_RUN`).
- **참여자**: 화면 W-INV-08 / 서비스 정합성 검사기(읽기 전용) / 테이블 `inventory_txn`, `inventory_balance`, `lot`, `shipment`, `shipment_line`.

### 흐름도

```mermaid
flowchart TD
    A["배치 시작 또는 수동 실행"] --> B["테넌트 목록 순회"]
    B --> C["요청 컨텍스트에 테넌트 설정"]
    C --> D["REPEATABLE READ 읽기 전용 스냅샷 시작"]
    D --> E["C1 lot.qty와 잔량 합계"]
    E --> F["C2 잔량과 트랜잭션 누적"]
    F --> G["C3 보조 수량 누적"]
    G --> H["C4 재고 상태와 LOT 상태"]
    H --> I["C5 종료 LOT 잔량 또는 미종료 빈 LOT"]
    I --> J["C6 MOV STS 묶음 합계"]
    J --> K["C7 PROCESS 단계 LOT 잔량"]
    K --> L["C8 확정 출하 SHP 연결 누락"]
    L --> M{"불일치가 있는가?"}
    M -->|예| N["검사별 건수와 행 목록 기록"]
    M -->|아니오| O["정상 기록"]
    N --> P{"다음 테넌트 있음?"}
    O --> P
    P -->|예| B
    P -->|아니오| Q["종료 - 불일치는 조정 SYSTEM_FIX 또는 개발 조사"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 대상 테넌트·사이트 결정 (수동 실행은 site 지정 가능, 생략 시 테넌트 전체) | INV | PLT-E003 |
| 2 | 테넌트별 요청 컨텍스트 설정, `REPEATABLE READ` 읽기 전용 스냅샷(`START TRANSACTION WITH CONSISTENT SNAPSHOT`) | PLT 파이프라인 | – |
| 3 | C1: STOCK 단계 LOT의 `lot.qty` ≠ 잔량 합계 (BR-INV-03) | `lot`, `inventory_balance` | – |
| 4 | C2: 잔량 ≠ 트랜잭션 `qty_delta` 누적, 한쪽만 있는 키 포함 (BR-INV-03) | `inventory_balance`, `inventory_txn` | – |
| 5 | C3: 이중 단위 `qty2` ≠ `qty2_delta` 누적 (BR-UNIT-09) | 위와 같음 | – |
| 6 | C4: 잔량 > 0 행의 재고 상태 ≠ LOT 상태 (BR-INV-06) | `inventory_balance`, `lot` | – |
| 7 | C5: 종료 상태 LOT에 잔량이 있거나, 기본 LOT이 아닌 STOCK LOT이 잔량 0인데 종료 안 됨 (BR-INV-14) | `lot` | – |
| 8 | C6: MOV·STS 묶음 합계 ≠ 0 | `inventory_txn` | – |
| 9 | C7: PROCESS 단계 LOT에 잔량 있음 (BR-INV-05) | `inventory_balance`, `lot` | – |
| 10 | C8: 확정 출하 행에 SHP 연결 없음 (BR-INV-13) | `shipment_line`, `shipment` | – |
| 11 | 결과 집계 `{check, count, rows[]}`. 수동은 API 응답, 배치는 실행 로그 | INV | – |

### 트랜잭션·잠금
- 읽기 전용 `REPEATABLE READ` 스냅샷이다. 잠금을 걸지 않으므로 운영 트랜잭션을 막지 않는다.
- 자동 수정은 하지 않는다. 불일치는 INV-F04 조정(사유 `SYSTEM_FIX`)이나 개발 조사로 처리한다. 결과 보관·알림은 미결(OI-INV-05).

### 생성·변경 데이터
- 변경 없음. 결과는 응답·로그로만 남는다(전용 테이블 없음).

### 이벤트
- 없음.

---

## 7. `InventoryService.post` 내부 처리 순서

모든 흐름의 재고 전기가 거치는 유일한 진입점이다. **호출자의 트랜잭션 안에서만** 실행하며 자체 트랜잭션을 열지 않는다. 수량은 호출 업무가 이미 기준 단위로 환산해서 넘긴다.

### 흐름도

```mermaid
flowchart TD
    A["post 호출 - TxnLine 목록"] --> B{"1 건수 유형 수량 0 아님?"}
    B -->|아니오| E1["PLT-E010"]
    B -->|예| C{"2 유형별 부호와 역분개 부호?"}
    C -->|아니오| E2["INV-E016"]
    C -->|예| D{"3 MOV STS 짝 합계 0?"}
    D -->|아니오| E2
    D -->|예| F{"4 로케이션 사이트 소속 활성?"}
    F -->|아니오| E3["INV-E003"]
    F -->|예| G["5 LOT 행 잠금 - lot_id 오름차순"]
    G --> H{"6 LOT 존재 품목 일치?"}
    H -->|아니오| E4["LOT-E001 또는 INV-E004"]
    H -->|예| I{"7 stage가 STOCK?"}
    I -->|아니오| E5["INV-E017"]
    I -->|예| J{"8 플러스는 종료 LOT 아님 - 상태 일치?"}
    J -->|아니오| E6["LOT-E002 또는 INV-E018"]
    J -->|예| K{"9 역분개 원본 유효?"}
    K -->|아니오| E7["INV-E010"]
    K -->|예| L["잔량 행 INSERT IGNORE"]
    L --> M["잔량 행 id 오름차순 FOR UPDATE"]
    M --> N["이중 단위 qty2 결정"]
    N --> O["잔량 갱신 - qty와 qty2 증감"]
    O --> P{"11 qty가 0 이상?"}
    P -->|아니오| E8["INV-E006"]
    P -->|예| Q["qty가 0이면 qty2도 0"]
    Q --> R["inventory_txn INSERT"]
    R --> S["LOT 수량 동기화 - adjustQty"]
    S --> T{"합계 0이고 기본 LOT 아님이며 종료 유형?"}
    T -->|예| U["closeIfEmpty - 종료 상태"]
    T -->|아니오| V["PostResult 반환"]
    U --> V
```

### 단계

| 순서 | 내용 | 오류 |
|---|---|---|
| 1 | 검증 1~4를 잠금 없이 수행: txns 1건 이상·유형·`qty_delta ≠ 0`, 유형별 부호(역분개는 반대), MOV·STS 짝 합계 0, 로케이션 사이트 소속·활성(창고는 로케이션에서 결정) | PLT-E010, INV-E016, INV-E003 |
| 2 | **LOT 잠금**: 관련 `lot_id`를 오름차순 정렬해 `FOR UPDATE`. 이어서 LOT 존재·품목 일치, `stage = STOCK`, (+)트랜잭션은 종료 LOT 아님·재고 상태 = LOT 상태(STS·역분개 제외), 역분개 원본 검증 | PLT-E014, LOT-E001, INV-E004, INV-E017, LOT-E002, INV-E018, INV-E010 |
| 3 | **잔량 행 준비**: 재고 키 정렬 순으로 `INSERT IGNORE`(재고 키 유일 인덱스로 중복 무시) 한 뒤, 해당 행을 id 오름차순으로 `FOR UPDATE`. 같은 LOT의 잔량은 LOT 잠금 보유자만 바꾸므로 잔량 행끼리 교착이 없다 | PLT-E014 |
| 4 | **이중 단위 `qty2` 결정**: 입력이 있으면 그대로, (−)행은 `UnitService.proportionalQty2`(잔량 전부면 −`balance.qty2`), MOV·STS (+)행은 짝 (−)행의 반대 값, RCV·PRD·ADJ(+)에서 입력이 없으면 `qtyDelta × cw_expected_factor`(추정, 경고). 비이중 단위 품목에 `qty2` 있으면 오류 | INV-E016 |
| 5 | **잔량 갱신**: `qty += qtyDelta`, `qty2 += qty2Delta`, `last_txn_at = now()` | – |
| 6 | **음수 검사**: `qty < 0`이면 `{lotNo, location, balanceQty, requested}`와 함께 오류. `qty = 0`이면 `qty2 = 0`으로 정리(BR-UNIT-09) | INV-E006 |
| 7 | **`inventory_txn` INSERT**: `biz_date` = 사이트 현지 날짜, `txn_group_id` 공통 | – |
| 8 | **`lot.qty` 동기화**: LOT마다 `LotService.adjustQty(lotId, Σ qty_delta, Σ qty2_delta, ref)` (이번 처리의 변동량 합계). 역분개로 0 → 양수가 되면 LOT이 직전 상태로 복귀(BR-LOT-12, LOT 처리) | – |
| 9 | **LOT 종료**: 동기화 결과 qty = 0이고 기본 LOT이 아니면 `closeIfEmpty`. CON·ISS·ADJ → CONSUMED, SHP → SHIPPED, SCR → SCRAPPED, RTN → RETURNED. MOV·STS·RCV·PRD 묶음은 종료하지 않음 | – |
| 10 | `PostResult{txnGroupId, txnIds[], balances[], closedLots[]}` 반환. **이벤트는 만들지 않는다** | – |

- 이력 보호 장치: `inventory_txn`은 UPDATE·DELETE 트리거로 막고(BR-INV-02), 역분개는 유니크 인덱스로 원 트랜잭션당 1회로 제한한다. 잔량의 `qty >= 0`은 DB CHECK로 한 번 더 막는다(BR-INV-04).
- 보조 진입점 `changeStockStatus`(LOT-F03·F04), `reverse`(PRD-F06), `scrap`·`returnToSupplier`(QC-F04)는 내부에서 모두 `post`를 부른다.

### 시퀀스 다이어그램

```mermaid
sequenceDiagram
    participant C as 호출 업무 (INV PRD LOT QC)
    participant P as InventoryService.post
    participant DB as DB (lot, inventory_balance, inventory_txn)
    participant U as UnitService
    participant L as LotService
    C->>P: post(txns) - 호출자 트랜잭션 안
    P->>P: 검증 1~4 (잠금 없음)
    P->>DB: lot FOR UPDATE (id 오름차순)
    P->>P: 검증 5~9 (stage, 상태, 역분개)
    P->>DB: balance INSERT IGNORE
    P->>DB: balance FOR UPDATE (id 오름차순)
    P->>U: proportionalQty2 (필요 시)
    P->>DB: balance 갱신, 음수 검사
    P->>DB: inventory_txn INSERT
    P->>L: adjustQty (LOT별 변동량 합계)
    P->>L: closeIfEmpty (잔량 0, 종료 유형)
    P-->>C: PostResult (이벤트는 호출 업무가 기록)
```

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.0.1 | 2026-12-03 | PostgreSQL 전용 표현(ON CONFLICT, set_config, RLS 등)을 MariaDB 기준(INSERT IGNORE, ON DUPLICATE KEY UPDATE, 요청 컨텍스트)으로 정정 |
| v1.1 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
