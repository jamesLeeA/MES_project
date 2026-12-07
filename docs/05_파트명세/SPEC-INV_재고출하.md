# SPEC-INV 재고·출하 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-INV |
| 버전 | v1.2 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 FLOW | [FLOW-INV 재고·출하 처리흐름](../04_처리흐름/FLOW-INV_재고출하.md) |
| 이전 문서 | `docs/_archive/specs_v0.1/SPEC-LOT-001_자재LOT_공정LOT_운영명세서.md` §4.3, §7(F05·F14), §10, §11 (재고 부분 이관) |
| 관련 파트 | LOT(LOT 생성·상태·종료), UNIT(환산·이중 단위), WO(자재 요청), PRD(투입·생산입고), QC(검사·불합격 처리), IF(ERP·라벨) |

---

## 1. 목적과 범위

### 1.1 목적
- 모든 재고 변동을 **LOT·로케이션·재고 상태 단위의 트랜잭션**으로 기록하고, 잔량을 같은 트랜잭션에서 갱신하는 규칙을 정한다.
- 입고, 이동, 불출, 조정·폐기·반품, 출하(지시·피킹·확정)의 처리 순서와 검증을 정한다.
- 다른 파트가 재고를 바꿀 때 부르는 **유일한 진입점 `InventoryService.post`의 계약**을 정한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 요약 |
|---|---|---|---|
| INV-F01 | 자재 입고 | C | 입고 문서 작성·확정, LOT 생성(LOT-F01) 요청, RCV 기록, 수입검사 연결 |
| INV-F02 | 이동 | C | 로케이션 간 이동(LOT 번호 유지), MOV 짝 기록 |
| INV-F03 | 불출(자재 요청 이행) | C | WO 자재 요청을 보고 창고 → 현장 MOV, 이벤트로 WO에 이행 통보 |
| INV-F04 | 재고 조정 | C | 실물 차이 조정(±), 이력 없는 재고 LOT 생성, 사유·승인 |
| INV-F05 | 폐기 | C | SCR 기록, 잔량 0이면 LOT SCRAPPED |
| INV-F06 | 반품 | C | 공급사 반품 RTN 기록, 잔량 0이면 LOT RETURNED |
| INV-F07 | 출하 지시 | C | 고객·품목·수량·납기 등록(수동·엑셀) |
| INV-F08 | 피킹 | C | LOT 스캔, 상태·유효기간·선입선출 검증, 예약 |
| INV-F09 | 출하 확정 | C | SHP 기록, LOT 종료(SHIPPED), 출하번호 채번, ERP 송신 이벤트 |
| INV-F10 | 재고·재공 조회 | C | 품목·LOT·로케이션·상태별 재고, 공정 중 LOT, 트랜잭션 이력, 가용 LOT |
| INV-F11 | 정합성 검증 배치 | C | 잔량·트랜잭션·LOT 수량 불일치 매일 점검 |
| (확장) | 재고 실사 | S | 핸디로 로케이션·LOT 스캔 실사 → 조정 일괄 생성 |
| (확장) | 안전재고·결품 경고 | S | 최소 재고 미달 알림 |
| (확장) | 외주 출고·입고 | S | 외주처 로케이션, 외주 재고 |
| (확장) | 박스·팔레트 번호 | S | `shipment_line.box_no`, 포장 라벨 (OI-LOT-10) |
| (확장) | 고객 반품 입고, 출하 취소 | S | 고객 반품 RCV, 확정 출하 역분개 |
| (확장) | 재고 월 마감 | S | 기간 마감 후 소급 트랜잭션 차단 (D-INV-05) |
| (확장) | 사이트 간 이동 | S | 출고 사이트 MOV(−) / 입고 사이트 MOV(+) 2단계 |
| (확장) | 적치 위치 추천·피킹 경로 | A | 창고 고급 기능 |

### 1.3 제외 항목
- LOT 생성·채번·상태 전이·분할·병합 자체: LOT. INV는 `LotService`를 호출한다.
- 자재 투입(CON)·생산입고(PRD)의 업무 검증: PRD. INV는 `post`로 기록만 한다.
- 자재 요청 문서(`material_request`) 생성·상태 변경: WO. INV는 조회하고 이벤트 `StockMoved`로 이행을 알린다.
- 검사 의뢰·판정: QC. 반품·폐기 처리는 QC가 INV 서비스를 호출한다.
- 공정 중 LOT(`lot.stage = PROCESS`)의 수량: 재고 트랜잭션을 만들지 않는다(LOT·PRD).

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| 재고 트랜잭션 | 재고 변동 한 건. `inventory_txn` 한 행. 불변 |
| 트랜잭션 묶음 | 한 업무 처리에서 생긴 트랜잭션들. 같은 `txn_group_id` |
| 재고 잔량 | 재고 키별 현재 수량. `inventory_balance`. 트랜잭션 누적과 항상 같다 |
| 재고 키 | 테넌트 · 사이트 · 로케이션 · LOT · 재고 상태 |
| 재고 상태 (stock_status) | 잔량의 사용 가능 상태. PENDING_QC · AVAILABLE · ON_HOLD. LOT 상태(`lot.status`)와 같게 유지 |
| 역분개 | 잘못된 트랜잭션을 지우지 않고 반대 부호 트랜잭션(`reversal_of_txn_id`)으로 취소 |
| 기본 LOT | LOT 미관리 품목의 품목·사이트별 내부 LOT(`lot.is_default = true`, 번호 `{ITEM_CODE}-DEFAULT`) |
| 불출 | 자재 요청에 따라 창고 로케이션에서 현장 로케이션으로 옮기는 이동 |
| 피킹 | 출하 지시에 맞춰 LOT을 스캔해 출하 대상으로 고르는 작업. 재고는 아직 줄지 않고 **예약**된다 |
| 예약 수량 | 피킹 중(`shipment.status = PICKING`)인 출하 행 수량. 다른 피킹·이동의 가용 수량에서 뺀다 |
| 가용 수량 | AVAILABLE 잔량 − 예약 수량 |
| 선입선출 (FIFO) / 유효기간 우선 (FEFO) | 먼저 들어온 LOT / 유효기간이 먼저 끝나는 LOT부터 쓰는 규칙. `item_site.issue_rule` |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-01 | 재고 = `inventory_txn`의 누적. 잔량은 같은 트랜잭션에서 함께 갱신하는 조회용 집계 | 이력 보존, 감사 |
| P-02 | **재고 변경은 `InventoryService.post` 한 곳**. 다른 코드는 `inventory_balance`를 직접 UPDATE하지 않는다 | 정합성 |
| P-03 | 트랜잭션은 불변. 정정은 역분개 | 이력 보존 |
| P-04 | 모든 수량은 품목 기준 단위로 저장, 입력 단위·수량은 원본으로 함께 저장(UNIT) | 집계 단순화 |
| P-05 | 공정 중 LOT은 재고 트랜잭션을 만들지 않는다. 재고 트랜잭션은 STOCK 단계 LOT에만 생긴다 | 데이터 양 억제 |
| P-06 | LOT 미관리 품목도 `lot_id`를 가진다(기본 LOT) | 재고 키·백플러시 단일화 |
| P-07 | 재고 상태는 LOT 상태를 따른다. 상태 이동은 STS 트랜잭션 짝으로 기록 | 상태별 재고 조회 |
| P-08 | 같은 LOT의 잔량은 여러 로케이션에 나뉠 수 있다. `lot.qty` = 잔량 합계 | 부분 이동 허용(D-TRC-06) |
| P-09 | 현장 요청은 `client_request_id`로 멱등 처리 | 무선망 재전송 |

### 3.1 호출 관계

```
 PRD ──(CON·PRD·역분개)──▶ InventoryService.post
 LOT ──(STS·분할 MOV)────▶ InventoryService.post / changeStockStatus
 QC  ──(불합격 처리)─────▶ InventoryService.scrap / returnToSupplier
 INV ──▶ LotService.create · getOrCreateDefault · adjustQty · closeIfEmpty   (LOT)
 INV ──▶ UnitService · RequirementCalculator                                       (UNIT)
 INV ──(조회만)──▶ material_request(_line) (WO), lot (LOT)
 INV ──(이벤트)──▶ StockMoved → WO 자재 요청 이행 갱신
```

### 3.2 잠금 순서
기준 문서 §4.10을 따른다: 작업지시 → 공정 LOT → **자재 LOT(id 오름차순) → 재고 잔량(id 오름차순)** → 채번 시퀀스.
- INV 문서 행(입고, 출하 지시, 출하, 조정)은 업무 시작 시 먼저 잠근다(작업지시와 같은 "문서" 위치).
- `post`는 LOT 행을 먼저, 잔량 행을 다음에 잠근다. 같은 LOT의 잔량 행은 LOT 잠금을 가진 트랜잭션만 바꾸므로 잔량 행끼리 교착이 생기지 않는다.
- 출하번호(SHIPMENT) 채번은 `post` 뒤에 한다. 입고 확정에서 새 LOT 채번(LOT-F01)이 `post`보다 먼저 일어나지만, 새로 만든 LOT·잔량 행은 다른 트랜잭션과 경합하지 않으므로 교착 위험이 없다.
- 잠금 대기 5초 초과 시 PLT-E014.

---

## 4. 데이터 모델

### 4.1 관계도

```mermaid
erDiagram
    lot ||--o{ inventory_txn : "LOT별 변동"
    lot ||--o{ inventory_balance : "로케이션·상태별 잔량"
    location ||--o{ inventory_balance : "보관 위치"
    inventory_txn ||--o| inventory_txn : "역분개"
    partner ||--o{ receipt : "공급사"
    receipt ||--|{ receipt_line : "입고 행"
    receipt_line }o--o{ lot : "생성 LOT"
    lot ||--o{ inventory_adjustment : "조정·폐기·반품"
    partner ||--o{ ship_order : "고객"
    ship_order ||--|{ ship_order_line : "지시 행"
    ship_order ||--o{ shipment : "출하"
    shipment ||--|{ shipment_line : "출하 LOT"
    ship_order_line ||--o{ shipment_line : "이행"
    lot ||--o{ shipment_line : "출하 LOT"
    shipment_line |o--o| inventory_txn : "SHP"
```

### 4.2 테이블 설명

| 테이블 | 구분 | 설명 | 주요 컬럼 |
|---|---|---|---|
| `inventory_txn` | 불변 이력 | 재고 변동 한 건. UPDATE·DELETE 금지(트리거) | txn_type, txn_group_id, lot_id, location_id, stock_status, qty_delta, qty2_delta, input_unit_id, input_qty, ref_doc_*, reversal_of_txn_id |
| `inventory_balance` | 집계 | 재고 키별 잔량. `post`만 갱신. `qty >= 0` | (tenant, site, location, lot, stock_status), qty, qty2 |
| `receipt` | 문서 | 입고 헤더. DRAFT → CONFIRMED | receipt_no, supplier_id, receipt_date, expected_ref, erp_ref |
| `receipt_line` | 문서 행 | 입고 품목·수량·공급사 LOT·제조일·유효기간·포장 수, 생성 LOT | item_id, input_unit_id, input_qty, qty, qty2, supplier_lot_no, package_count, created_lot_ids |
| `inventory_adjustment` | 문서 | 조정·폐기·반품 한 건(LOT·로케이션 하나) | adj_type(ADJUST/SCRAP/RETURN), status, qty_delta, reason_code, 승인 정보 |
| `ship_order` | 문서 | 출하 지시 헤더 | ship_order_no, customer_id, due_date, erp_ref, status |
| `ship_order_line` | 문서 행 | 품목·지시 수량·출하 수량 | item_id, qty, shipped_qty, input_unit_id, input_qty |
| `shipment` | 문서 | 출하 한 건(피킹 → 확정). 한 지시에 여러 출하(분할 출하) | shipment_no, ship_order_id, status, ship_date |
| `shipment_line` | 문서 행 | 출하 LOT·수량. 고객 ↔ LOT 연결(정방향 추적) | lot_id, location_id, qty, qty2, box_no(2차), inventory_txn_id |

참조(조회만): `lot`(LOT), `item`·`item_site`·`location`·`warehouse`·`partner`(MD), `unit`(UNIT), `material_request`·`material_request_line`(WO, FK 없음).

### 4.3 트랜잭션 유형

