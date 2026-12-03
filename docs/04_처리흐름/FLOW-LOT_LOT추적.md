# FLOW-LOT LOT·추적 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-LOT |
| 버전 | v1.0.1 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 명세 | [SPEC-LOT LOT·추적 운영명세서](../05_파트명세/SPEC-LOT_LOT추적.md) |

> 각 흐름은 한 DB 트랜잭션이다(조회 흐름 제외). 실패하면 전체 롤백한다.
> 잠금 순서: 작업지시 → 공정 LOT → 자재 LOT(id 오름차순) → 재고 잔량 → 채번 시퀀스.

---

## 1. 처리흐름 목록

| 흐름 ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-LOT-01 | LOT 생성 (채번·라벨) | LOT-F01, LOT-F02 | INV 입고 확정, PRD 공정 LOT 생성, 분할·병합 내부 |
| FLOW-LOT-02 | 검사 판정 반영과 보류·해제 | LOT-F03, LOT-F04 | QC 판정 확정·특채 승인, 사용자 보류·해제 |
| FLOW-LOT-03 | 분할·병합 | LOT-F05, LOT-F06 | 사용자 요청, PRD 불량 분리, QC 부분 처리 |
| FLOW-LOT-04 | 추적 조회와 일괄 보류 | LOT-F07, LOT-F04 | 품질 담당 조회 (클레임·불량 발생) |
| FLOW-LOT-05 | 기본 LOT 처리 | LOT-F01 | LOT 미관리 품목의 입고·투입·조정 |

---

## 2. FLOW-LOT-01 LOT 생성 (채번·라벨)

### 목적 / 트리거 / 참여자
- **목적**: 새 정체성이 생길 때 LOT 번호를 받고 LOT을 만들며, 그 자리에서 라벨 출력을 요청한다.
- **트리거**: INV-F01 입고 확정(자재 LOT), PRD-F01 작업 시작(공정 LOT), LOT-F05·F06(자식·병합 LOT), INV-F04 이력 없는 조정 입고.
- **참여자**: 화면 T-INV(입고), T-PRD(작업 시작) / 서비스 `LotService.create`, `NumberingService.next`, `OutboxService.append`, IF 라벨 출력(이벤트 구독) / 테이블 `lot`, `lot_status_history`, `lot_label_print`, `numbering_sequence`, `outbox_event`.

### 흐름도