| txn_type | 이름 | 부호 | 발생 기능 | ref_doc_type | 잔량 0 시 LOT 종료 상태 |
|---|---|---|---|---|---|
| RCV | 입고 | + | INV-F01 | RECEIPT | – |
| ISS | 기타 출고 | − | (2차: 샘플·외주 출고, 1차 예약) | MISC_ISSUE | CONSUMED |
| CON | 투입 | − | PRD-F03·F04 (스캔·백플러시) | PROD_REPORT | CONSUMED |
| PRD | 생산입고 | + | PRD-F05 | PROD_REPORT | – |
| MOV | 이동·불출·분할 | ± 짝 | INV-F02·F03, LOT-F05·F06 | MOVE · MAT_REQUEST · LOT_SPLIT · LOT_MERGE | – (병합 원 LOT은 LOT이 종료) |
| SHP | 출하 | − | INV-F09 | SHIPMENT | SHIPPED |
| ADJ | 조정 | ± | INV-F04 | ADJUSTMENT | CONSUMED |
| SCR | 폐기 | − | INV-F05 | ADJUSTMENT | SCRAPPED |
| RTN | 반품 | − | INV-F06 | ADJUSTMENT | RETURNED |
| STS | 재고 상태 이동 | ± 짝 | LOT-F03·F04 (`changeStockStatus`) | LOT_STATUS | – |

- 역분개 트랜잭션은 원 트랜잭션과 **같은 유형, 반대 부호, 같은 절대값**이며 `reversal_of_txn_id`를 가진다(한 번만).
- MOV 짝: 같은 묶음 안에서 품목·재고 상태별 합계 0. LOT은 같아야 하며, `LOT_SPLIT`·`LOT_MERGE`일 때만 LOT이 다를 수 있다.
- STS 짝: 같은 묶음 안에서 LOT·로케이션별 합계 0, 재고 상태만 다르다.

### 4.4 업무별로 쌓이는 데이터

| 업무 | inventory_txn | inventory_balance | lot (LOT 서비스) | INV 문서 |
|---|---|---|---|---|
| 자재 입고 | RCV(+) | 증가 | 생성(LOT-F01) 또는 기본 LOT | receipt CONFIRMED |
| 검사 판정·보류 | STS(−/+) | 상태 이동 | status 변경 | – |
| 이동·불출 | MOV(−/+) | 위치 이동 | qty 변동 없음 | – |
| 투입 | CON(−) | 감소 | qty 동기화, 0이면 CONSUMED | – |
| 생산입고 | PRD(+) | 증가 | stage=STOCK(LOT) 후 qty 동기화 | – |
| 조정·폐기·반품 | ADJ/SCR/RTN | 증감 | qty 동기화, 0이면 종료 | inventory_adjustment POSTED |
| 피킹 | 없음 | 없음(예약만) | – | shipment PICKING, shipment_line |
| 출하 확정 | SHP(−) | 감소 | 0이면 SHIPPED | shipment CONFIRMED, shipped_qty |

---

## 5. 상태 모델

### 5.1 입고 (`receipt.status`)

```mermaid
stateDiagram-v2
    [*] --> DRAFT: 작성
    DRAFT --> CONFIRMED: 확정 (LOT 생성, RCV)
    DRAFT --> CANCELLED: 취소
    CONFIRMED --> [*]
    CANCELLED --> [*]
```

| 전이 | 조건 | 권한 |
|---|---|---|
| DRAFT → CONFIRMED | 행 1개 이상, 모든 행 검증 통과(INV-F01) | INV_RECEIPT |
| DRAFT → CANCELLED | 사유 입력 | INV_RECEIPT |
| CONFIRMED → (취소) | 1차 미지원. 반품(INV-F06) 또는 조정(INV-F04, 사유 RECEIPT_ERROR)으로 정정 (OI-INV-03) | – |

### 5.2 출하 지시 (`ship_order.status`)

```mermaid
stateDiagram-v2
    [*] --> OPEN: 등록
    OPEN --> PICKING: 첫 피킹
    PICKING --> OPEN: 피킹 전부 취소
    PICKING --> SHIPPED: 확정 후 전 행 출하 완료 또는 잔량 마감
    OPEN --> CANCELLED: 취소
    SHIPPED --> [*]
    CANCELLED --> [*]
```

| 전이 | 조건 |
|---|---|
| OPEN → PICKING | 피킹 행이 처음 생길 때 (INV-F08) |
| PICKING → OPEN | 피킹 중 출하를 취소했고 출하 확정 이력이 없을 때 |
| PICKING → SHIPPED | 출하 확정 후 모든 행 `shipped_qty ≥ qty`, 또는 잔량 마감(`closed_short = true`, 피킹 중 출하 없음) |
| PICKING 유지 | 분할 출하 확정 후 남은 수량이 있을 때 |
| OPEN → CANCELLED | 피킹·확정 이력이 없을 때. 사유 필수 |

### 5.3 출하 (`shipment.status`)

| 상태 | 의미 | 전이 |
|---|---|---|
| PICKING | 피킹 중. 행 추가·삭제 가능, 재고 예약 | → CONFIRMED (INV-F09), → CANCELLED (피킹 취소) |
| CONFIRMED | 출하 확정. SHP 기록, 출하번호 있음 | 종료 (1차 취소 불가, OI-INV-04) |
| CANCELLED | 피킹 취소. 예약 해제 | 종료 |

### 5.4 조정 (`inventory_adjustment.status`)

| 상태 | 의미 | 전이 |
|---|---|---|
| REQUESTED | 요청(승인 대기) | → POSTED (승인), → REJECTED (반려), → CANCELLED (요청자 취소) |
| POSTED | 재고 반영 완료 | 종료 |
| REJECTED | 반려 | 종료 |
| CANCELLED | 취소 | 종료 |

- `inv.adjust_approval_required = false`이거나 QC 불합격 처리에서 호출하면 요청 즉시 POSTED.

### 5.5 재고 상태 (`inventory_balance.stock_status`)
- 값: PENDING_QC · AVAILABLE · ON_HOLD. STOCK 단계 LOT의 `lot.status`와 같다.
- LOT 상태가 바뀌면 LOT이 `InventoryService.changeStockStatus`를 호출해 STS 짝으로 잔량 행을 옮긴다.
- 종료 상태(CONSUMED · SHIPPED · SCRAPPED · RETURNED) LOT은 잔량 0이므로 잔량 행 상태는 그대로 둔다.

| 업무 | PENDING_QC | AVAILABLE | ON_HOLD |
|---|---|---|---|
| 이동(F02) | O | O | O |
| 불출(F03)·피킹(F08)·출하(F09) | X (LOT-E002) | O | X (LOT-E009) |
| 조정(F04) | O | O | O |
| 폐기(F05) | X (INV-E005) | O | O |
| 반품(F06) | X (INV-E005) | X (INV-E005) | O |

---

## 6. 기능 명세

### 6.0 `InventoryService.post` 계약 (유일한 재고 변경 진입점)

```
InventoryService.post(cmd: PostCommand): PostResult

PostCommand
  txnGroupId?         # 없으면 새로 생성
  clientRequestId?    # 호출 업무의 멱등 키 (기록용)
  bizDate?            # 없으면 사이트 현지 오늘
  txns: TxnLine[]
TxnLine
  txnType, itemId, lotId, locationId, stockStatus,
  qtyDelta: Decimal (기준 단위, 부호 포함), qty2Delta?: Decimal,
  inputUnitId?, inputQty?,
  refDocType?, refDocId?, refLineId?, reasonCode?, memo?,
  reversalOfTxnId?
PostResult
  txnGroupId, txnIds[], balances[{balanceId, lotId, locationId, stockStatus, qty, qty2}], closedLots[{lotId, status}]
```

- **호출자 트랜잭션 안에서만** 실행한다(자체 트랜잭션을 열지 않음). 호출자가 롤백하면 함께 롤백된다.
- 수량은 이미 기준 단위여야 한다(환산은 호출 업무가 `UnitService.toBase`로 먼저 수행).

**검증 (순서대로, 실패 시 전체 오류)**

| No | 검증 | 오류 |
|---|---|---|
| 1 | txns 1건 이상, txn_type 값, qty_delta ≠ 0 | PLT-E010 |
| 2 | 유형별 부호(§4.3). 역분개는 반대 부호 | INV-E016 |
| 3 | MOV 짝 합계 0(품목·재고 상태별, LOT은 LOT_SPLIT·LOT_MERGE 외 동일), STS 짝 합계 0(LOT·로케이션별) | INV-E016 |
| 4 | 로케이션이 요청 사이트 소속·활성. 창고는 로케이션에서 결정 | INV-E003 |
| 5 | LOT 행 잠금(`SELECT … FOR UPDATE`, lot_id 오름차순) | PLT-E014 |
| 6 | LOT 존재, 같은 테넌트·사이트, `lot.item_id = itemId` | LOT-E001, INV-E004 |
| 7 | `lot.stage = STOCK` | INV-E017 |
| 8 | (+) 트랜잭션(STS·역분개 제외): LOT이 종료 상태가 아니고 `stockStatus = lot.status` | LOT-E002, INV-E018 |
| 9 | 역분개: 원 트랜잭션 존재, 같은 LOT·로케이션·재고 상태·유형, 절대값 같음, 아직 역분개 안 됨 | INV-E010 |
| 10 | 이중 단위: 비이중 단위 품목은 qty2Delta 없어야 함 / 이중 단위 품목은 아래 규칙으로 채움 | INV-E016 |
| 11 | 잔량 반영 후 `qty ≥ 0` (`inv.allow_negative_stock = false`) | INV-E006 |

**처리 (트랜잭션 안 순서)**

```
1. 검증 1~4 (잠금 없이)
2. LOT 잠금: 관련 lot_id 를 오름차순 정렬해 FOR UPDATE                 (검증 5~9)
3. 잔량 행 준비: 재고 키 정렬 순으로
     INSERT IGNORE INTO inventory_balance (... qty 0 ...)   -- 재고 키(tenant_id, site_id, location_id, lot_id, stock_status) 유일 인덱스로 중복 무시
   후 해당 행들을 id 오름차순으로 SELECT ... FOR UPDATE
4. 이중 단위 qty2 결정 (검증 10)
     - 입력이 있으면 그대로
     - (−) 행: UnitService.proportionalQty2(balance.qty, balance.qty2, qtyDelta)
               잔량 전부를 빼면 −balance.qty2 (BR-UNIT-09)
     - MOV·STS 의 (+) 행: 짝 (−) 행 qty2 의 부호 반대 값
     - RCV·PRD·ADJ(+) 에서 입력이 없으면 qtyDelta × item.cw_expected_factor (추정, 경고 표시 — BLOCK 은 업무 기능에서 미리 차단)
5. 잔량 갱신: qty += qtyDelta, qty2 += qty2Delta, last_txn_at = now()
6. 음수 검사 (검증 11): qty < 0 → INV-E006 {lotNo, location, balanceQty, requested}
   qty = 0 이면 qty2 = 0 으로 정리
7. inventory_txn INSERT (biz_date = 사이트 현지 날짜, txn_group_id 공통)
8. LOT 수량 동기화: LOT 마다 LotService.adjustQty(lotId, Σqty_delta, Σqty2_delta, ref)
   (이번 post 에서 그 LOT 에 생긴 변동량 합계. 역분개로 0 → 양수가 되면 LOT 이 직전 상태로 복귀 — BR-LOT-12, LOT 처리)
9. LOT 종료: 동기화 결과 qty = 0 이고 기본 LOT 이 아니면
   LotService.closeIfEmpty(lotId, §4.3 종료 상태)  — CON/ISS/ADJ → CONSUMED, SHP → SHIPPED, SCR → SCRAPPED, RTN → RETURNED
   (MOV·STS·RCV·PRD 묶음은 종료하지 않음. 병합 원 LOT 종료는 LOT 이 수행)
10. PostResult 반환. 이벤트는 호출 업무가 기록 (post 는 이벤트를 만들지 않음)
```

**보조 진입점** (모두 내부에서 `post`를 부른다)

| 메서드 | 호출자 | 내용 |
|---|---|---|
| `InventoryService.changeStockStatus(lotId, fromStatus, toStatus, ref)` | LOT-F03·F04 | LOT의 모든 잔량 행(qty > 0, fromStatus)을 STS 짝으로 toStatus로 이동. LOT은 `lot.status`를 먼저 바꾼 뒤 호출 |
| `InventoryService.reverse(txnGroupId \| txnIds[], reason)` | PRD-F06 | 원 트랜잭션의 역분개 묶음 생성 |
| `InventoryService.scrap(cmd)` | QC-F04, INV-F05 | 조정 문서(SCRAP, POSTED) 생성 + SCR |
| `InventoryService.returnToSupplier(cmd)` | QC-F04, INV-F06 | 조정 문서(RETURN, POSTED) 생성 + RTN |
| `InventoryQuery.available(itemId, siteId, locationId?, rule)` | PRD(백플러시), INV-F03·F08 | 가용 LOT 목록(§6.12) |

### INV-F01 자재 입고

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-INV-01(입고 등록), T-INV-01(입고 스캔: 작성과 확정을 한 요청으로) · `POST /api/v1/inv/receipts`, `PATCH /api/v1/inv/receipts/{id}`, `POST /api/v1/inv/receipts/{id}/confirm`, `POST /api/v1/inv/receipts/{id}/cancel` · IF 엑셀 업로드(IF-F01) |
| 권한 | `INV_RECEIPT` |
| 입력 | 헤더: site(X-Site-Id), supplier_id, receipt_date, expected_ref(입고 예정 번호, 선택), erp_ref(선택), 기본 창고. 행: item_id, location_id, quantity `{value, unit}`, qty2(이중 단위), supplier_lot_no, mfg_date, expiry_date, package_count, package_measures(가변 포장 실측 목록), erp_line_ref. client_request_id |
| 검증 | ① 확정 시 receipt DRAFT (INV-E002) ② 공급사 활성·공급사 유형 (INV-E019) ③ 품목 활성, 해당 사이트 `item_site` 존재 (PLT-E012) ④ 로케이션이 사이트 소속·활성 (INV-E003) ⑤ 단위: `validateUse(RECEIPT)` (UNIT-E008), `validateInput` (UNIT-E003), `toBase` (UNIT-E001, UNIT-E004) ⑥ 이중 단위: `checkCatchWeight` (UNIT-E015, UNIT-E006 또는 경고) ⑦ `lot_gen_rule` 요구 정보: PER_SUPPLIER_LOT → supplier_lot_no 필수, PER_PACKAGE → package_count ≥ 1, 가변 포장 단위면 package_measures 개수 = package_count (INV-E020) ⑧ 유효기간: `expiry_required` 품목은 expiry_date 또는 `shelf_life_days` 계산 가능 (LOT-E020), expiry_date ≥ mfg_date (PLT-E010) ⑨ LOT 미관리 품목이 수입검사 대상(`qc_on_receipt`)이면 오류 (INV-E021) |
| 처리 | 아래 순서, 하나의 트랜잭션 |
| 출력 | receipt(id, receipt_no, status), 행별 생성 LOT 목록(lot_id, lot_no, qty, unit, status), 라벨 출력 대상 |
| 이벤트 | `MaterialReceived` (LOT 생성마다 LOT이 `LotCreated`) |

```
작성(DRAFT): receipt_no = NumberingService.next(RECEIPT), 행 저장 시 qty = UnitService.toBase(...) 미리 계산
확정:
1. receipt 행 잠금 (FOR UPDATE), version 확인
2. 행마다 (line_no 순):
   a. item_site.lot_controlled = false
        → lot = LotService.getOrCreateDefault(itemId, siteId)   (status AVAILABLE)
          LOT 구성 = [(lot, qty, qty2, input_unit, input_qty)]
   b. lot_controlled = true → item_site.lot_gen_rule 로 LOT 구성 결정
        PER_RECEIPT_LINE · PER_SUPPLIER_LOT · MANUAL → 1개 (행 전체 수량)
        PER_PACKAGE → package_count 개
            가변 포장 단위: LOT 별 qty = package_measures[i].qty (기준 단위), qty2 = 실측
            고정 포장 단위: LOT 별 qty = qty ÷ package_count, 끝자리 오차는 마지막 LOT 에
        생산용 규칙(PER_WO, PER_QTY, PER_SHIFT, PER_DAY) → PER_RECEIPT_LINE 으로 처리
      LOT 마다 LotService.create({ itemId, siteId, origin: RECEIPT, qty, qty2,
            initialStatus: qc_on_receipt ? PENDING_QC : AVAILABLE,
            supplierId, supplierLotNo, mfgDate, expiryDate, receivedAt: now,
            ref: {RECEIPT, receiptId, lineId} })                       (LOT-F01, LOT_RM 채번)
   c. 가변 포장 단위면 LOT 마다 UnitService.registerLotMeasure(lot, inputUnit, factor = 그 LOT의 실측 수량 ÷ 포장 1개, source)
   d. RCV TxnLine 생성: +qty, qty2, stock_status = lot.status, location,
      input_unit/input_qty = (PER_PACKAGE 면 1 포장, 아니면 행 입력값)
3. InventoryService.post(전체 RCV, 새 txn_group_id)
4. receipt_line.created_lot_ids 기록, receipt.status = CONFIRMED, confirmed_at/by, txn_group_id
5. OutboxService.append(MaterialReceived)
```

- 수입검사 의뢰는 QC가 `MaterialReceived`를 구독해 만든다(QC-F01). INV는 QC를 호출하지 않는다.
- 라벨 출력은 IF가 `LotCreated`를 구독하거나 화면에서 LOT-F02를 호출한다.

### INV-F02 이동

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-INV-02(이동 스캔), W-INV-05(재고 조회에서 이동) · `POST /api/v1/inv/moves` |
| 권한 | `INV_MOVE` |
| 입력 | lines[{lot(스캔 lot_no 또는 lot_id), from_location_id, to_location_id, quantity(생략 시 출발 로케이션 잔량 전부), stock_status(생략 시 출발 잔량 상태)}], reason_code(선택), client_request_id |
| 검증 | ① LOT 존재 (LOT-E001), STOCK 단계 (INV-E017) ② 출발 ≠ 도착 (INV-E007) ③ 두 로케이션 모두 요청 사이트 소속·활성 (INV-E003) ④ 수량 > 0, 단위 검증 (INV-E008, UNIT-E003) ⑤ 출발 잔량 − 예약 수량 ≥ 이동 수량 (INV-E006) |
| 처리 | 1. 수량 기준 단위 환산 2. MOV 짝(출발 −, 도착 +, 같은 LOT·재고 상태) 생성 3. `post` (ref_doc_type = MOVE) 4. `StockMoved` 기록 |
| 출력 | txn_group_id, 이동 후 출발·도착 잔량 |
| 이벤트 | `StockMoved` |

- LOT 번호는 그대로이고 위치만 바뀐다. 부분 이동이면 같은 LOT이 두 로케이션에 나뉜다(P-08).
- 이중 단위 품목은 보조 수량을 입력받지 않고 비례 계산한다(BR-UNIT-08 예외).
- 현장 잔량 반납(현장 → 창고)도 이동으로 처리한다(ref_doc_type = MOVE, reason_code = RETURN_TO_WH).

### INV-F03 불출 (자재 요청 이행)

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-INV-03(불출 스캔) · `GET /api/v1/inv/issue-requests`(불출 대기 목록), `POST /api/v1/inv/issues` |
| 권한 | `INV_ISSUE` |
| 입력 | material_request_id, lines[{material_request_line_id, lot(스캔), from_location_id, quantity}], client_request_id |
| 검증 | ① 자재 요청 존재, 같은 사이트, 상태 REQUESTED·PARTIAL (INV-E013) ② LOT 품목 = 요청 행 품목 (INV-E004) ③ LOT·잔량 상태 AVAILABLE (PENDING_QC: LOT-E002, ON_HOLD: LOT-E009) ④ 유효기간: `expiry_date < 오늘`이면 `inv.expired_lot_policy` BLOCK → LOT-E005, WARN → 경고 ⑤ 선입선출: `item_site.issue_rule`(FIFO/FEFO/NONE)로 더 앞선 가용 LOT이 있으면 `issue_rule_enforce` OFF 무시 / WARN 경고 / BLOCK INV-E009 ⑥ 불출 누계 + 이번 수량 ≤ 요청 수량 × (1 + `inv.over_issue_rate`) (INV-E014) ⑦ 출발 가용 수량 ≥ 수량 (INV-E006) |
| 처리 | 1. 수량 환산(용도 ISSUE) 2. MOV 짝(출발 −, 도착 = `material_request.to_location_id` +) 3. `post` (ref_doc_type = MAT_REQUEST, ref_doc_id = 요청 id, ref_line_id = 요청 행 id) 4. `StockMoved` 기록(요청 행별 이번 불출 수량과 누계 포함) |
| 출력 | 행별 불출 수량·누계·남은 수량 |
| 이벤트 | `StockMoved` → WO가 `material_request_line.issued_qty`와 요청 상태(PARTIAL·FULFILLED) 갱신 |

- **불출 누계는 INV 트랜잭션에서 계산**한다: 해당 요청 행을 참조하는 MOV(+) 합계 − 역분개. WO의 `issued_qty`는 이벤트로 늦게 갱신되므로 검증에 쓰지 않는다.
- INV는 WO 서비스를 호출하지 않는다(호출 방향). 요청 상태 변경은 WO가 이벤트를 받아 한다.
- 읽는 WO 컬럼(조회만): `material_request(id, site_id, wo_id, status, to_location_id)`, `material_request_line(id, material_request_id, item_id, req_qty)`.
- 불출 강제 설정(`prd.require_issue_before_consume`, PRD) 여부와 관계없이 불출은 이동 트랜잭션만 만든다. 투입(CON)은 PRD가 한다.

### INV-F04 재고 조정

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-INV-02 · `POST /api/v1/inv/adjustments` (adj_type = ADJUST), `POST /api/v1/inv/adjustments/{id}/approve` · `/reject` · `/cancel` |
| 권한 | 요청 `INV_ADJUST_REQUEST`, 승인·반려 `INV_ADJUST_APPROVE` |
| 입력 | lot_id(기존 LOT) 또는 create_new_lot + 새 LOT 속성(품목, 공급사 LOT, 제조일, 유효기간), location_id, stock_status, counted_qty(실물 수량) 또는 quantity_delta(±), qty2_delta(이중 단위), reason_code(공통코드 INV_ADJ_REASON), memo, client_request_id |
| 검증 | ① 사유 필수 (INV-E011) ② 기존 LOT: 존재·STOCK 단계 (LOT-E001, INV-E017), (+)조정은 종료 상태 LOT 불가 (LOT-E002) ③ 새 LOT: 수량 > 0, 품목 LOT 관리 대상 (INV-E020) ④ 로케이션 사이트 소속 (INV-E003) ⑤ 변동 수량 ≠ 0 (INV-E008) ⑥ (−)조정: 잔량 − 예약 ≥ \|변동\| (INV-E006) ⑦ 승인 시: 상태 REQUESTED (INV-E002), 승인자 ≠ 요청자 (INV-E012), 잔량 재확인 (INV-E006) |
| 처리 | 요청: `adj_no = NumberingService.next(ADJUSTMENT)`, book_qty(장부) 기록, 승인 필요면 REQUESTED로 저장 후 종료. 반영(즉시 또는 승인 시): 1. 조정 행 잠금 2. 새 LOT이면 `LotService.create(origin = ADJUST, status = AVAILABLE)` 3. ADJ 트랜잭션 `post` (ref_doc_type = ADJUSTMENT) 4. status = POSTED, posted_at, txn_group_id 5. 감사로그(`AuditService.record`, 조정은 기준 문서 §4.14 대상) 6. `InventoryAdjusted` 기록 |
| 출력 | adjustment(id, adj_no, status, qty_delta, lot_no) |
| 이벤트 | `InventoryAdjusted` (POSTED 시) |

- 실물 수량으로 입력하면 변동 = 실물 − 장부(승인 시점 장부로 다시 계산하지 않고, 승인 시점 장부가 요청 시점과 다르면 INV-E002 + "다시 요청" 안내).
- (−)조정으로 잔량 0이 되면 LOT은 CONSUMED로 종료된다(`post` 9단계).

### INV-F05 폐기

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-INV-02 · `POST /api/v1/inv/adjustments` (adj_type = SCRAP) · 내부 `InventoryService.scrap(cmd)` (QC-F04 불합격 처리 SCRAP) |
| 권한 | 요청 `INV_SCRAP`, 승인 `INV_ADJUST_APPROVE`. QC 호출은 QC 권한 |
| 입력 | lot_id, location_id(생략 시 LOT의 모든 로케이션), quantity(생략 시 전량), reason_code, memo / 내부: `{lotId, qty?, reasonCode, refDocType: QC_DISPOSITION, refDocId, clientRequestId}` |
| 검증 | ① 사유 필수 (INV-E011) ② LOT STOCK 단계 (INV-E017), 상태 AVAILABLE·ON_HOLD (PENDING_QC면 INV-E005) ③ 수량 ≤ 잔량 − 예약 (INV-E006) |
| 처리 | 잔량 행마다 조정 문서(SCRAP) 1건 → 승인 규칙(F04와 같음, QC 호출은 즉시) → SCR(−) `post` → 잔량 0이면 LOT SCRAPPED → POSTED → 감사로그 → `InventoryAdjusted` |
| 출력 | 조정 문서 목록, LOT 종료 여부 |
| 이벤트 | `InventoryAdjusted` (adjType = SCRAP) |