```mermaid
flowchart TD
    A["생성 요청 - 호출 파트 트랜잭션 안"] --> B{"품목 LOT 관리 대상?"}
    B -->|아니오| E1["LOT-E024"]
    B -->|예| C{"유효기간 필수인데 값 없음?"}
    C -->|예| C2{"유통기한으로 계산 가능?"}
    C2 -->|아니오| E2["LOT-E020"]
    C2 -->|예| D["유효기간 계산"]
    C -->|아니오| D
    D --> F["초기 상태 결정 - 검사 대상이면 PENDING_QC"]
    F --> G["채번 - LOT_RM / LOT_SF / LOT_FG"]
    G --> G2{"채번 규칙 있음?"}
    G2 -->|아니오| E3["PLT-E020 전체 롤백"]
    G2 -->|예| H["lot INSERT"]
    H --> I["lot_status_history INSERT"]
    I --> J{"라벨 자동 출력?"}
    J -->|예| K["lot_label_print INSERT - REQUESTED"]
    K --> L["outbox LabelPrintRequested"]
    J -->|아니오| M["outbox LotCreated"]
    L --> M
    M --> N["호출 파트 계속 - INV 전기 또는 PRD 작업 시작"]
    N --> O["커밋 후 IF가 라벨 출력"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 품목·`item_site` 조회, LOT 관리 여부·구분(RM/SF/FG) 확인 | `LotService` / `item`, `item_site` (MD 조회) | LOT-E024 |
| 2 | PROCESS 단계면 작업지시·첫 공정 확인 | `LotService` | LOT-E023 |
| 3 | 유효기간 확인·계산 (PROCESS는 생략) | `LotService` | LOT-E020 |
| 4 | 공급사 LOT 필수 설정 확인 | `ConfigService` | LOT-E031 |
| 5 | 초기 상태 결정: PROCESS→AVAILABLE·QUEUED, 입고·조정 + `qc_on_receipt`→PENDING_QC, 그 밖 AVAILABLE | `LotStateMachine` | – |
| 6 | LOT 수만큼 번호 받기 (시퀀스 행 잠금, 같은 트랜잭션) | `NumberingService.next` / `numbering_sequence` | PLT-E020, PLT-E014 |
| 7 | `lot` INSERT. STOCK은 qty 0(INV 전기 후 증가), PROCESS는 qty = 계획 수량 | `lot` | 유일 제약 위반 시 PLT-E014 |
| 8 | 상태 이력 INSERT (NULL → 초기 상태) | `lot_status_history` | – |
| 9 | 라벨 요청 (설정 `lot.auto_label_on_create` 또는 요청 값) | `lot_label_print`, outbox | – |
| 10 | `LotCreated` 기록 | `OutboxService` | – |
| 11 | 호출 파트가 이어서 처리: INV는 `InventoryService.post(RCV)` → `LotService.adjustQty` | INV | INV 오류 시 전체 롤백(번호도 회수) |
| 12 | 커밋 후 발행기가 이벤트 전달, IF가 출력하고 `recordPrintResult` 호출 | IF | 출력 실패는 FLOW-LOT-06 |

### 트랜잭션·잠금
- 호출 파트(INV·PRD)의 트랜잭션에 참여한다. LOT은 별도로 커밋하지 않는다.
- 채번 시퀀스 행은 잠금 순서의 마지막이다. 시퀀스 잠금 대기는 5초를 넘기면 PLT-E014.
- 프린터 호출은 트랜잭션 밖(outbox)이다. 출력이 실패해도 LOT 생성은 유지된다.
- 출력 결과는 IF가 `recordPrintResult(printId, PRINTED|FAILED)`로 알려 준다. FAILED는 W-LOT-05에서 같은 요청을 재시도(attempts+1)한다. 훼손·분실 라벨 재발행은 같은 흐름에서 `is_reprint = true`, 사유 필수(LOT-E026)다.

### 생성·변경 데이터

- `lot`: INSERT (LOT 수만큼)
- `lot_status_history`: INSERT (LOT마다 1건)
- `lot_label_print`: INSERT (라벨 요청 시)
- `numbering_sequence` (PLT): last_value 증가
- `outbox_event` (PLT): `LotCreated`, `LabelPrintRequested`

### 이벤트
- `LotCreated` (LOT마다), `LabelPrintRequested` (라벨 요청마다) → IF 라벨 출력.

### 시퀀스 (자재 입고)

```mermaid
sequenceDiagram
    participant T as 단말 T-INV
    participant INV as InventoryService
    participant LOT as LotService
    participant NUM as NumberingService
    participant OB as Outbox
    participant IF as IF 라벨 출력
    T->>INV: 입고 확정 (client_request_id)
    INV->>LOT: create(RECEIPT, count, qtyEach)
    LOT->>NUM: next(LOT_RM, site, bizDate)
    NUM-->>LOT: R261201-0001
    LOT->>LOT: lot, 상태 이력, 라벨 요청 INSERT
    LOT->>OB: LotCreated, LabelPrintRequested
    LOT-->>INV: Lot 목록
    INV->>INV: post(RCV) 잔량 증가
    INV->>LOT: adjustQty(lotId, +qty)
    INV->>OB: MaterialReceived
    INV-->>T: 입고 완료, LOT 번호
    OB-->>IF: LabelPrintRequested (커밋 후)
    IF->>IF: 양식 선택, LabelRenderer, 프린터 출력
    IF->>LOT: recordPrintResult(PRINTED)