### INV-F06 반품

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-INV-02 · `POST /api/v1/inv/adjustments` (adj_type = RETURN) · 내부 `InventoryService.returnToSupplier(cmd)` (QC-F04 불합격 처리 RETURN) |
| 권한 | 요청 `INV_RETURN`, 승인 `INV_ADJUST_APPROVE`. QC 호출은 QC 권한 |
| 입력 | lot_id, quantity(생략 시 전량), partner_id(생략 시 `lot.supplier_id`), reason_code, memo / 내부: `{lotId, qty?, reasonCode, refDocType: QC_DISPOSITION, refDocId, clientRequestId}` |
| 검증 | ① 사유 필수 (INV-E011) ② LOT STOCK 단계, 상태 ON_HOLD (아니면 INV-E005. 가용 재고 반품은 먼저 보류 LOT-F04) ③ 공급사 존재·공급사 유형 (INV-E019) ④ 수량 ≤ 잔량 (INV-E006) |
| 처리 | 잔량 행마다 조정 문서(RETURN) → 승인 규칙 → RTN(−) `post` → 잔량 0이면 LOT RETURNED → POSTED → 감사로그 → `InventoryAdjusted` |
| 출력 | 조정 문서 목록 |
| 이벤트 | `InventoryAdjusted` (adjType = RETURN, partnerId) → IF가 ERP 반품 송신 |

### INV-F07 출하 지시

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-INV-03 · `POST /api/v1/inv/ship-orders`, `PATCH /api/v1/inv/ship-orders/{id}`, `POST /api/v1/inv/ship-orders/{id}/cancel`, `POST /api/v1/inv/ship-orders/{id}/close` · IF 엑셀 업로드(IF-F01) |
| 권한 | `INV_SHIP_ORDER` |
| 입력 | customer_id, order_date, due_date, customer_po_no, erp_ref, ship_to_address, lines[{item_id, quantity{value, unit}, due_date, erp_line_ref, customer_item_code}], client_request_id |
| 검증 | ① 고객 활성·고객 유형 (INV-E019) ② 품목 활성 (PLT-E012) ③ 단위 `validateUse(SALES)` (UNIT-E008), 수량 > 0 (INV-E008) ④ 수정·취소: 상태 OPEN이고 피킹 없음 (INV-E002) ⑤ 잔량 마감(close): 상태 PICKING, 피킹 중 출하 없음 (INV-E002) |
| 처리 | 등록: `ship_order_no = NumberingService.next(SHIP_ORDER)`, 행 qty = `toBase`, status OPEN. 취소: CANCELLED(사유). 잔량 마감: `closed_short = true`, SHIPPED, 감사로그 |
| 출력 | ship_order(id, ship_order_no, status), 행(qty, shipped_qty, 남은 수량) |
| 이벤트 | 없음 |

### INV-F08 피킹

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-INV-04(피킹 스캔) · `POST /api/v1/inv/shipments` (피킹 시작), `POST /api/v1/inv/shipments/{id}/picks`, `POST /api/v1/inv/shipments/{id}/unpick`, `POST /api/v1/inv/shipments/{id}/cancel` |
| 권한 | `INV_PICK` |
| 입력 | 시작: ship_order_id. 스캔: lot(lot_no), location_id(생략 시 LOT 잔량이 한 로케이션뿐이면 자동), quantity(생략 시 min(가용, 행 남은 수량)), ship_order_line_id(생략 시 품목으로 첫 미완료 행), client_request_id |
| 검증 | ① 지시 상태 OPEN·PICKING (INV-E002), 출하 PICKING (INV-E002) ② LOT 존재·STOCK (LOT-E001, INV-E017) ③ LOT 품목이 지시 행 품목 (INV-E004) ④ LOT·잔량 상태 AVAILABLE (LOT-E002, 보류 LOT-E009) — 출하검사 대기(PENDING_QC) 제품은 피킹 불가 ⑤ 유효기간 (`inv.expired_lot_policy`: LOT-E005 또는 경고) ⑥ 선입선출·FEFO (`issue_rule_enforce`: INV-E009 또는 경고) ⑦ 행 피킹 합계 ≤ (행 qty − shipped_qty) × (1 + `inv.over_ship_rate`) (INV-E006) ⑧ 로케이션 가용 수량(잔량 − 다른 피킹 예약) ≥ 수량 (INV-E006) |
| 처리 | 시작: 지시 행 잠금, 지시당 PICKING 출하가 없으면 `shipment` INSERT(PICKING). 스캔: 출하 잠금 → `shipment_line` UPSERT(같은 행·LOT·로케이션이면 수량 합산) → 지시 OPEN이면 PICKING. 재고 트랜잭션 없음. 피킹 취소(unpick): 행 삭제. 출하 취소(cancel): CANCELLED, 행 삭제, 확정 이력 없으면 지시 OPEN |
| 출력 | 출하 행 목록, 지시 행별 피킹 합계·남은 수량 |
| 이벤트 | 없음 |

### INV-F09 출하 확정

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | T-INV-04(확정 버튼), W-INV-04 · `POST /api/v1/inv/shipments/{id}/confirm` |
| 권한 | `INV_SHIP_CONFIRM` |
| 입력 | shipment_id, ship_date(기본 사이트 오늘), vehicle_no, 행별 qty2(이중 단위 품목), client_request_id |
| 검증 | ① 출하 PICKING, 지시 PICKING (INV-E002) ② 행 1개 이상 (INV-E022) ③ 행마다 재검증: LOT 상태 AVAILABLE (LOT-E002·E009), 유효기간 (LOT-E005), 잔량 ≥ 수량 (INV-E006) ④ 이중 단위: 보조 수량·편차 (UNIT-E015, UNIT-E006) ⑤ 지시 행 출하 누계 ≤ qty × (1 + `inv.over_ship_rate`) (INV-E006) |
| 처리 | 아래 순서 |
| 출력 | shipment(id, shipment_no, status), 지시 상태, 종료된 LOT 목록 |
| 이벤트 | `ShipmentConfirmed` |

```
1. ship_order 잠금 → shipment 잠금 (version 확인)
2. 행 재검증 (피킹 뒤 보류·검사 판정이 바뀌었을 수 있음)
3. SHP TxnLine: 행마다 −qty, −qty2, stock_status AVAILABLE, ref SHIPMENT / shipment_line
4. InventoryService.post  → 잔량 0 LOT 은 post 안에서 LotService.closeIfEmpty(lot, SHIPPED)
5. shipment_line.inventory_txn_id 기록
6. shipment_no = NumberingService.next(SHIPMENT)  (잠금 순서상 마지막)
7. shipment.status = CONFIRMED, ship_date, confirmed_at/by, txn_group_id
8. ship_order_line.shipped_qty += 행 합계
   모든 행 shipped_qty ≥ qty → ship_order.status = SHIPPED, 아니면 PICKING 유지 (inv.allow_partial_shipment = false 면 미달 시 INV-E023)
9. OutboxService.append(ShipmentConfirmed)
```

- 출하 LOT과 고객은 `shipment_line`(lot_id) ↔ `shipment`(customer_id)로 연결된다. LOT 정방향 추적(LOT-F07)이 이 연결을 조회한다.

### INV-F10 재고·재공 조회

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-INV-05 재고 조회, W-INV-06 재공 조회, W-INV-07 트랜잭션 이력 · `GET /api/v1/inv/balances`, `GET /api/v1/inv/available-lots`, `GET /api/v1/inv/wip-lots`, `GET /api/v1/inv/transactions` |
| 권한 | `INV_VIEW` |
| 입력 | 필터: item, lot_no, warehouse, location, stock_status, 유효기간 임박 일수, 표시 단위 / 재공: work_order, 공정, op_state / 이력: 기간, txn_type, ref_doc |
| 검증 | 사용자 허용 사이트 (PLT-E003) |
| 처리 | 조회만. 잔량은 `qty > 0` 행. 표시 단위가 있으면 `UnitService.fromBase`, 포장 혼합 표시는 `formatMixedPack`. 재공은 `lot.stage = PROCESS` LOT과 현재 공정(WO·PRD 테이블 조회) |
| 출력 | 목록 `{ items, page, size, total }`. 잔량: 품목, LOT, 로케이션, 상태, qty, qty2, 예약, 가용, 유효기간. 재공: LOT, 작업지시, 현재 공정, op_state, qty |
| 이벤트 | 없음 |

### INV-F11 정합성 검증 배치

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 매일 배치(`inv.check_batch_time`, 사이트 현지 시각) · W-INV-08 수동 실행 `POST /api/v1/inv/consistency-checks` |
| 권한 | 수동 실행 `INV_CHECK_RUN`, 결과 조회 `INV_VIEW` |
| 입력 | site(생략 시 테넌트 전체), 검사 항목(기본 전체) |
| 검증 | – |
| 처리 | 테넌트마다 요청 컨텍스트를 설정하고 §6.13의 검사 C1~C8 실행(읽기 전용, `REPEATABLE READ` 스냅샷: `START TRANSACTION WITH CONSISTENT SNAPSHOT`). 자동 수정하지 않는다. 불일치는 조정(INV-F04, 사유 SYSTEM_FIX) 또는 개발 조사로 처리 |
| 출력 | 검사별 불일치 건수와 행 목록(JSON). 수동 실행은 API 응답, 배치는 실행 로그 |
| 이벤트 | 없음 (결과 보관·알림은 OI-INV-05) |

### 6.12 가용 LOT 조회 (`InventoryQuery.available`)

```
available(itemId, siteId, locationId?, rule = item_site.issue_rule, includeExpired = false)
  대상: inventory_balance (stock_status = AVAILABLE, qty > 0) JOIN lot (status = AVAILABLE, stage = STOCK)
  가용 = balance.qty − Σ shipment_line.qty (shipment.status = PICKING, 같은 LOT·로케이션)
  제외: 가용 ≤ 0, (includeExpired = false 이면) expiry_date < 사이트 오늘
  정렬:
    FIFO : 입고일(lot.received_at 의 사이트 현지 날짜, 없으면 lot.created_at) → lot_no
    FEFO : expiry_date (NULL 은 마지막) → FIFO 순
    NONE : lot_no
  반환: [{lotId, lotNo, locationId, qty, reservedQty, availableQty, expiryDate, receivedDate, rank}]
```

- **선입선출 위반 판단**: 스캔한 LOT보다 정렬 키(FIFO는 입고 **날짜**, FEFO는 유효기간 날짜)가 **엄격히 앞선** 가용 LOT이 같은 사이트에 있으면 위반이다. 같은 날짜는 위반이 아니다.
- 위반 시 경고(WARN)는 기준 문서 §4.13대로 `409 + warnings[{code: INV-E009, details: {firstLotNo}}]`를 돌려주고, `confirmWarnings: true` 재요청 시 처리한다.

### 6.13 정합성 검사 항목

| 검사 | 내용 | 규칙 |
|---|---|---|
| C1 | STOCK 단계 LOT의 `lot.qty` ≠ 잔량 합계 | BR-INV-03 |
| C2 | 잔량 ≠ 트랜잭션 누적 (잔량만 있거나 트랜잭션만 있는 키 포함) | BR-INV-03 |
| C3 | 이중 단위 잔량 qty2 ≠ qty2_delta 누적 | BR-UNIT-09 |
| C4 | 잔량 > 0 인 행의 재고 상태 ≠ LOT 상태 | BR-INV-06 |
| C5 | 종료 상태 LOT에 잔량이 남음 / 기본 LOT이 아닌 STOCK LOT이 잔량 0인데 종료 안 됨 | BR-INV-14 |
| C6 | MOV·STS 묶음 합계 ≠ 0 | §4.3 |
| C7 | PROCESS 단계 LOT에 잔량이 있음 | BR-INV-05 |
| C8 | 확정 출하 행에 SHP 트랜잭션 연결 없음 | BR-INV-13 |

```sql
-- C1: lot.qty 와 잔량 합계 불일치 (STOCK 단계)
SELECT l.id, l.lot_no, l.qty, COALESCE(SUM(b.qty), 0) AS balance_qty
FROM lot l
LEFT JOIN inventory_balance b ON b.lot_id = l.id
WHERE l.stage = 'STOCK'
GROUP BY l.id, l.lot_no, l.qty
HAVING l.qty <> COALESCE(SUM(b.qty), 0);

-- C2: 잔량과 트랜잭션 누적 불일치
SELECT COALESCE(b.lot_id, t.lot_id) AS lot_id,
       COALESCE(b.location_id, t.location_id) AS location_id,
       COALESCE(b.stock_status, t.stock_status) AS stock_status,
       b.qty AS balance_qty, t.sum_qty
FROM inventory_balance b
FULL OUTER JOIN (
    SELECT tenant_id, site_id, lot_id, location_id, stock_status, SUM(qty_delta) AS sum_qty
    FROM inventory_txn
    GROUP BY tenant_id, site_id, lot_id, location_id, stock_status
) t ON  t.tenant_id = b.tenant_id AND t.site_id = b.site_id AND t.lot_id = b.lot_id
    AND t.location_id = b.location_id AND t.stock_status = b.stock_status
WHERE COALESCE(b.qty, 0) <> COALESCE(t.sum_qty, 0);

-- C3: 보조 수량 불일치
SELECT b.lot_id, b.location_id, b.stock_status, b.qty2, t.sum_qty2
FROM inventory_balance b
JOIN (
    SELECT lot_id, location_id, stock_status, SUM(qty2_delta) AS sum_qty2
    FROM inventory_txn
    WHERE qty2_delta IS NOT NULL
    GROUP BY lot_id, location_id, stock_status
) t USING (lot_id, location_id, stock_status)
WHERE COALESCE(b.qty2, 0) <> t.sum_qty2;

-- C4: 재고 상태와 LOT 상태 불일치
SELECT b.id, l.lot_no, b.stock_status, l.status
FROM inventory_balance b
JOIN lot l ON l.id = b.lot_id
WHERE b.qty > 0 AND b.stock_status <> l.status;

-- C5: 종료 LOT 잔량 / 미종료 빈 LOT
SELECT l.id, l.lot_no, l.status, l.qty
FROM lot l
WHERE l.stage = 'STOCK'
  AND (   (l.status IN ('CONSUMED','SHIPPED','SCRAPPED','RETURNED') AND l.qty <> 0)
       OR (l.status IN ('PENDING_QC','AVAILABLE','ON_HOLD') AND l.qty = 0 AND NOT l.is_default));

-- C6: MOV·STS 묶음 합계 불일치
SELECT txn_group_id, txn_type, SUM(qty_delta) AS net
FROM inventory_txn
WHERE txn_type IN ('MOV','STS')
GROUP BY txn_group_id, txn_type
HAVING SUM(qty_delta) <> 0;

-- C7: 공정 단계 LOT 의 잔량
SELECT b.id, l.lot_no, b.qty
FROM inventory_balance b
JOIN lot l ON l.id = b.lot_id
WHERE l.stage = 'PROCESS' AND b.qty <> 0;

-- C8: 확정 출하 행의 SHP 누락
SELECT sl.id, s.shipment_no
FROM shipment_line sl
JOIN shipment s ON s.id = sl.shipment_id
WHERE s.status = 'CONFIRMED' AND sl.inventory_txn_id IS NULL;
```

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-INV-01 | 재고 변경은 `InventoryService.post`에서만 한다 | 코어 강제 (아키텍처 테스트) |
| BR-INV-02 | 재고 트랜잭션은 수정·삭제하지 않는다. 정정은 역분개(원 트랜잭션당 1회) | DB 트리거 + 유니크 |
| BR-INV-03 | 잔량 = 트랜잭션 누적, STOCK 단계 `lot.qty` = 잔량 합계 | 코어 강제 + 검증 배치 |
| BR-INV-04 | 음수 재고를 허용하지 않는다 | DB CHECK (`inv.allow_negative_stock` true는 2차) |
| BR-INV-05 | PROCESS 단계 LOT은 재고 트랜잭션을 만들 수 없다 | 코어 강제 |
| BR-INV-06 | 잔량 행의 재고 상태는 LOT 상태와 같다. 상태 이동은 STS 짝으로만 한다 | 코어 강제 + 검증 배치 |
| BR-INV-07 | LOT 미관리 품목은 기본 LOT으로 입고한다. 기본 LOT 품목은 수입검사 대상이 될 수 없다 | 코어 강제 |
| BR-INV-08 | 불출·피킹·출하는 AVAILABLE이고 유효기간이 지나지 않은 LOT만 허용한다 | 상태 강제, 유효기간은 설정(기본 차단) |
| BR-INV-09 | 선입선출·FEFO 위반은 `issue_rule_enforce`에 따라 무시·경고·차단한다 | 설정 |
| BR-INV-10 | 피킹 수량은 다른 출하의 예약을 뺀 가용 수량 안에서만 허용한다. 예약 재고는 이동·조정·폐기할 수 없다 | 코어 강제 |
| BR-INV-11 | 불출 누계는 요청 수량 × (1 + 허용률)을 넘을 수 없다 | 설정(기본 0%) |
| BR-INV-12 | 조정·폐기·반품은 사유가 필수이고, 승인이 필요하면 요청자와 승인자가 달라야 한다 | 코어 강제 + 설정 |
| BR-INV-13 | 출하 확정 시 상태·잔량을 다시 검증하고, 잔량 0 LOT은 SHIPPED로 종료한다 | 코어 강제 |
| BR-INV-14 | 잔량이 0이 된 LOT은 트랜잭션 유형에 맞는 종료 상태로 바뀐다(기본 LOT 제외) | 코어 강제 |
| BR-INV-15 | 확정된 입고는 취소하지 않는다. 반품·조정으로 정정한다 | 코어 강제 (1차) |
| BR-INV-16 | 이동은 같은 사이트 안에서만 한다 | 코어 강제 (사이트 간 이동 2차) |
| BR-INV-17 | 반품은 보류(ON_HOLD) LOT만, 폐기는 AVAILABLE·ON_HOLD LOT만 허용한다 | 코어 강제 |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `inv.allow_negative_stock` | SITE | false | 음수 재고 허용. 1차는 false만 지원(DB CHECK) |
| `inv.expired_lot_policy` | SITE | BLOCK | 유효기간 경과 LOT 불출·피킹·출하: WARN / BLOCK (D-INV-03) |
| `inv.over_issue_rate` | ITEM_SITE | 0.0000 | 불출 초과 허용률 (0.0500 = 5%) |
| `inv.over_ship_rate` | ITEM_SITE | 0.0000 | 출하 초과 허용률 |
| `inv.allow_partial_shipment` | SITE | true | 지시 일부만 출하 확정 허용 |
| `inv.adjust_approval_required` | SITE | true | 조정·폐기·반품 승인 필요 (QC 호출은 제외) |
| `inv.default_receipt_location_id` | SITE | 없음 | 입고 행 기본 로케이션 |
| `inv.check_batch_time` | SITE | "03:00" | 정합성 검증 배치 실행 시각(사이트 현지) |

- 선입선출 규칙·강제 수준은 MD `item_site.issue_rule`·`issue_rule_enforce`를 따른다(품목·사이트 설정).

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `INV_VIEW` | 재고·재공·트랜잭션·문서 조회 | 전체 역할 |
| `INV_RECEIPT` | 입고 작성·확정·취소 | WAREHOUSE |
| `INV_MOVE` | 이동 | WAREHOUSE, LEADER |
| `INV_ISSUE` | 불출 | WAREHOUSE |
| `INV_ADJUST_REQUEST` | 재고 조정 요청 | WAREHOUSE |
| `INV_ADJUST_APPROVE` | 조정·폐기·반품 승인·반려 | TENANT_ADMIN |
| `INV_SCRAP` | 폐기 요청 | WAREHOUSE, QC_MGR |
| `INV_RETURN` | 반품 요청 | WAREHOUSE, QC_MGR |
| `INV_SHIP_ORDER` | 출하 지시 등록·수정·취소·마감 | WAREHOUSE, PLANNER |
| `INV_PICK` | 피킹 | WAREHOUSE |
| `INV_SHIP_CONFIRM` | 출하 확정 | WAREHOUSE |
| `INV_CHECK_RUN` | 정합성 검증 수동 실행 | TENANT_ADMIN |

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-INV-01 | 입고 등록·조회 | 자재·창고 | 공급사, 입고일, 예정 번호, 행(품목, 수량·단위, 공급사 LOT, 제조일, 유효기간, 포장 수·실측), 확정, 생성 LOT·라벨 출력 |
| T-INV-01 | 입고 스캔 | 자재·창고(핸디) | 공급사 라벨·품목 스캔 → 수량·실측 입력 → 확정 → 라벨 출력, 색·소리 피드백 |
| T-INV-02 | 이동 스캔 | 자재·창고 | LOT 스캔 → 출발(자동) → 도착 로케이션 스캔 → 수량 |
| T-INV-03 | 불출 스캔 | 자재·창고 | 불출 대기 요청 목록(작업지시, 라인, 요청 시각) → 행 선택 → 추천 LOT(FIFO/FEFO) → LOT 스캔 → 수량 |
| W-INV-02 | 조정·폐기·반품 | 자재·창고, 관리자 | 유형 선택, LOT·로케이션, 실물 수량 또는 변동, 사유, 승인 대기 목록·승인·반려 |
| W-INV-03 | 출하 지시 관리 | 자재·창고, 생산관리 | 고객, 납기, 행(품목·수량·단위), 상태, 엑셀 업로드, 취소·잔량 마감 |
| T-INV-04 | 피킹·출하 확정 | 자재·창고 | 지시 선택 → LOT 스캔 → 행별 진행률(피킹/지시) → 확정, 잘못된 LOT 차단 표시 |
| W-INV-04 | 출하 조회 | 자재·창고, 품질 | 출하번호, 고객, 출하일, LOT 목록, 출하 명세 출력 |
| W-INV-05 | 재고 조회 | 전체 | 품목·LOT·로케이션·상태별 잔량, 예약·가용, 유효기간 임박, 혼합 포장 표시, 이동 바로가기 |
| W-INV-06 | 재공 조회 | 생산관리, 품질 | 공정 중 LOT, 작업지시, 현재 공정, 작업 상태, 수량 |
| W-INV-07 | 재고 트랜잭션 이력 | 관리자, 품질 | 기간·유형·LOT·문서별 트랜잭션, 묶음·역분개 연결 표시 |
| W-INV-08 | 정합성 검증 | 관리자 | 검사 실행, 항목별 불일치 목록, 조정 요청 바로가기 |

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| POST | `/api/v1/inv/receipts` | F01 | clientRequestId, supplierId, receiptDate, expectedRef, erpRef, lines[{itemId, locationId, quantity{value,unit}, quantity2, supplierLotNo, mfgDate, expiryDate, packageCount, packageMeasures[]}], confirm(bool) | id, receiptNo, status, lines[{id, lots[{lotId, lotNo, qty, status}]}] |
| PATCH | `/api/v1/inv/receipts/{id}` | F01 | version, 헤더·행 변경 | id, version |
| POST | `/api/v1/inv/receipts/{id}/confirm` | F01 | clientRequestId, version | status, lines[{lots[]}] |
| POST | `/api/v1/inv/receipts/{id}/cancel` | F01 | clientRequestId, reason | status |
| GET | `/api/v1/inv/receipts` | F01 | ?status=&supplierId=&from=&to= | items[receiptNo, supplier, status, receiptDate] |
| POST | `/api/v1/inv/moves` | F02 | clientRequestId, lines[{lotNo \| lotId, fromLocationId, toLocationId, quantity?, stockStatus?}], reasonCode | txnGroupId, balances[] |
| GET | `/api/v1/inv/issue-requests` | F03 | ?status=REQUESTED,PARTIAL&toLocationId= | items[materialRequestId, mrNo, woNo, lines[{lineId, itemId, reqQty, issuedQty, remainQty, unit}]] |
| POST | `/api/v1/inv/issues` | F03 | clientRequestId, materialRequestId, lines[{materialRequestLineId, lotNo, fromLocationId, quantity}], confirmWarnings | txnGroupId, lines[{lineId, issuedQty, issuedTotal, remainQty}] |
| POST | `/api/v1/inv/adjustments` | F04·F05·F06 | clientRequestId, adjType, lotId \| newLot{}, locationId, stockStatus, countedQty \| quantityDelta, quantity2Delta, partnerId, reasonCode, memo | items[{id, adjNo, status}] |
| POST | `/api/v1/inv/adjustments/{id}/approve` | F04 | clientRequestId, version | status, txnGroupId |
| POST | `/api/v1/inv/adjustments/{id}/reject` | F04 | clientRequestId, version, reason | status |
| POST | `/api/v1/inv/adjustments/{id}/cancel` | F04 | clientRequestId, version | status |
| GET | `/api/v1/inv/adjustments` | F04 | ?status=&adjType= | items[adjNo, adjType, status, lotNo, qtyDelta, requestedBy] |
| POST | `/api/v1/inv/ship-orders` | F07 | clientRequestId, customerId, orderDate, dueDate, customerPoNo, erpRef, lines[{itemId, quantity{value,unit}, dueDate, erpLineRef}] | id, shipOrderNo, status |
| PATCH | `/api/v1/inv/ship-orders/{id}` | F07 | version, 변경 필드 | id, version |
| POST | `/api/v1/inv/ship-orders/{id}/cancel` | F07 | clientRequestId, reason | status |
| POST | `/api/v1/inv/ship-orders/{id}/close` | F07 | clientRequestId, reason | status, closedShort |
| POST | `/api/v1/inv/shipments` | F08 | clientRequestId, shipOrderId | id, status, lines[] |
| POST | `/api/v1/inv/shipments/{id}/picks` | F08 | clientRequestId, lotNo, locationId?, quantity?, shipOrderLineId?, confirmWarnings | line{id, lotNo, qty}, progress[{shipOrderLineId, pickedQty, remainQty}] |
| POST | `/api/v1/inv/shipments/{id}/unpick` | F08 | clientRequestId, shipmentLineId | progress[] |
| POST | `/api/v1/inv/shipments/{id}/cancel` | F08 | clientRequestId, reason | status |
| POST | `/api/v1/inv/shipments/{id}/confirm` | F09 | clientRequestId, version, shipDate, vehicleNo, lines[{shipmentLineId, quantity2}] | shipmentNo, status, shipOrderStatus, closedLots[] |
| GET | `/api/v1/inv/shipments` | F09 | ?customerId=&lotNo=&from=&to= | items[shipmentNo, customer, shipDate, lines[]] |
| GET | `/api/v1/inv/balances` | F10 | ?itemId=&lotNo=&locationId=&stockStatus=&expiringInDays=&displayUnit= | items[itemId, lotNo, locationId, stockStatus, qty, qty2, reservedQty, availableQty, expiryDate, display] |
| GET | `/api/v1/inv/available-lots` | F10 | ?itemId=&locationId=&rule= | items[lotNo, locationId, availableQty, expiryDate, rank] |
| GET | `/api/v1/inv/wip-lots` | F10 | ?woId=&opSeq=&opState= | items[lotNo, woNo, currentOp, opState, qty] |
| GET | `/api/v1/inv/transactions` | F10 | ?lotId=&txnType=&refDocType=&refDocId=&from=&to= | items[id, txnType, txnGroupId, qtyDelta, stockStatus, locationId, refDoc, reversalOfTxnId] |
| POST | `/api/v1/inv/consistency-checks` | F11 | siteId?, checks[] | results[{check, count, rows[]}] |