```

---

## 3. FLOW-LOT-02 검사 판정 반영과 보류·해제

### 목적 / 트리거 / 참여자
- **목적**: 검사 판정과 사용자 보류·해제를 LOT 상태에 반영하고, 재고 상태(INV)를 같은 트랜잭션에서 맞춘다.
- **트리거**: QC-F03 판정 확정, QC-F05 특채 승인(`applyQcResult`), W-LOT-03·T-LOT-01 보류·해제, W-LOT-02 일괄 보류.
- **참여자**: `LotService.applyQcResult`, `hold`, `release`, `LotStateMachine`, `LotInventoryPort`(INV 구현), `AuditService` / `lot`, `lot_status_history`, (INV) `inventory_txn`, `inventory_balance`.

### 흐름도

```mermaid
flowchart TD
    A["판정 반영 또는 보류 해제 요청"] --> B["대상 LOT id 오름차순 잠금"]
    B --> C{"종료 상태 LOT?"}
    C -->|예| E1["LOT-E022 - 일괄이면 SKIPPED"]
    C -->|아니오| D{"요청 종류"}
    D -->|판정 PASS| P1["PENDING_QC 또는 QC 보류면 AVAILABLE"]
    D -->|판정 FAIL 또는 CONDITIONAL| P2["ON_HOLD - 보류 출처 QC"]
    D -->|특채 CONCESSION| P3{"QC 보류이고 판정 FAIL 또는 CONDITIONAL?"}
    P3 -->|아니오| E2["LOT-E021"]
    P3 -->|예| P4["AVAILABLE + 감사로그"]
    D -->|수동 보류| H1["보류 전 상태 저장 후 ON_HOLD"]
    D -->|해제| R1{"보류 출처가 QC?"}
    R1 -->|예| E3["LOT-E032"]
    R1 -->|아니오| R2["보류 전 상태로 복귀 + 감사로그"]
    P1 --> S{"STOCK 단계이고 상태 변경?"}
    P2 --> S
    P4 --> S
    H1 --> S
    R2 --> S
    S -->|예| T["LotInventoryPort.changeStockStatus - INV STS 전기"]
    S -->|아니오| U["상태 이력 INSERT"]
    T --> U
    U --> V["outbox LotStatusChanged"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | LOT 잠금(`FOR UPDATE`, id 오름차순) | `lot` | PLT-E014 |
| 2 | 종료 상태 검사 | `LotStateMachine` | LOT-E022 |
| 3 | 전이 계산 (SPEC-LOT §6 LOT-F03 표, F04 규칙) | `LotStateMachine` | LOT-E021, LOT-E032 |
| 4 | `lot` UPDATE: status, qc_judgement, last_insp_request_id, 보류 컬럼, version+1 | `lot` | – |
| 5 | STOCK이면 재고 상태 이동 | `LotInventoryPort` → `InventoryService.post(STS)` | INV 오류 시 롤백 |
| 6 | 상태 이력 INSERT (ref: 검사 의뢰·처리 문서·HOLD·TRACE_HOLD) | `lot_status_history` | – |
| 7 | 해제·특채는 감사로그 | `AuditService.record` | – |
| 8 | `LotStatusChanged` | `OutboxService` | – |

### 트랜잭션·잠금
- QC 호출이면 QC 트랜잭션 안(검사 의뢰 잠금 → LOT 잠금 → 잔량 잠금 순).
- 일괄 보류는 최대 1,000건을 한 트랜잭션으로 처리하고, 개별 검증 실패는 SKIPPED로 돌려준다.

### 생성·변경 데이터

- `lot`: UPDATE (상태·보류 정보)
- `lot_status_history`: INSERT
- `inventory_txn`, `inventory_balance` (INV): STS 전기 (STOCK만)
- `audit_log` (PLT): 해제·특채

### 이벤트
- `LotStatusChanged` (상태가 바뀐 LOT마다).

---

## 4. FLOW-LOT-03 분할·병합

### 목적 / 트리거 / 참여자
- **목적**: 수량 일부를 새 LOT으로 떼어 내거나(분할), 여러 LOT을 하나로 합친다(병합). 계보를 남겨 추적이 끊기지 않게 한다.
- **트리거**: W-LOT-04·T-LOT-03, PRD-F04 불량 분리(SPLIT_HOLD), QC-F04 부분 처리.
- **참여자**: `LotService.split`, `merge`, `NumberingService`, `LotInventoryPort.transferQty`, SPI `LotMergeRule` / `lot`, `lot_genealogy`, `lot_status_history`, `lot_label_print`.

### 흐름도

```mermaid
flowchart TD
    A["분할 요청 - 원 LOT과 수량 목록"] --> B["원 LOT 잠금"]
    B --> C{"종료 또는 기본 LOT?"}
    C -->|예| E1["LOT-E022 또는 LOT-E025"]
    C -->|아니오| D{"공정 중이면 분할 허용 공정?"}
    D -->|아니오| E2["LOT-E010"]
    D -->|예| F{"분할 합계가 잔량보다 작음?"}
    F -->|아니오| E3["LOT-E006"]
    F -->|예| G{"여러 위치에 있으면 위치 지정?"}
    G -->|아니오| E4["LOT-E033"]
    G -->|예| H["자식 번호 채번 - 부모 번호 -nn"]
    H --> I["자식 lot INSERT - 속성 상속"]
    I --> J["계보 SPLIT INSERT"]
    J --> K{"STOCK 단계?"}
    K -->|예| L["LotInventoryPort.transferQty - INV 전기"]
    K -->|아니오| M["lot.qty 직접 이동"]
    L --> N["상태 이력, 라벨 요청"]
    M --> N
    N --> O["outbox LotCreated, LotSplit"]
```

### 처리 단계 (분할)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 원 LOT 잠금, 종료·기본 LOT 검사 | `lot` | LOT-E022, LOT-E025 |
| 2 | PROCESS면 `wo_operation.allow_split` 확인 (WO 조회) | `LotService` | LOT-E010 |
| 3 | 수량 합계 < 잔량, 위치별 잔량 확인 (`LotInventoryPort.balances`) | `LotService` | LOT-E006, LOT-E033 |
| 4 | 자식 번호 채번 `LOT_SPLIT` | `NumberingService` | PLT-E020 |
| 5 | 자식 `lot` INSERT (origin SPLIT, 속성 상속 BR-LOT-10, 지정 시 ON_HOLD) | `lot` | – |
| 6 | 계보 SPLIT INSERT | `lot_genealogy` | – |
| 7 | 수량 이동: STOCK은 INV 포트, PROCESS는 `lot.qty` 직접 | INV / `lot` | INV 오류 시 롤백 |
| 8 | 상태 이력, 라벨 요청, outbox | `lot_status_history`, `lot_label_print` | – |

### 처리 단계 (병합)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 원 LOT들 id 오름차순 잠금 | `lot` | PLT-E014 |
| 2 | 같은 품목·구분·단계, 모두 AVAILABLE, 유효기간 내, 기본 LOT 없음 | `LotService` | LOT-E011, LOT-E002, LOT-E005, LOT-E025 |
| 3 | PROCESS: 같은 작업지시·공정, QUEUED, `allow_merge` / STOCK: 같은 위치(설정) | `LotService` | LOT-E011 |
| 4 | SPI `LotMergeRule.check` | 확장 | LOT-E011 |
| 5 | 새 LOT 채번(구분 접두어, 처리일), INSERT (유효기간·제조일 가장 이른 날짜) | `NumberingService`, `lot` | PLT-E020 |
| 6 | 원 LOT마다 계보 MERGE, 수량 이동(INV 포트 또는 qty) | `lot_genealogy`, INV | – |
| 7 | 원 LOT `closeIfEmpty(CONSUMED)` | `LotStateMachine` | LOT-E006 |
| 8 | 상태 이력, 라벨 요청, outbox | – | – |

### 트랜잭션·잠금
- 원 LOT(들) → (INV 잔량) → 채번 순으로 잠근다.
- 분할 자식 라벨은 커밋 후 IF가 출력한다(현장에서 바로 부착).

### 생성·변경 데이터

| 테이블 | 분할 | 병합 |
|---|---|---|
| `lot` | 자식 INSERT, 원 LOT qty 감소 | 새 LOT INSERT, 원 LOT CONSUMED |
| `lot_genealogy` | SPLIT n건 | MERGE n건 |
| `lot_status_history` | 자식 생성 | 새 LOT 생성, 원 LOT 종료 |
| `inventory_txn`·`inventory_balance` (INV) | STOCK일 때 원 −, 자식 + | STOCK일 때 원 −, 새 + |
| `lot_label_print` | 자식 라벨 | 새 LOT 라벨 |

### 이벤트
- 분할: `LotCreated`×n, `LotSplit`, (라벨) `LabelPrintRequested`.
- 병합: `LotCreated`, `LotMerged`, `LotStatusChanged`×n, (라벨) `LabelPrintRequested`.

---

## 5. FLOW-LOT-04 추적 조회와 일괄 보류

### 목적 / 트리거 / 참여자
- **목적**: LOT 번호(또는 공급사 LOT) 하나로 원인(역방향)과 영향 범위(정방향)를 찾고, 영향 LOT을 한 번에 보류한다.
- **트리거**: 고객 클레임, 공정 불량, 공급사 품질 통보.
- **참여자**: W-LOT-02, `TraceService`, DB 프로시저 `lot_trace`, 보강 조회(PRD `wip_op_record`, `material_consumption` / QC `inspection_request` / INV `shipment`, `shipment_line`, `inventory_balance` — 읽기 전용), `LotService.hold`.

### 흐름도

```mermaid
flowchart TD
    A["시작 LOT 입력 - LOT 번호 또는 공급사 LOT"] --> B{"LOT 찾음?"}
    B -->|아니오| E1["LOT-E001"]
    B -->|여러 건| B2["후보 목록에서 선택"]
    B -->|한 건| C["방향과 깊이 선택"]
    B2 --> C
    C --> D["lot_trace 재귀 조회 - 순환 방지 깊이 제한"]
    D --> F{"결과가 최대 행 수 초과?"}
    F -->|예| G["잘라서 표시 - 경고 LOT-E029"]
    F -->|아니오| H["보강 조회 - 공정 검사 출하 재고"]
    G --> H
    H --> I["트리와 요약 표시 - 상태별 건수 고객 목록"]
    I --> J{"일괄 보류 실행?"}
    J -->|아니오| K["조회 종료 - 엑셀 내보내기 가능"]
    J -->|예| L["대상 선택 - 기본은 종료 아닌 LOT"]
    L --> M["LotService.hold - source TRACE"]
    M --> N["결과 표시 - 처리 건수와 SKIPPED"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 시작 LOT 조회 (번호·공급사 LOT) | `LotQuery` / `lot` | LOT-E001 |
| 2 | 깊이 검증 (1 ~ `lot.trace_max_depth`) | `TraceService` | PLT-E010 |
| 3 | `lot_trace(tenant, start, direction, depth)` 실행 | DB 프로시저 / `lot_genealogy` | – |
| 4 | 결과 LOT 정보 조회 (`lot` + `item`) | `lot` | – |
| 5 | 행 수 상한 검사, 초과 시 잘라서 경고 | `TraceService` | LOT-E029 (경고) |
| 6 | 보강 조회: 결과 LOT id 배열로 파트별 1회씩 | PRD·QC·INV 테이블 (읽기) | 보강 실패는 해당 열만 비움 |
| 7 | 요약 계산 (상태별, 재고·공정·출하, 고객 목록) | `TraceService` | – |
| 8 | (선택) 일괄 보류 → FLOW-LOT-02 | `LotService.hold` | 권한 없으면 PLT-E002 |

### 트랜잭션·잠금
- 조회는 읽기 전용 트랜잭션(REPEATABLE READ)으로 한 시점의 결과를 본다. 잠금 없음.
- 일괄 보류는 별도 쓰기 트랜잭션(FLOW-LOT-02).

### 생성·변경 데이터
- 조회는 변경 없음. 일괄 보류 시 `lot`, `lot_status_history`(ref_doc_type TRACE_HOLD, memo에 시작 LOT·방향), INV STS.

### 이벤트
- 일괄 보류 시 `LotStatusChanged`(LOT마다).

---

## 6. FLOW-LOT-05 기본 LOT 처리

### 목적 / 트리거 / 참여자
- **목적**: LOT 미관리 품목(볼트, 소모품 등)도 재고 키에 `lot_id`를 갖도록 품목·사이트별 기본 LOT을 자동으로 쓴다(D-TRC-02).
- **트리거**: INV 입고·조정·이동·불출, PRD 투입·백플러시에서 LOT 미관리 품목을 처리할 때.
- **참여자**: `LotService.getOrCreateDefault(itemId, siteId)`, `item_site`(MD 조회) / `lot`.

### 흐름도

```mermaid
flowchart TD
    A["INV 또는 PRD가 LOT 미관리 품목 처리"] --> B["getOrCreateDefault 호출"]
    B --> C{"item_site LOT 미관리?"}
    C -->|아니오| E1["LOT-E024"]
    C -->|예| D{"기본 LOT 있음?"}
    D -->|예| H["기본 LOT 반환"]
    D -->|아니오| F["INSERT IGNORE"]
    F --> G["다시 조회 - 동시 생성이어도 한 건"]
    G --> H
    H --> I["호출 파트가 재고 전기 또는 투입 기록"]
    I --> J["잔량 0이어도 종료하지 않음"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | `item_site.lot_controlled = false` 확인 | `LotService` / `item_site` | LOT-E024 |
| 2 | 기본 LOT 조회 (`is_default`, 유일 인덱스 `uq_lot_default`) | `lot` | – |
| 3 | 없으면 INSERT: lot_no `{ITEM_CODE}-DEFAULT`, origin DEFAULT, STOCK, AVAILABLE, qty 0. 채번·라벨·이벤트 없음 | `lot` | 충돌 시 무시 후 재조회 |
| 4 | 호출 파트가 `InventoryService.post` → `adjustQty` (입고·출고) 또는 `link(CONSUME)` (투입) | INV, PRD | 각 파트 오류 |
| 5 | `closeIfEmpty`는 기본 LOT이면 아무것도 하지 않음 | `LotStateMachine` | – |

### 트랜잭션·잠금
- 호출 파트 트랜잭션 안. 기본 LOT 행은 잔량 변경 시에만 `FOR UPDATE`(adjustQty). 조회는 잠금 없음.
- 동시 최초 생성은 유일 인덱스 `uq_lot_default` + `INSERT IGNORE`로 한 건만 남는다.

### 생성·변경 데이터

- `lot`: 최초 1회 INSERT, 이후 qty UPDATE(INV)
- `lot_status_history`: 최초 생성 시 1건

### 이벤트
- 없음 (기본 LOT은 `LotCreated`·라벨 요청을 만들지 않는다).

### 운영 규칙
- 기본 LOT은 분할·병합·라벨 발행 불가(LOT-E025). 보류는 가능하지만 품목 전체 사용이 막힌다는 경고를 보여 준다.
- 추적에서 기본 LOT은 끝 노드로만 표시한다(정방향 확장 없음).
- LOT 미관리 품목에는 수입·최종검사를 걸 수 없다(BR-LOT-18, MD 검증).

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.0.1 | 2026-12-03 | PostgreSQL 전용 표현(ON CONFLICT, set_config, RLS 등)을 MariaDB 기준(INSERT IGNORE, ON DUPLICATE KEY UPDATE, 요청 컨텍스트)으로 정정 |