---

## 12. 이벤트

### 12.1 발행

| 이벤트 | 시점 | aggregate | data 필드 |
|---|---|---|---|
| `MaterialReceived` | 입고 확정 커밋 | RECEIPT(id, receipt_no) | receiptNo, supplierId, receiptDate, expectedRef, erpRef, lines[{receiptLineId, itemId, itemCode, qty, unit, inputQty, inputUnit, qcRequired, erpLineRef, lots[{lotId, lotNo, qty, qty2, status}]}] |
| `StockMoved` | 이동·불출 커밋 | MOVE 또는 MAT_REQUEST(id, no) | txnGroupId, refDocType, refDocId(materialRequestId), lines[{refLineId, itemId, lotId, lotNo, qty, qty2, unit, fromLocationId, toLocationId, issuedTotal}] |
| `InventoryAdjusted` | 조정·폐기·반품 POSTED | ADJUSTMENT(id, adj_no) | adjNo, adjType, reasonCode, itemId, lotId, lotNo, locationId, qtyDelta, qty2Delta, unit, partnerId, refDocType, refDocId, lotClosedStatus |
| `ShipmentConfirmed` | 출하 확정 커밋 | SHIPMENT(id, shipment_no) | shipmentNo, shipOrderNo, customerId, shipDate, erpRef, lines[{shipOrderLineId, erpLineRef, itemId, lotId, lotNo, qty, qty2, unit, inputQty, inputUnit}] |

- 수량은 문자열(`"48.000000"`), 단위는 기준 단위 코드. 공통 페이로드는 기준 문서 §4.12.
- `post`(CON·PRD·STS 포함)는 이벤트를 만들지 않는다. 투입·생산입고 이벤트는 PRD가 발행한다.

### 12.2 구독

| 이벤트 | 발행 | 처리 |
|---|---|---|
| `MaterialRequested` | WO | 불출 대기 목록 알림(현장 단말 배지 갱신). 데이터는 조회 시 WO 테이블에서 읽으므로 저장하지 않는다. `eventId`로 중복 무시 |

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| INV-E001 | `inv.error.not_found` | 문서·잔량 없음 |
| INV-E002 | `inv.error.invalid_status` | 문서 상태가 이 처리를 허용하지 않음(입고·출하 지시·출하·조정) |
| INV-E003 | `inv.error.location_invalid` | 로케이션이 사이트 소속이 아니거나 비활성 |
| INV-E004 | `inv.error.item_mismatch` | LOT 품목이 문서·요청 품목과 다름 |
| INV-E005 | `inv.error.stock_status_not_allowed` | 재고 상태가 이 업무에 허용되지 않음(폐기·반품) |
| INV-E006 | `inv.error.qty_exceeded` | 수량 초과(잔량·가용 부족, 지시 수량 초과) |
| INV-E007 | `inv.error.same_location` | 출발과 도착 로케이션이 같음 |
| INV-E008 | `inv.error.qty_invalid` | 수량이 0 이하 |
| INV-E009 | `inv.error.fifo_violation` | 선입선출·FEFO 위반(차단 설정) |
| INV-E010 | `inv.error.reversal_invalid` | 역분개 대상 오류(없음, 이미 역분개, 값 불일치) |
| INV-E011 | `inv.error.reason_required` | 사유 필수 |
| INV-E012 | `inv.error.self_approval` | 요청자는 승인할 수 없음 |
| INV-E013 | `inv.error.material_request_invalid` | 자재 요청이 없거나 불출 가능한 상태가 아님 |
| INV-E014 | `inv.error.over_issue` | 요청 수량 초과 불출 |
| INV-E015 | `inv.error.reserved_stock` | 피킹 예약된 재고라 처리 불가(이동·조정·불출이 예약 수량을 침범할 때) |
| INV-E016 | `inv.error.txn_invalid` | 트랜잭션 구성 오류(부호, 짝 불일치, 보조 수량) — 내부 오류 |
| INV-E017 | `inv.error.lot_in_process` | 공정 단계 LOT은 재고 처리 불가 |
| INV-E018 | `inv.error.stock_status_mismatch` | 트랜잭션 재고 상태가 LOT 상태와 다름 |
| INV-E019 | `inv.error.partner_invalid` | 거래처가 없거나 유형(공급사·고객)이 맞지 않음 |
| INV-E020 | `inv.error.lot_rule_input_missing` | LOT 생성 규칙에 필요한 입력 누락(공급사 LOT, 포장 수·실측) |
| INV-E021 | `inv.error.default_lot_qc_conflict` | LOT 미관리 품목은 수입검사 대상이 될 수 없음 |
| INV-E022 | `inv.error.shipment_empty` | 피킹 행이 없는 출하 확정 |
| INV-E023 | `inv.error.partial_shipment_not_allowed` | 분할 출하 불허 설정에서 지시 수량 미달 확정 |

- 재고 처리 중 LOT 상태 관련 오류는 LOT 코드(LOT-E001 없음, LOT-E002 가용 아님, LOT-E005 유효기간 경과, LOT-E009 보류, LOT-E020 유효기간 필수)를 그대로 쓴다.

---

## 14. DDL

```sql
-- =====================================================================
-- INV 재고·출하 (실행 순서: PLT → MD → UNIT → LOT → INV → WO → ...)
-- 사용: PLT 공통 규칙(§14.1) — DECIMAL(18,6), 코드 컬럼 정렬 규칙
-- 참조(FK): MD item, location, warehouse, partner / UNIT unit / LOT lot
-- 참조(FK 없음): WO material_request(_line), PRD wip_op_record, QC qc_disposition
-- =====================================================================

-- ===== 재고 트랜잭션 (불변) =====
CREATE TABLE inventory_txn (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    txn_type            varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,     -- RCV/ISS/CON/PRD/MOV/SHP/ADJ/SCR/RTN/STS
    txn_group_id        uuid NOT NULL,     -- 한 업무 처리의 트랜잭션 묶음
    txn_at              datetime(6) NOT NULL DEFAULT current_timestamp(6),
    biz_date            date        NOT NULL,     -- 사이트 현지 업무 일자
    item_id             uuid NOT NULL,
    lot_id              uuid NOT NULL,
    warehouse_id        uuid NOT NULL,
    location_id         uuid NOT NULL,
    stock_status        varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    qty_delta           decimal(18,6) NOT NULL,     -- 기준 단위, 부호 있음
    qty2_delta          decimal(18,6),                    -- 보조 단위 (이중 단위 품목)
    input_unit_id        uuid,
    input_qty           decimal(18,6),
    ref_doc_type        varchar(20) CHARACTER SET ascii COLLATE ascii_bin,              -- RECEIPT / MOVE / MAT_REQUEST / PROD_REPORT / SHIPMENT / ADJUSTMENT / LOT_STATUS / LOT_SPLIT / LOT_MERGE / MISC_ISSUE
    ref_doc_id          uuid,                     -- ref: 문서 id (material_request, wip_op_record 등 뒤 순서 파트는 FK 없음)
    ref_line_id         uuid,
    reason_code         varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    memo                text,
    reversal_of_txn_id  uuid,
    client_request_id   varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    created_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by          uuid NOT NULL,
    CONSTRAINT ck_inventory_txn_type CHECK (txn_type IN
        ('RCV','ISS','CON','PRD','MOV','SHP','ADJ','SCR','RTN','STS')),
    CONSTRAINT ck_inventory_txn_status CHECK (stock_status IN ('PENDING_QC','AVAILABLE','ON_HOLD')),
    CONSTRAINT ck_inventory_txn_nonzero CHECK (qty_delta <> 0),
    CONSTRAINT ck_inventory_txn_sign CHECK (
        CASE
            WHEN txn_type IN ('RCV','PRD')                   THEN (qty_delta > 0) = (reversal_of_txn_id IS NULL)
            WHEN txn_type IN ('ISS','CON','SHP','SCR','RTN') THEN (qty_delta < 0) = (reversal_of_txn_id IS NULL)
            ELSE true                                         -- MOV, STS, ADJ: ± (짝 검증은 서비스)
        END),
    CONSTRAINT ck_inventory_txn_input CHECK ((input_unit_id IS NULL) = (input_qty IS NULL)),
    CONSTRAINT ck_inventory_txn_reversal_self CHECK (reversal_of_txn_id IS NULL OR reversal_of_txn_id <> id),
    CONSTRAINT fk_inventory_txn_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_inventory_txn_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_inventory_txn_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_inventory_txn_location_id FOREIGN KEY (location_id) REFERENCES location(id),
    CONSTRAINT fk_inventory_txn_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_inventory_txn_reversal_of_txn_id FOREIGN KEY (reversal_of_txn_id) REFERENCES inventory_txn(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE inventory_txn
    ADD COLUMN uk_inventory_txn_reversal varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(reversal_of_txn_id IS NOT NULL, reversal_of_txn_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_inventory_txn_reversal (uk_inventory_txn_reversal);                                  -- 역분개는 한 번만
CREATE INDEX ix_inventory_txn_lot ON inventory_txn (lot_id, txn_at);
CREATE INDEX ix_inventory_txn_group ON inventory_txn (txn_group_id);
CREATE INDEX ix_inventory_txn_ref ON inventory_txn (tenant_id, ref_doc_type, ref_doc_id, ref_line_id);
CREATE INDEX ix_inventory_txn_item_at ON inventory_txn (tenant_id, site_id, item_id, txn_at);
CREATE INDEX ix_inventory_txn_key ON inventory_txn (lot_id, location_id, stock_status);

-- 불변 보장: UPDATE·DELETE 금지 (BR-INV-02)
DELIMITER //
CREATE TRIGGER trg_inventory_txn_no_update BEFORE UPDATE ON inventory_txn FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INV-E016 inventory_txn is immutable (use reversal)';
END//
CREATE TRIGGER trg_inventory_txn_no_delete BEFORE DELETE ON inventory_txn FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'INV-E016 inventory_txn is immutable (use reversal)';
END//
DELIMITER ;

-- ===== 재고 잔량 (조회용 집계, post 만 갱신) =====
CREATE TABLE inventory_balance (
    id            uuid        PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    site_id       uuid NOT NULL,
    warehouse_id  uuid NOT NULL,
    location_id   uuid NOT NULL,
    item_id       uuid NOT NULL,
    lot_id        uuid NOT NULL,
    stock_status  varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    qty           decimal(18,6) NOT NULL DEFAULT 0,
    qty2          decimal(18,6),
    last_txn_at   datetime(6),
    created_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by    uuid NOT NULL,
    updated_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by    uuid NOT NULL,
    version       int NOT NULL DEFAULT 0,
    CONSTRAINT uq_inventory_balance UNIQUE (tenant_id, site_id, location_id, lot_id, stock_status),
    CONSTRAINT ck_inventory_balance_status CHECK (stock_status IN ('PENDING_QC','AVAILABLE','ON_HOLD')),
    CONSTRAINT ck_inventory_balance_qty  CHECK (qty >= 0),                  -- 음수 재고 금지 (BR-INV-04)
    CONSTRAINT ck_inventory_balance_qty2 CHECK (qty2 IS NULL OR qty2 >= 0),
    CONSTRAINT fk_inventory_balance_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_inventory_balance_location_id FOREIGN KEY (location_id) REFERENCES location(id),
    CONSTRAINT fk_inventory_balance_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_inventory_balance_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_inventory_balance_item ON inventory_balance (tenant_id, site_id, item_id, stock_status);
CREATE INDEX ix_inventory_balance_lot ON inventory_balance (lot_id);
CREATE INDEX ix_inventory_balance_location ON inventory_balance (tenant_id, location_id);

-- ===== 입고 =====
CREATE TABLE receipt (
    id             uuid        PRIMARY KEY,
    tenant_id      uuid NOT NULL,
    site_id        uuid NOT NULL,
    receipt_no     varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    status         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DRAFT',
    receipt_date   date        NOT NULL,
    supplier_id    uuid NOT NULL,
    warehouse_id   uuid,       -- 기본 입고 창고
    expected_ref   varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                                -- 입고 예정 번호 (선택)
    erp_ref        varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                                -- ERP 발주·입고 번호 (선택)
    remark         text,
    confirmed_at   datetime(6),
    confirmed_by   uuid,
    cancelled_at   datetime(6),
    cancelled_by   uuid,
    cancel_reason  text,
    txn_group_id   uuid,
    ext            json NOT NULL DEFAULT '{}',
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    updated_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by     uuid NOT NULL,
    version        int NOT NULL DEFAULT 0,
    CONSTRAINT uq_receipt_no UNIQUE (tenant_id, receipt_no),
    CONSTRAINT ck_receipt_status CHECK (status IN ('DRAFT','CONFIRMED','CANCELLED')),
    CONSTRAINT ck_receipt_confirmed CHECK (status <> 'CONFIRMED' OR (confirmed_at IS NOT NULL AND txn_group_id IS NOT NULL)),
    CONSTRAINT fk_receipt_supplier_id FOREIGN KEY (supplier_id) REFERENCES partner(id),
    CONSTRAINT fk_receipt_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES warehouse(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_receipt_site_status ON receipt (tenant_id, site_id, status, receipt_date);
CREATE INDEX ix_receipt_supplier ON receipt (tenant_id, supplier_id, receipt_date);

CREATE TABLE receipt_line (
    id                uuid        PRIMARY KEY,
    tenant_id         uuid NOT NULL,
    site_id           uuid NOT NULL,
    receipt_id        uuid NOT NULL,
    line_no           int NOT NULL,
    item_id           uuid NOT NULL,
    location_id       uuid NOT NULL,
    input_unit_id      uuid NOT NULL,
    input_qty         decimal(18,6) NOT NULL,
    qty               decimal(18,6) NOT NULL,                     -- 기준 단위
    qty2              decimal(18,6),                                    -- 보조 단위 실측
    supplier_lot_no   varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    mfg_date          date,
    expiry_date       date,
    package_count     int,
    package_measures  json NOT NULL DEFAULT '[]', -- 가변 포장 실측 [{"qty":"98.5","qty2":"30.1"}]
    expected_line_ref varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    erp_line_ref      varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    created_lot_ids   json NOT NULL DEFAULT '[]',        -- 확정 시 생성(또는 기본) LOT
    remark            text,
    ext               json NOT NULL DEFAULT '{}',
    created_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by        uuid NOT NULL,
    updated_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by        uuid NOT NULL,
    version           int NOT NULL DEFAULT 0,
    CONSTRAINT uq_receipt_line UNIQUE (receipt_id, line_no),
    CONSTRAINT ck_receipt_line_qty CHECK (input_qty > 0 AND qty > 0 AND (qty2 IS NULL OR qty2 >= 0)),
    CONSTRAINT ck_receipt_line_pkg CHECK (package_count IS NULL OR package_count > 0),
    CONSTRAINT ck_receipt_line_dates CHECK (expiry_date IS NULL OR mfg_date IS NULL OR expiry_date >= mfg_date),
    CONSTRAINT fk_receipt_line_receipt_id FOREIGN KEY (receipt_id) REFERENCES receipt(id),
    CONSTRAINT fk_receipt_line_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_receipt_line_location_id FOREIGN KEY (location_id) REFERENCES location(id),
    CONSTRAINT fk_receipt_line_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_receipt_line_item ON receipt_line (tenant_id, item_id);
-- (제외) ix_receipt_line_lots: MariaDB에는 JSON 배열용 GIN 인덱스가 없다. 배열 안의 값으로 찾는 조회는 JSON_CONTAINS (전체 검사)

-- ===== 조정·폐기·반품 =====
CREATE TABLE inventory_adjustment (
    id               uuid        PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid NOT NULL,
    adj_no           varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    adj_type         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                     -- ADJUST / SCRAP / RETURN
    status           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED', -- REQUESTED / POSTED / REJECTED / CANCELLED
    item_id          uuid NOT NULL,
    lot_id           uuid,           -- 새 LOT 조정은 반영 시 채움
    create_new_lot   boolean NOT NULL DEFAULT false,
    new_lot_attrs    json NOT NULL DEFAULT '{}', -- 공급사 LOT, 제조일, 유효기간 등
    warehouse_id     uuid NOT NULL,
    location_id      uuid NOT NULL,
    stock_status     varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    book_qty         decimal(18,6),                                    -- 요청 시점 장부 수량
    counted_qty      decimal(18,6),                                    -- 실물 수량 (실물 입력 시)
    qty_delta        decimal(18,6) NOT NULL,                     -- 기준 단위, 부호 있음
    qty2_delta       decimal(18,6),
    input_unit_id     uuid,
    input_qty        decimal(18,6),
    reason_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                     -- 공통코드 INV_ADJ_REASON
    memo             text,
    partner_id       uuid,       -- 반품 공급사
    ref_doc_type     varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                              -- QC_DISPOSITION 등
    ref_doc_id       uuid,                                     -- ref: qc_disposition(id) (QC 는 INV 뒤 순서, FK 없음)
    requested_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    requested_by     uuid NOT NULL,
    approved_at      datetime(6),
    approved_by      uuid,
    rejected_reason  text,
    posted_at        datetime(6),
    txn_group_id     uuid,
    ext              json NOT NULL DEFAULT '{}',
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by       uuid NOT NULL,
    updated_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by       uuid NOT NULL,
    version          int NOT NULL DEFAULT 0,
    CONSTRAINT uq_inventory_adjustment_no UNIQUE (tenant_id, adj_no),
    CONSTRAINT ck_inventory_adjustment_type CHECK (adj_type IN ('ADJUST','SCRAP','RETURN')),
    CONSTRAINT ck_inventory_adjustment_status CHECK (status IN ('REQUESTED','POSTED','REJECTED','CANCELLED')),
    CONSTRAINT ck_inventory_adjustment_stock_status CHECK (stock_status IN ('PENDING_QC','AVAILABLE','ON_HOLD')),
    CONSTRAINT ck_inventory_adjustment_sign CHECK (
        (adj_type IN ('SCRAP','RETURN') AND qty_delta < 0) OR (adj_type = 'ADJUST' AND qty_delta <> 0)),
    CONSTRAINT ck_inventory_adjustment_new_lot CHECK (
        NOT create_new_lot OR (adj_type = 'ADJUST' AND qty_delta > 0)),
    CONSTRAINT ck_inventory_adjustment_lot CHECK (lot_id IS NOT NULL OR create_new_lot),
    CONSTRAINT ck_inventory_adjustment_return CHECK (adj_type <> 'RETURN' OR partner_id IS NOT NULL),
    CONSTRAINT ck_inventory_adjustment_posted CHECK (
        status <> 'POSTED' OR (posted_at IS NOT NULL AND lot_id IS NOT NULL AND txn_group_id IS NOT NULL)),
    CONSTRAINT ck_inventory_adjustment_input CHECK ((input_unit_id IS NULL) = (input_qty IS NULL)),
    CONSTRAINT fk_inventory_adjustment_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_inventory_adjustment_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_inventory_adjustment_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_inventory_adjustment_location_id FOREIGN KEY (location_id) REFERENCES location(id),
    CONSTRAINT fk_inventory_adjustment_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_inventory_adjustment_partner_id FOREIGN KEY (partner_id) REFERENCES partner(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_inventory_adjustment_status ON inventory_adjustment (tenant_id, site_id, status, requested_at);
CREATE INDEX ix_inventory_adjustment_lot ON inventory_adjustment (lot_id);

-- ===== 출하 지시 =====
CREATE TABLE ship_order (
    id               uuid        PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid NOT NULL,
    ship_order_no    varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    status           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'OPEN',
    customer_id      uuid NOT NULL,
    order_date       date        NOT NULL,
    due_date         date        NOT NULL,
    customer_po_no   varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    erp_ref          varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    ship_to_address  text,
    remark           text,
    closed_short     boolean NOT NULL DEFAULT false,      -- 잔량 마감으로 SHIPPED
    closed_at        datetime(6),
    cancelled_at     datetime(6),
    cancel_reason    text,
    ext              json NOT NULL DEFAULT '{}',
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by       uuid NOT NULL,
    updated_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by       uuid NOT NULL,
    version          int NOT NULL DEFAULT 0,
    CONSTRAINT uq_ship_order_no UNIQUE (tenant_id, ship_order_no),
    CONSTRAINT ck_ship_order_status CHECK (status IN ('OPEN','PICKING','SHIPPED','CANCELLED')),
    CONSTRAINT fk_ship_order_customer_id FOREIGN KEY (customer_id) REFERENCES partner(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_ship_order_site_status ON ship_order (tenant_id, site_id, status, due_date);
CREATE INDEX ix_ship_order_customer ON ship_order (tenant_id, customer_id, due_date);

CREATE TABLE ship_order_line (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    ship_order_id       uuid NOT NULL,
    line_no             int NOT NULL,
    item_id             uuid NOT NULL,
    input_unit_id        uuid NOT NULL,   -- 판매 단위
    input_qty           decimal(18,6) NOT NULL,
    qty                 decimal(18,6) NOT NULL,                      -- 기준 단위 지시 수량
    shipped_qty         decimal(18,6) NOT NULL DEFAULT 0,            -- 확정 출하 누계 (기준 단위)
    due_date            date,
    erp_line_ref        varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    customer_item_code  varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    remark              text,
    created_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by          uuid NOT NULL,
    updated_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by          uuid NOT NULL,
    version             int NOT NULL DEFAULT 0,
    CONSTRAINT uq_ship_order_line UNIQUE (ship_order_id, line_no),
    CONSTRAINT ck_ship_order_line_qty CHECK (input_qty > 0 AND qty > 0 AND shipped_qty >= 0),
    CONSTRAINT fk_ship_order_line_ship_order_id FOREIGN KEY (ship_order_id) REFERENCES ship_order(id),
    CONSTRAINT fk_ship_order_line_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_ship_order_line_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_ship_order_line_item ON ship_order_line (tenant_id, item_id);

-- ===== 출하 (피킹 → 확정) =====
CREATE TABLE shipment (
    id             uuid        PRIMARY KEY,
    tenant_id      uuid NOT NULL,
    site_id        uuid NOT NULL,
    shipment_no    varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                                -- 확정 시 채번 (SHIPMENT)
    ship_order_id  uuid NOT NULL,
    customer_id    uuid NOT NULL,
    status         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PICKING',     -- PICKING / CONFIRMED / CANCELLED
    ship_date      date,
    vehicle_no     varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    remark         text,
    confirmed_at   datetime(6),
    confirmed_by   uuid,
    cancelled_at   datetime(6),
    cancel_reason  text,
    txn_group_id   uuid,
    ext            json NOT NULL DEFAULT '{}',
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    updated_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by     uuid NOT NULL,
    version        int NOT NULL DEFAULT 0,
    CONSTRAINT uq_shipment_no UNIQUE (tenant_id, shipment_no),
    CONSTRAINT ck_shipment_status CHECK (status IN ('PICKING','CONFIRMED','CANCELLED')),
    CONSTRAINT ck_shipment_confirmed CHECK (
        status <> 'CONFIRMED' OR (shipment_no IS NOT NULL AND ship_date IS NOT NULL
                                  AND confirmed_at IS NOT NULL AND txn_group_id IS NOT NULL)),
    CONSTRAINT fk_shipment_ship_order_id FOREIGN KEY (ship_order_id) REFERENCES ship_order(id),
    CONSTRAINT fk_shipment_customer_id FOREIGN KEY (customer_id) REFERENCES partner(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE shipment
    ADD COLUMN uk_shipment_picking varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(status = 'PICKING', ship_order_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_shipment_picking (uk_shipment_picking);  -- 지시당 피킹 중 출하 1건
CREATE INDEX ix_shipment_customer ON shipment (tenant_id, customer_id, ship_date);

CREATE TABLE shipment_line (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    shipment_id         uuid NOT NULL,
    ship_order_line_id  uuid NOT NULL,
    item_id             uuid NOT NULL,
    lot_id              uuid NOT NULL,
    location_id         uuid NOT NULL,
    qty                 decimal(18,6) NOT NULL,                      -- 기준 단위
    qty2                decimal(18,6),
    input_unit_id        uuid,
    input_qty           decimal(18,6),
    box_no              varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                               -- 박스·팔레트 번호 (2차, OI-LOT-10)
    picked_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    picked_by           uuid NOT NULL,
    inventory_txn_id    uuid,  -- 확정 시 SHP
    created_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by          uuid NOT NULL,
    updated_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by          uuid NOT NULL,
    version             int NOT NULL DEFAULT 0,
    CONSTRAINT uq_shipment_line_pick UNIQUE (shipment_id, ship_order_line_id, lot_id, location_id),
    CONSTRAINT ck_shipment_line_qty CHECK (qty > 0 AND (qty2 IS NULL OR qty2 >= 0)),
    CONSTRAINT ck_shipment_line_input CHECK ((input_unit_id IS NULL) = (input_qty IS NULL)),
    CONSTRAINT fk_shipment_line_shipment_id FOREIGN KEY (shipment_id) REFERENCES shipment(id),
    CONSTRAINT fk_shipment_line_ship_order_line_id FOREIGN KEY (ship_order_line_id) REFERENCES ship_order_line(id),
    CONSTRAINT fk_shipment_line_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_shipment_line_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_shipment_line_location_id FOREIGN KEY (location_id) REFERENCES location(id),
    CONSTRAINT fk_shipment_line_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_shipment_line_inventory_txn_id FOREIGN KEY (inventory_txn_id) REFERENCES inventory_txn(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_shipment_line_lot ON shipment_line (lot_id);                 -- 정방향 추적 (LOT → 고객)
CREATE INDEX ix_shipment_line_reserve ON shipment_line (lot_id, location_id);    -- 예약 수량 계산
CREATE INDEX ix_shipment_line_so_line ON shipment_line (ship_order_line_id);
```

- 공통 컬럼 예외: `inventory_txn`은 불변 이력이라 `updated_*`·`version`이 없다. 문서 헤더(`receipt`, `inventory_adjustment`, `ship_order`, `shipment`)와 `receipt_line`만 `ext`를 가진다.
- 시드 데이터 없음(채번 규칙·공통코드 INV_ADJ_REASON 기본값은 테넌트 생성 시 PLT가 넣는다).
- 트랜잭션 테이블이 커지면 `txn_at` 기준 월 파티션을 검토한다(OI-INV-06).

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-INV-01 | 볼트(기준 EA, 구매 1 BOX = 1,000 EA, PER_RECEIPT_LINE, 무검사) 5 BOX 입고 확정 | LOT 1건(R…-0001, AVAILABLE), RCV +5,000 EA, input = 5 BOX, 잔량 5,000, `MaterialReceived` 1건 |
| TS-INV-02 | 강판 코일(기준 KG, COIL 가변, PER_PACKAGE, 수입검사) 3 COIL, 실측 5,230 / 5,180 / 5,305 KG | LOT 3건(PENDING_QC), lot_unit_measure 3건(COIL = 각 실측), RCV 3건 합계 **15,715 KG**, 잔량 상태 PENDING_QC |
| TS-INV-03 | 코일 PER_PACKAGE인데 실측 2개만 입력 (package_count 3) | INV-E020, 전체 롤백(LOT 미생성) |
| TS-INV-04 | PER_SUPPLIER_LOT 품목, 공급사 LOT 2개를 2행으로 입고 | LOT 2건, RCV 2건, 각 LOT supplier_lot_no 보존 |
| TS-INV-05 | LOT 미관리 품목(와셔) 2회 입고 1,000 EA + 500 EA | 기본 LOT(`WASHER-DEFAULT`) 1개 재사용, 잔량 1,500 EA, LOT 생성 1회 |
| TS-INV-06 | LOT 미관리 품목을 수입검사 대상으로 설정 후 입고 | INV-E021 |
| TS-INV-07 | 같은 client_request_id로 입고 확정 2회 | 두 번째는 저장된 응답 반환, RCV 1건 |
| TS-INV-08 | 원단 ROLL-0012(98.5 M · 30.1 KG)에서 40 M 이동 | MOV −40/+40, qty2 −12.223350/+12.223350, 출발 잔량 58.5 M · 17.876650 KG |
| TS-INV-09 | 이어서 남은 58.5 M 전부 이동 | qty2 −17.876650 (잔량 전부, BR-UNIT-09), 출발 잔량 0·0, LOT 종료 안 됨(MOV) |
| TS-INV-10 | 출발 = 도착 로케이션 이동 | INV-E007 |
| TS-INV-11 | 다른 사이트 로케이션으로 이동 | INV-E003 |
| TS-INV-12 | 불출: 요청 875.5 KG(코일), 허용률 0%, LOT A 500 KG 불출 후 LOT B 400 KG 불출 시도 | 두 번째 INV-E014 (누계 900 > 875.5), 375.5 KG까지 가능 |
| TS-INV-13 | 같은 상황, `inv.over_issue_rate` = 0.0500 | 한도 875.5 × 1.05 = 919.275 KG → 400 KG 불출 성공, `StockMoved` issuedTotal 900 |
| TS-INV-14 | 불출: FIFO WARN, 더 이른 입고일 LOT이 있는데 늦은 LOT 스캔 | 409 warnings[INV-E009, firstLotNo] → confirmWarnings 재요청 시 성공 |
| TS-INV-15 | 불출: FEFO BLOCK, 유효기간 2027-01-31 LOT이 있는데 2027-03-31 LOT 스캔 | INV-E009 |
| TS-INV-16 | 같은 입고일 LOT 2개 중 lot_no가 큰 쪽 스캔(FIFO BLOCK) | 위반 아님(날짜 비교), 성공 |
| TS-INV-17 | 수입검사 대기(PENDING_QC) LOT 불출 | LOT-E002 |
| TS-INV-18 | 유효기간 지난 LOT 피킹, policy BLOCK / WARN | LOT-E005 / 경고 후 진행 |
| TS-INV-19 | 실사 조정: 장부 5,000 EA, 실물 4,980 EA, 사유 COUNT_DIFF, 승인 필요 | REQUESTED(변동 −20) → 다른 사용자 승인 → ADJ −20, 잔량 4,980, `InventoryAdjusted` |
| TS-INV-20 | 요청자가 자기 조정 승인 | INV-E012 |
| TS-INV-21 | 조정 사유 없이 요청 | INV-E011 |
| TS-INV-22 | 이력 없는 재고 발견 50 EA 조정(새 LOT) | LOT 생성(origin ADJUST, AVAILABLE), ADJ +50 |
| TS-INV-23 | (−)조정으로 잔량 0 | LOT CONSUMED (post 9단계) |
| TS-INV-24 | QC 불합격(ON_HOLD) LOT 전량 반품 (`returnToSupplier`) | 조정 RETURN POSTED(승인 생략), RTN, LOT RETURNED, balance 0 |
| TS-INV-25 | AVAILABLE LOT 반품 시도 | INV-E005 |
| TS-INV-26 | 보류 LOT 두 로케이션(30 + 20)에 나뉜 상태로 전량 폐기 | 조정 2건, SCR 2건(같은 묶음), LOT SCRAPPED |
| TS-INV-27 | 출하 지시: 브래킷 2 PLT 5 BOX (BOX 24, PLT 960) | 행 2개 또는 혼합 입력 → 기준 qty **2,040 EA**, input 보존 |
| TS-INV-28 | 피킹: 지시 2,040 EA, LOT P1 1,500 EA + P2 600 EA 스캔 (허용률 0) | P1 1,500 성공, P2는 남은 540까지만 → 600 요청 시 INV-E006, 540 피킹 성공 |
| TS-INV-29 | 두 단말이 같은 LOT(가용 1,000)을 각각 800 피킹 | 하나 성공, 다른 하나 INV-E006(예약 800 반영 가용 200) |
| TS-INV-30 | 피킹 후 LOT 보류, 출하 확정 | LOT-E009, 전체 롤백 |
| TS-INV-31 | 출하 확정(P1 1,500 전량, P2 540 / 잔량 600 중) | SHP 2건, P1 SHIPPED, P2 AVAILABLE 60 유지, 지시 SHIPPED, 출하번호 SH…-001, `ShipmentConfirmed` |
| TS-INV-32 | 분할 출하: 지시 2,040 중 1,000 확정 | 지시 PICKING 유지, shipped_qty 1,000, 이후 잔량 마감 → SHIPPED(closed_short) |
| TS-INV-33 | 확정 출하 정방향 추적 | shipment_line.lot_id → 고객 표시 |
| TS-INV-34 | 두 단말이 같은 자재 LOT 잔량 100을 동시에 100씩 이동 | 하나 성공, 다른 하나 INV-E006 또는 PLT-E014 |
| TS-INV-35 | 역분개: CON −10 역분개 (PRD-F06) | CON +10, reversal_of_txn_id, 잔량 복귀, CONSUMED였던 LOT 직전 상태 복귀(LOT) |
| TS-INV-36 | 같은 트랜잭션 두 번 역분개 | INV-E010 (유니크 인덱스) |
| TS-INV-37 | inventory_txn UPDATE 직접 실행 | 트리거 오류(INV-E016) |
| TS-INV-38 | PROCESS 단계 LOT으로 post | INV-E017 |
| TS-INV-39 | 검사 합격: LOT이 changeStockStatus(PENDING_QC → AVAILABLE), 잔량 2 로케이션 | STS 4건(로케이션별 −/+), 잔량 상태 이동, 합계 불변 |
| TS-INV-40 | 정합성 배치 실행 (정상 데이터) | C1~C8 불일치 0건 |
| TS-INV-41 | 다른 테넌트 재고 조회 | 저장소 기반 클래스가 `tenant_id` 조건을 붙여 0건 |

---

## 16. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-INV-01 | `inv.allow_negative_stock = true` 지원 방법(DB CHECK 해제, 백플러시만 허용 등) | balance 제약, PRD 백플러시 | 2차 |
| OI-INV-02 | 사이트 간 이동(운송 중 재고) 모델 | MOV, 운송 로케이션 | 2차 |
| OI-INV-03 | 확정 입고 취소(RCV 역분개 + LOT 종료 상태) 허용 여부와 LOT 종료 코드 | LOT 상태 목록 | 검토 |
| OI-INV-04 | 확정 출하 취소(SHP 역분개, LOT SHIPPED → AVAILABLE 복귀)와 ERP 취소 송신 | LOT, IF | 2차 |
| OI-INV-05 | 정합성 배치 결과 보관 테이블과 운영 알림 이벤트 | 테이블 소유 목록(§5), 이벤트 목록(§8) | 검토 |
| OI-INV-06 | `inventory_txn` 월 파티션 시점 | 대용량 고객 | 측정 후 |
| OI-INV-07 | 조정 승인 다단계(금액·수량 기준) | 승인 흐름 | 2차 |
| OI-INV-08 | 피킹 예약을 별도 테이블로 분리할지(현재: PICKING 출하 행 합계) | 성능 | 측정 후 |
| OI-INV-09 | 출하 시 고객 지정 라벨·박스 번호(box_no) 스캔 | 포장 추적 | 2차 (OI-LOT-10) |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. SPEC-LOT-001(v0.1)의 재고 부분(트랜잭션 유형, 잔량 키, 역분개, 정합성 쿼리, 잠금 순서)을 INV 파트로 이관, 입고·조정·출하 문서 테이블과 INV-F01~F11 기능, `InventoryService.post` 계약 정의 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
