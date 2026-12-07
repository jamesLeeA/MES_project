# SPEC-LOT LOT·추적 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-LOT |
| 버전 | v1.2 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 FLOW | [FLOW-LOT LOT·추적 처리흐름](../04_처리흐름/FLOW-LOT_LOT추적.md) |
| 이전 문서 | `_archive/specs_v0.1/SPEC-LOT-001` (v0.1. 재고·공정 실행 내용은 SPEC-INV·SPEC-PRD로 옮김) |

> 이 문서는 **LOT 자체**(생성·번호·라벨·상태·분할·병합·계보·추적·이력)를 다룬다.
> 재고 트랜잭션과 잔량은 [SPEC-INV](./SPEC-INV_재고출하.md), 작업 시작·투입·실적·생산입고·취소는 [SPEC-PRD](./SPEC-PRD_생산실적.md)가 소유한다.
> LOT의 상태 변경은 이 파트의 상태 기계(`LotStateMachine`) 한 곳에서만 한다(기준 문서 §2.2).

---

## 1. 목적과 범위

### 1.1 목적
- 자재·반제품·완제품 LOT을 **하나의 LOT 모델**로 관리한다.
- LOT 번호 체계(R/S/P), 라벨, 상태, 분할·병합, 계보를 정의한다.
- LOT 번호 하나로 **원인(역방향)과 영향 범위(정방향)**를 3초 안에 찾고, 영향 LOT을 한 번에 보류한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 비고 |
|---|---|---|---|
| LOT-F01 | LOT 생성(공통 서비스) · 기본 LOT | C | INV 입고, PRD 공정 LOT, 분할·병합이 호출 |
| LOT-F02 | 라벨 발행·재발행 | C | 출력 요청만 기록, 실제 출력은 IF |
| LOT-F03 | 검사 판정 반영 | C | QC가 호출 |
| LOT-F04 | 보류·해제 (추적 결과 일괄 보류 포함) | C | |
| LOT-F05 | 분할 | C | |
| LOT-F06 | 병합 | C | |
| LOT-F07 | 추적 조회(정·역방향) | C | 공정·검사·출하 정보 함께 표시 |
| LOT-F08 | LOT 이력 조회 | C | 시간순 타임라인 |
| (확장) | 박스·팔레트 번호(OI-LOT-02), 리콜 보고서, LOT 속성 정정(감사로그) | S | 확장 지점만 정의 |
| (확장) | 공정 조건 연결(온도·압력), 시리얼(개체) 추적 | A | 확장 지점만 정의 |

### 1.3 제외 (다른 파트)

| 항목 | 소유 파트 |
|---|---|
| 재고 트랜잭션·잔량·입고·이동·불출·조정·폐기·반품·출하 | INV |
| 공정 LOT 생성 시점 판단, 작업 시작, 자재 투입, 공정 실적, 불량 기록, 생산입고, 실적 취소 | PRD |
| 채번 규칙·시퀀스 | PLT (`NumberingService`) |
| 라벨 양식·프린터·실제 출력 | IF (`LabelRenderer`) |
| 검사 의뢰·결과·판정 | QC |
| 품목별 LOT 정책(`lot_controlled`, `lot_gen_rule`, 유효기간 필수 등) | MD (`item_site`) |

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| LOT | 같은 조건(품목, 원료, 시간, 설비)에서 입고·생산되어 **같은 품질 이력을 공유하는 수량 묶음** |
| 자재 LOT (RM) | 외부에서 입고된 LOT. 번호 접두어 `R` |
| 반제품 LOT (SF) | MES에서 생산한 중간 품목 LOT. 접두어 `S` |
| 완제품 LOT (FG) | MES에서 생산한 판매 품목 LOT. 접두어 `P` |
| 공정 LOT | 아직 라우팅 공정을 진행 중인 생산 LOT. 별도 테이블이 아니라 `lot.stage = PROCESS` |
| 단계 (stage) | `STOCK` 재고, `PROCESS` 공정 중 |
| 상태 (status) | 사용 가능 여부. 검사대기·가용·보류와 종료 상태(소진·출하·폐기·반품) |
| 공정 상태 (op_state) | 공정 LOT의 현재 공정 진행 상태. `QUEUED` 대기, `RUNNING` 작업 중 |
| 기본 LOT | LOT 미관리 품목이 재고를 담기 위해 품목·사이트마다 하나씩 자동으로 만드는 LOT (`is_default = true`) |
| 계보 (genealogy) | LOT 사이의 부모 → 자식 관계. 투입(CONSUME), 변환(TRANSFORM), 분할(SPLIT), 병합(MERGE) |
| 역방향 추적 | 제품 LOT에서 투입 자재·공급사 LOT까지 거슬러 올라가는 조회 (원인 찾기) |
| 정방향 추적 | 자재 LOT에서 사용된 제품 LOT·출하처까지 내려가는 조회 (영향 범위 찾기) |
| 종료 상태 | 잔량 0이 되어 더 쓰지 않는 상태: CONSUMED, SHIPPED, SCRAPPED, RETURNED |
| 보류 출처 (hold_source) | 보류를 건 주체. `MANUAL` 사용자, `TRACE` 추적 일괄 보류, `QC` 검사 판정 |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-01 | LOT은 **하나의 테이블**(`lot`)에 저장하고 `lot_class`로 구분한다 | 추적 쿼리 하나로 전 구간 조회 |
| P-02 | **정체성이 바뀔 때만 새 번호**를 만든다(입고, 생산 시작, 분할, 병합·변환) | 현장은 라벨 하나만 스캔, 데이터 양 감소 |
| P-03 | 공정 통과·창고 이동은 **번호를 유지**하고 이력만 남긴다 | 라벨 재부착 없음 |
| P-04 | LOT 상태는 **업무 처리가 바꾼다**(검사, 투입, 출하). 사용자가 직접 바꾸는 것은 보류·해제뿐이며 사유가 필수다 | 데이터 신뢰성 |
| P-05 | LOT은 재고 테이블을 직접 바꾸지 않는다. 재고 상태 동기화가 필요하면 **`LotInventoryPort`**(LOT이 정의, INV가 구현)를 같은 트랜잭션에서 호출한다 | 호출 방향(INV → LOT) 유지 + 원자성 |
| P-06 | 계보는 **삭제하지 않는다**. 취소는 `reversed = true` 표시로 한다 | 추적 근거 보존 |
| P-07 | 외부 출력(프린터)은 **outbox 이벤트**로 커밋 후 처리한다 | 트랜잭션 안 외부 호출 금지(§4.10) |
| P-08 | 업종 차이는 설정 → `ext` 속성 → SPI(`LotNumberGenerator`, `LotMergeRule`, `LotAttributeInheritance`) 순으로 흡수한다 | 코어 수정 방지 |

### 3.1 LOT 번호 체계 (기준 문서 §4.16, 결정 D-TRC-01)

| 구분 | 채번 대상(target) | 기본 형식 | 예 | 날짜 기준 | 초기화 |
|---|---|---|---|---|---|
| 자재 LOT | `LOT_RM` | `R{YY}{MM}{DD}-{SEQ:4}` | R261201-0001 | 입고일(사이트 현지) | 일·사이트 |
| 반제품 LOT | `LOT_SF` | `S{YY}{MM}{DD}-{SEQ:4}` | S261202-0001 | 작업 시작일 | 일·사이트 |
| 완제품 LOT | `LOT_FG` | `P{YY}{MM}{DD}-{SEQ:4}` | P261203-0001 | 작업 시작일 | 일·사이트 |
| 분할 LOT | `LOT_SPLIT` | `{PARENT}-{SEQ:2}` | S261202-0001-01 | – | 부모 LOT별 |
| 병합·변환 LOT | 결과 품목 구분의 `LOT_RM/SF/FG` | 위와 같음 | S261204-0002 | 처리일 | 일·사이트 |
| 기본 LOT | (채번 안 함) | `{ITEM_CODE}-DEFAULT` | BOLT-M8-DEFAULT | – | – |

- 번호는 `NumberingService.next(target, ctx)`로 **같은 트랜잭션**에서 받는다. 롤백되면 번호도 되돌아간다(건너뜀 없음).
- `ctx` = `{ siteId, bizDate(사이트 현지 날짜), parentNo(분할 시), itemCode, lotClass }`.
- 분할 번호의 분할 LOT을 다시 분할하면 `-nn`이 이어 붙는다(S261202-0001-01-01). 설정 `lot.split_numbering = INDEPENDENT`이면 원 구분의 일반 번호를 쓴다.
- 일련번호는 사이트별이므로 **`lot_no`는 (테넌트, 사이트) 안에서 유일**하다(BR-LOT-01). 여러 공장이 번호를 공유해야 하는 고객사는 형식에 `{SITE}` 토큰을 넣는다.
- 형식은 테넌트·사이트별로 `numbering_rule`에서 바꿀 수 있다(PLT). 처리량이 매우 많으면 SPI `LotNumberGenerator`로 DB 시퀀스 방식을 쓴다.
- 4자리가 넘치면(하루 9,999건 초과) 번호 생성이 실패한다(`PLT-E020` 계열). 고객사 규모에 맞게 자릿수를 정한다.

### 3.2 새 번호를 만드는 시점과 유지하는 시점

| 사건 | 새 번호 | 계보 | 호출자 |
|---|---|---|---|
| ① 외부 입고 (구매·외주 입고, 이력 없는 조정 입고) | O (`R`, 생산 품목 조정 입고는 `S/P`) | 없음 | INV-F01, INV-F04 |
| ② 생산 시작 (공정 LOT 생성) | O (`S/P`) | 투입 자재 → 이 LOT (CONSUME, 투입 시) | PRD-F01 |
| ③ 분할 (불량 분리, 일부 처리, 일부 이동) | O (`부모-nn`) | 원 LOT → 자식 (SPLIT) | LOT-F05, PRD-F04, QC-F04 |
| ④ 병합·배치 변환 (`lot_policy = NEW_LOT` 공정) | O (`S/P`) | 원 LOT들 → 새 LOT (MERGE / TRANSFORM) | LOT-F06, PRD-F04 |
| 공정 이동, 공정 실적 | X | 없음 | PRD |
| 창고 이동, 불출 | X (위치만 바뀜) | 없음 | INV |
| 검사 판정, 보류·해제 | X (상태만 바뀜) | 없음 | QC, LOT |
| 생산입고 (PROCESS → STOCK) | X (단계만 바뀜) | 없음 | PRD-F05 |
| 부분 출하·부분 투입 | X (잔량 감소) | (투입은 CONSUME) | INV, PRD |
| 라벨 재발행 | X | 없음 | LOT-F02 |

### 3.3 현장 운영 규칙

| 규칙 | 내용 |
|---|---|
| 즉시 라벨 | 새 번호가 생기면 **그 자리에서 라벨을 출력해 붙인다**(입고 시 자재 라벨, 작업 시작 시 런카드, 분할 시 자식 라벨). 설정 `lot.auto_label_on_create` |
| 스캔으로만 기록 | 투입·이동·출하·검사는 LOT 라벨 **스캔**으로 처리한다. 번호 손입력은 권한 있는 사용자만, 이력에 입력 방식이 남는다 |
| 바코드 내용 | 바코드(QR)에는 **`lot_no`만** 담는다. 다른 정보는 시스템에서 조회한다(D-FLD-04) |
| 재발행 | 라벨 훼손·분실 시 재발행하며 **사유가 필수**다. 재발행 이력이 남는다 |
| 공급사 LOT | 공급사 LOT 번호는 우리 번호를 대신하지 않고 `supplier_lot_no`에 **따로 저장**한다. 공급사 LOT으로도 검색·추적 시작이 가능하다 |
| 번호 형식 | 기본 형식을 쓰되 고객사 설정(테넌트·사이트)으로 바꿀 수 있다. 운영 중 형식 변경은 다음 날짜부터 적용한다 |
| 박스·팔레트 | 박스·팔레트 번호(예: P261203-0001-B001)는 **2차 선택 기능**이다(OI-LOT-02). 1차는 LOT 라벨까지 |

---

## 4. 데이터 모델

```mermaid
erDiagram
    ITEM ||--o{ LOT : "품목"
    SITE ||--o{ LOT : "공장"
    PARTNER ||--o{ LOT : "공급사"
    UNIT ||--o{ LOT : "기준 단위"
    LOT ||--o{ LOT_STATUS_HISTORY : "상태 이력"
    LOT ||--o{ LOT_GENEALOGY : "부모"
    LOT ||--o{ LOT_GENEALOGY : "자식"
    LOT ||--o{ LOT_LABEL_PRINT : "라벨 발행"
    LOT ||--o{ LOT : "분할 원 LOT"
```

| 테이블 | 설명 | 성격 | 주요 키·제약 |
|---|---|---|---|
| `lot` | LOT 마스터. 자재·반제품·완제품, 재고·공정 단계를 모두 담는다 | 상태 변경 가능 (version) | `(tenant_id, site_id, lot_no)` 유일, 기본 LOT은 `(tenant_id, site_id, item_id)` 하나 |
| `lot_status_history` | 상태·단계 변경 이력 (from, to, 사유, 참조 문서) | 불변 | lot_id, created_at 인덱스 |
| `lot_genealogy` | 부모 → 자식 관계. 관계 유형과 사용 수량 | 불변 (`reversed` 표시만 허용) | parent·child 인덱스 |
| `lot_label_print` | 라벨 출력 요청·결과 이력 | 상태 변경 가능 (IF 결과 반영) | 재발행 시 사유 필수 |

### 4.1 `lot` 주요 컬럼

| 컬럼 | 설명 |
|---|---|
| `lot_class` | RM/SF/FG. 생성 시 품목 유형(`item.item_type`)에서 정하고 바꾸지 않는다 |
| `origin` | RECEIPT 입고 · PRODUCTION 생산 · SPLIT 분할 · MERGE 병합 · TRANSFORM 변환 · ADJUST 조정 입고 · RETURN_IN 고객 반품 입고(2차) · DEFAULT 기본 LOT |
| `stage`, `status`, `op_state` | §5 상태 모델 |
| `is_default` | 기본 LOT 여부. 품목·사이트당 하나 |
| `qty`, `qty2`, `initial_qty` | 현재 잔량(기준 단위), 보조 단위 실측 잔량, 생성 수량. STOCK: `qty` = INV 잔량 합계. PROCESS: 현재 공정 투입 가능 수량 |
| `base_unit_id`, `qty2_unit_id`, `lot_date` | 생성 시점 기준·보조 단위 스냅샷, 번호 날짜 토큰의 업무 일자(사이트 현지) |
| `wo_id`, `current_wo_op_id` | 생산 LOT의 작업지시, PROCESS 단계의 현재 공정. WO가 LOT 뒤 순서라 FK 없음 |
| `parent_lot_id`, `origin_doc_type`, `origin_doc_id` | 분할 원 LOT(조회 편의, 원본은 계보), 생성 근거 문서(RECEIPT_LINE, WIP_OP_RECORD, ADJUSTMENT, LOT_SPLIT 등) |
| `supplier_id`, `supplier_lot_no`, `mfg_date`, `expiry_date`, `received_at` | 공급사, 공급사 LOT 번호, 제조일, 유효기간, 입고 시각 |
| `qc_judgement`, `last_insp_request_id` | 마지막 검사 판정과 검사 의뢰(QC, FK 없음) |
| `status_before_hold`, `hold_source`, `hold_reason_code`, `held_at` | 보류 정보. 해제 시 `status_before_hold`로 복귀 |
| `closed_at`, `ext` | 종료 상태 진입 시각, 업종 속성(폭, 평량, 밀도, 염색 LOT 등) |

---

## 5. 상태 모델

### 5.1 LOT 상태 (status)

| 코드 | 이름 | 투입 | 출하 | 이동 | 분할 | 종료 |
|---|---|---|---|---|---|---|
| `PENDING_QC` | 검사대기 | X | X | O | O | |
| `AVAILABLE` | 가용 | O | O | O | O | |
| `ON_HOLD` | 보류 | X | X | O | O | |
| `CONSUMED` | 소진 | | | | | O |
| `SHIPPED` | 출하 | | | | | O |
| `SCRAPPED` | 폐기 | | | | | O |
| `RETURNED` | 반품 | | | | | O |

```mermaid
stateDiagram-v2
    [*] --> PENDING_QC: 생성 - 검사 대상
    [*] --> AVAILABLE: 생성 - 무검사
    PENDING_QC --> AVAILABLE: 합격
    PENDING_QC --> ON_HOLD: 불합격 또는 조건부 또는 보류
    AVAILABLE --> ON_HOLD: 보류 또는 공정검사 불합격
    AVAILABLE --> PENDING_QC: 생산입고 - 최종검사 대상
    ON_HOLD --> AVAILABLE: 해제 또는 특채 또는 재검 합격
    ON_HOLD --> PENDING_QC: 해제 - 보류 전 검사대기
    AVAILABLE --> CONSUMED: 잔량 0 - 투입 병합 변환
    AVAILABLE --> SHIPPED: 잔량 0 - 출하
    AVAILABLE --> SCRAPPED: 잔량 0 - 폐기
    ON_HOLD --> SCRAPPED: 잔량 0 - 폐기
    ON_HOLD --> RETURNED: 잔량 0 - 반품
    PENDING_QC --> RETURNED: 잔량 0 - 검사 전 반품
    CONSUMED --> AVAILABLE: 역분개로 잔량 복귀
    SCRAPPED --> ON_HOLD: 역분개로 잔량 복귀
    CONSUMED --> [*]
    SHIPPED --> [*]
    SCRAPPED --> [*]
    RETURNED --> [*]
```

| 전이 | 조건 | 호출 | 오류 |
|---|---|---|---|
| 생성 → PENDING_QC | origin RECEIPT/ADJUST이고 `item_site.qc_on_receipt` | LOT-F01 | – |
| 생성 → AVAILABLE | 그 밖의 경우. PROCESS 단계는 항상 AVAILABLE | LOT-F01 | – |
| PENDING_QC → AVAILABLE | 판정 PASS | LOT-F03 | LOT-E021 |
| PENDING_QC/AVAILABLE → ON_HOLD | 판정 FAIL·CONDITIONAL(hold_source=QC), 수동 보류(MANUAL), 추적 일괄 보류(TRACE) | LOT-F03, F04 | LOT-E022 |
| AVAILABLE → PENDING_QC | 생산입고(`toStock`) 시 `item_site.qc_on_final` | LOT `toStock` | LOT-E023 |
| ON_HOLD → 보류 전 상태 | 해제. hold_source가 QC면 해제 불가(QC 처리로만) | LOT-F04 | LOT-E032 |
| ON_HOLD → AVAILABLE | 특채 승인(CONCESSION) 또는 재검사 PASS | LOT-F03 | LOT-E021 |
| 비종료 → 종료 상태 | `closeIfEmpty`: 잔량 0일 때만. 기본 LOT은 종료하지 않음 | INV, PRD, LOT-F06 | LOT-E006 |
| 종료 → 직전 상태 | `reopen`: 역분개로 잔량이 되살아날 때. 직전 상태는 상태 이력에서 찾는다 | INV, PRD | LOT-E021 |

- 종료 전이 허용 조합: CONSUMED ← AVAILABLE, SHIPPED ← AVAILABLE, SCRAPPED ← AVAILABLE·ON_HOLD·PENDING_QC, RETURNED ← ON_HOLD·PENDING_QC·AVAILABLE. 그 밖은 LOT-E021.
- 모든 전이는 `lot_status_history`에 남고 `LotStatusChanged`를 발행한다.
- STOCK 단계에서 PENDING_QC·AVAILABLE·ON_HOLD 사이를 바꾸면 같은 트랜잭션에서 `LotInventoryPort.changeStockStatus`를 호출한다(INV가 STS 트랜잭션으로 `inventory_balance.stock_status`를 옮김).

### 5.2 단계와 공정 상태 (stage, op_state)

```mermaid
stateDiagram-v2
    state PROCESS {
        [*] --> QUEUED: 공정 LOT 생성
        QUEUED --> RUNNING: 작업 시작
        RUNNING --> QUEUED: 공정 완료 후 다음 공정
        RUNNING --> RUNNING: 부분 실적
    }
    PROCESS --> STOCK: 입고점 공정 완료 - 생산입고
    STOCK --> [*]
```

| 규칙 | 내용 |
|---|---|
| RM | 항상 STOCK. PROCESS 불가 |
| PROCESS 상태 | `AVAILABLE` 또는 `ON_HOLD`만. `wo_id`, `current_wo_op_id`, `op_state` 필수 |
| STOCK | `op_state`, `current_wo_op_id`는 NULL |
| 단계 변경 | PROCESS → STOCK만 허용(`toStock`). 되돌림은 PRD 실적 취소 시 `toProcess`(역분개 전용) |
| op_state 변경 | PRD만 호출(`setOpState`, `moveToOperation`). ON_HOLD 중에는 QUEUED → RUNNING 불가(LOT-E009) |

---

## 6. 기능 명세

> 공통 처리 파이프라인: 인증 → 테넌트·사이트 설정 → 멱등성(`client_request_id`) → 단위 환산 → 검증 → 잠금 → 처리 → outbox → 커밋.
> 잠금 순서(기준 문서 §4.10): 작업지시 → 공정 LOT → 자재 LOT(id 오름차순) → 재고 잔량(INV) → 채번 시퀀스.
> 서비스 메서드는 호출한 파트의 트랜잭션 안에서 실행된다(별도 커밋 없음).

### LOT-F01 LOT 생성 (공통 서비스) · 기본 LOT

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 서비스 `LotService.create(cmd)` (INV-F01 입고, INV-F04 조정 입고, PRD-F01 공정 LOT, PRD-F04 변환, LOT-F05·F06 내부). 기본 LOT은 `LotService.getOrCreateDefault(itemId, siteId)`. 화면·외부 API 없음 |
| 권한 | 호출한 기능의 권한을 따른다 (별도 권한 없음) |
| 입력 | `siteId`, `itemId`, `origin`, `stage`(기본 STOCK), `count`(만들 LOT 수, 기본 1), `qtyEach: Quantity`(기준 단위로 환산된 값), `qty2Each?`, `bizDate`(번호 날짜, 기본 오늘), `woId?`, `woOpId?`(PROCESS일 때 첫 공정), `supplierId?`, `supplierLotNo?`, `mfgDate?`, `expiryDate?`, `receivedAt?`, `originDoc{type,id}`, `ext?`, `printLabel?`(true/false/null=설정 따름), `labelType?`(LOT_LABEL/RUN_CARD) |
| 출력 | 생성된 `Lot[]` (id, lotNo, status, labelPrintIds) |
| 이벤트 | `LotCreated`(LOT마다), (라벨 요청 시) `LabelPrintRequested` |

**검증 (순서대로)**

1. 품목 존재·활성, 사이트에 `item_site` 있음 → LOT-E024
2. `item_site.lot_controlled = true` (기본 LOT 제외) → LOT-E024
3. `lot_class` 결정: 품목 유형 RM/SF/FG와 origin 조합이 맞음 (RM은 PRODUCTION·PROCESS 불가) → LOT-E024
4. stage = PROCESS이면 `woId`, `woOpId` 필수, lot_class SF/FG → LOT-E023
5. 수량 ≥ 0, count 1~999 → PLT-E010
6. 유효기간: `item_site.expiry_required`이고 값이 없으면 `shelf_life_days`로 계산(제조일 또는 lot_date + 일수). 계산도 안 되면 오류. PROCESS 단계는 생산입고 때 계산하므로 생략 → LOT-E020
7. 유효기간 ≥ 제조일 → PLT-E010
8. 공급사 LOT 필수 설정(`lot.supplier_lot_required`)이면 origin RECEIPT에 값 존재 → LOT-E031
9. 채번 규칙 존재 (`NumberingService`가 판단) → PLT-E020

**처리 (트랜잭션 안 순서)**

1. 초기 상태 결정: PROCESS → AVAILABLE, op_state = QUEUED, current_wo_op_id = woOpId. STOCK이고 origin RECEIPT/ADJUST이며 `item_site.qc_on_receipt` → PENDING_QC. 그 밖 → AVAILABLE.
2. LOT마다 `NumberingService.next('LOT_' + lotClass, ctx)`로 번호를 받는다(SPLIT은 `LOT_SPLIT`).
3. `lot` INSERT (qty = initial_qty = qtyEach, base_unit_id = 품목 기준 단위).
4. `lot_status_history` INSERT (from NULL → 초기 상태, to_stage = stage, ref = originDoc).
5. 라벨 요청 여부 = `printLabel` ?? `lot.auto_label_on_create`. 요청이면 LOT-F02 내부 처리(요청 행 + `LabelPrintRequested`).
6. `OutboxService.append(LotCreated)`.
7. **재고 수량은 바꾸지 않는다.** STOCK LOT은 `qty = 0, initial_qty = 요청 수량`으로 만들고, 호출자(INV)가 `InventoryService.post(RCV/ADJ)` 안에서 `LotService.adjustQty`로 `qty`를 올린다(BR-LOT-08). PROCESS LOT은 재고가 없으므로 `qty = 계획 수량`으로 바로 만든다.


**기본 LOT (`getOrCreateDefault(itemId, siteId)`)**

| No | 처리 | 실패 |
|---|---|---|
| 1 | `item_site.lot_controlled = false` 확인 | LOT-E024 |
| 2 | `SELECT … FROM lot WHERE tenant, site, item AND is_default` 조회. 있으면 반환 | – |
| 3 | 없으면 `INSERT IGNORE`(유일 키 `uq_lot_default` = 품목당 기본 LOT 1건, 생성 열 `uk_lot_default`) 후 다시 조회 (동시 생성 안전) | – |
| 4 | 값: lot_no = `{ITEM_CODE}-DEFAULT`, origin DEFAULT, stage STOCK, status AVAILABLE, qty 0, lot_date = 오늘, 채번·라벨·이벤트 없음 | – |

- 기본 LOT은 종료되지 않는다(잔량 0이어도 AVAILABLE). 분할·병합·라벨 발행 불가(LOT-E025). 보류는 가능하지만 품목 전체가 막힌다는 경고를 준다.
- 기본 LOT이 투입되면 계보(CONSUME)는 남기되, 추적에서 기본 LOT은 **끝 노드**로 표시하고 정방향 확장을 하지 않는다(결과 폭증 방지).
- 품목이 LOT 미관리 → 관리로 바뀌면 기본 LOT 잔량을 0으로 정리(INV 조정)한 뒤 새 LOT으로 입고한다(MD 변경 검증).

### LOT-F02 라벨 발행·재발행

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-LOT-05, T-LOT-02, `POST /api/v1/lot/lots/label-prints`. 내부: LOT-F01·F05·F06 |
| 권한 | 최초 발행 `LOT_LABEL_PRINT`, 재발행 `LOT_LABEL_REPRINT` |
| 입력 | `lotIds[]`, `labelType`(LOT_LABEL/RUN_CARD), `templateCode?`, `printerId?`, `copies`(1~99), `lang?`(기본 사용자 언어), `reasonCode?`, `memo?`, `client_request_id` |
| 출력 | `printIds[]`, 상태 REQUESTED |
| 이벤트 | `LabelPrintRequested` (요청 행마다) |

**검증**

1. LOT 존재, 사용자 사이트 → LOT-E001, PLT-E003
2. 기본 LOT 아님 → LOT-E025
3. 종료 상태 LOT 재발행은 경고(WARN) → 409 warnings
4. 같은 LOT·라벨 유형으로 PRINTED/REQUESTED 이력이 있으면 재발행이며 `reasonCode` 필수 → LOT-E026
5. copies 1~99 → PLT-E010

**처리**

1. `lot_label_print` INSERT (status REQUESTED, is_reprint, request_source MANUAL/AUTO).
2. `OutboxService.append(LabelPrintRequested)` — data: printId, lotId, lotNo, itemId, labelType, templateCode, printerId, copies, lang, isReprint.
3. 커밋 후 IF가 이벤트를 받아 양식·프린터를 정하고 `LabelRenderer`로 출력한 뒤 `LotService.recordPrintResult(printId, PRINTED|FAILED, message)`를 호출한다(IF → LOT 방향 호출).
4. FAILED면 화면에 재출력 버튼을 보여 준다. 재출력은 같은 요청의 재시도이며 재발행 사유를 묻지 않는다(`POST /label-prints/{id}/retry`).

> LOT은 IF를 직접 호출하지 않는다(호출 방향 IF → LOT). 라벨 양식·프린터 결정과 렌더링은 모두 IF 책임이다.

### LOT-F03 검사 판정 반영

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 내부 `LotService.applyQcResult(lotId, judgement, ref)` — QC-F03(판정 확정), QC-F05(특채 승인) |
| 권한 | 호출 기능 권한 (QC_JUDGE, QC_CONCESSION_APPROVE) |
| 입력 | `lotId`, `judgement` ∈ PASS / FAIL / CONDITIONAL / CONCESSION, `ref{type: INSPECTION_REQUEST|QC_DISPOSITION, id, no}`, `memo?` |
| 출력 | 변경 후 status |
| 이벤트 | 상태가 바뀌면 `LotStatusChanged` |

| 판정 | 현재 상태 | 결과 | hold_source |
|---|---|---|---|
| PASS | PENDING_QC | AVAILABLE | – |
| PASS | AVAILABLE | 변경 없음 (qc_judgement만 기록) | – |
| PASS | ON_HOLD (hold_source=QC) | 보류 전 상태가 PENDING_QC면 AVAILABLE, 아니면 보류 전 상태 (재검사 합격) | 해제 |
| PASS | ON_HOLD (MANUAL/TRACE) | 상태 유지, `status_before_hold`만 AVAILABLE로 갱신 | 유지 |
| FAIL / CONDITIONAL | PENDING_QC, AVAILABLE | ON_HOLD | QC |
| FAIL / CONDITIONAL | ON_HOLD | 유지, hold_source를 QC로 바꿈 | QC |
| CONCESSION | ON_HOLD (qc_judgement FAIL/CONDITIONAL) | AVAILABLE + 감사로그 | 해제 |
| 모든 판정 | 종료 상태 | 오류 | LOT-E022 |

**처리**: `SELECT … FOR UPDATE` → 상태 기계 검증 → `lot` UPDATE(status, qc_judgement, last_insp_request_id, 보류 컬럼) → (STOCK이고 상태 변경 시) `LotInventoryPort.changeStockStatus` → `lot_status_history` → (CONCESSION) `AuditService.record` → `LotStatusChanged`.

### LOT-F04 보류·해제

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-LOT-03, W-LOT-02(추적 결과 일괄 보류), T-LOT-01, `POST /api/v1/lot/lots/hold`, `/release`. 내부 `LotService.hold(lotIds, reason)` / `release(lotIds, reason)` |
| 권한 | 보류 `LOT_HOLD`, 해제 `LOT_HOLD_RELEASE`, 추적 일괄 보류 `LOT_TRACE_HOLD` |
| 입력 | `lotIds[]`(최대 1,000), `reasonCode`(공통코드 LOT_HOLD_REASON), `memo?`, `source`(MANUAL/TRACE), `traceRef?{startLotId, direction}`, `client_request_id` |
| 출력 | LOT별 결과 `{lotId, result: CHANGED|SKIPPED, code?}` |
| 이벤트 | LOT마다 `LotStatusChanged` |

**검증 (LOT마다)**

1. LOT 존재·사용자 사이트 → LOT-E001
2. 종료 상태 아님 → LOT-E022 (일괄 처리 시 SKIPPED)
3. 보류: 이미 ON_HOLD면 SKIPPED. 기본 LOT은 경고(WARN)
4. 해제: 현재 ON_HOLD → LOT-E021
5. 해제: `hold_source = QC`이면 불가(QC 처리·특채로만) → LOT-E032
6. 사유 코드 필수 → PLT-E011

**처리**

1. 대상 LOT을 **id 오름차순**으로 `FOR UPDATE` 잠금(교착 방지).
2. 보류: `status_before_hold = status`, `status = ON_HOLD`, hold_source, hold_reason_code, held_at 기록. 해제: `status = status_before_hold`, 보류 컬럼 NULL.
3. STOCK 단계면 `LotInventoryPort.changeStockStatus`. PROCESS 단계면 재고 없음(PRD가 상태를 보고 시작·실적을 막음).
4. `lot_status_history`(ref_doc_type = HOLD 또는 TRACE_HOLD), 해제는 `AuditService.record`(§4.14 상태 강제 변경).
5. 일괄 처리는 한 트랜잭션이다. 일부 LOT 실패(E022 등)는 SKIPPED로 돌려주고 나머지는 처리한다. 잠금 실패(PLT-E014)는 전체 롤백.

### LOT-F05 분할

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-LOT-04, T-LOT-03, `POST /api/v1/lot/lots/{id}/split`. 내부 `LotService.split(lotId, parts, reason)` — PRD-F04(불량 분리), QC-F04(부분 처리) |
| 권한 | `LOT_SPLIT` (내부 호출은 호출 기능 권한) |
| 입력 | `lotId`, `parts[]: {qty: Quantity, qty2?, locationId?, status?(ON_HOLD만 지정 가능), holdReasonCode?}`, `reasonCode`, `memo?`, `printLabel?`, `client_request_id` |
| 출력 | 자식 `Lot[]`, 원 LOT 잔량 |
| 이벤트 | `LotSplit`(원 LOT 기준 1건, 자식 목록), 자식마다 `LotCreated`, (라벨) `LabelPrintRequested` |

**검증**

1. LOT 존재, 종료 상태 아님 → LOT-E001, LOT-E022
2. 기본 LOT 아님 → LOT-E025
3. PROCESS 단계면 현재 공정 `wo_operation.allow_split = true`, op_state = QUEUED 또는 PRD 내부 호출 → LOT-E010
4. 분할 수량 > 0, **합계 < 원 LOT 잔량** (전량은 이동으로 처리) → LOT-E006
5. STOCK이고 LOT이 여러 로케이션에 있으면 parts마다 `locationId` 필수, 해당 위치 잔량 ≥ 수량 → LOT-E033, LOT-E006
6. 이중 단위 품목이면 `qty2` 필수 (`UnitService.checkCatchWeight`) → UNIT 오류

**처리**

1. 원 LOT `FOR UPDATE`.
2. 자식마다 `NumberingService.next('LOT_SPLIT', {parentNo})` → `lot` INSERT: origin SPLIT, parent_lot_id, 원 LOT 속성 상속(BR-LOT-10: item, lot_class, stage, wo_id, current_wo_op_id, supplier, supplier_lot_no, mfg_date, expiry_date, qc_judgement, ext). 상태는 원 LOT과 같고, `status = ON_HOLD` 지정 시 보류(hold_source MANUAL 또는 호출자 지정). PROCESS면 op_state = QUEUED.
3. `lot_genealogy` INSERT (원 → 자식, SPLIT, qty).
4. STOCK: `LotInventoryPort.transferQty(fromLot, toLot, qty, locationId, ref)` — INV가 같은 로케이션에서 원 LOT −, 자식 LOT +를 전기하고 `adjustQty`로 두 LOT의 qty를 맞춘다. PROCESS: `lot.qty`를 직접 옮긴다(재고 없음).
5. 자식 상태 이력, (라벨) LOT-F02 내부 처리.
6. outbox `LotCreated`×n, `LotSplit`.

### LOT-F06 병합

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-LOT-04, `POST /api/v1/lot/lots/merge`. 내부 `LotService.merge(lotIds, reason)` |
| 권한 | `LOT_MERGE` |
| 입력 | `lotIds[]`(2~50), `reasonCode`, `memo?`, `targetLocationId?`, `printLabel?`, `client_request_id` |
| 출력 | 새 LOT |
| 이벤트 | `LotMerged`, `LotCreated`, 원 LOT마다 `LotStatusChanged`(CONSUMED), (라벨) `LabelPrintRequested` |

**검증**

1. 모든 LOT 존재, 같은 사이트 → LOT-E001, LOT-E011
2. 기본 LOT 없음 → LOT-E025
3. 같은 품목·lot_class·stage, 모두 AVAILABLE → LOT-E011, LOT-E002
4. 유효기간 경과 LOT 없음 → LOT-E005
5. PROCESS: 같은 작업지시·같은 현재 공정, 모두 QUEUED, `wo_operation.allow_merge = true` → LOT-E011
6. STOCK: `lot.merge_same_location_only = true`면 모두 같은 로케이션 → LOT-E011
7. SPI `LotMergeRule.check(lots)` (예: 원단은 같은 염색 LOT만) → LOT-E011

**처리**

1. 원 LOT들 id 오름차순 `FOR UPDATE`.
2. 새 LOT 번호: `LOT_{class}`(처리일 기준). origin MERGE. 속성: 유효기간·제조일은 가장 이른 날짜(BR-LOT-09), 공급사·공급사 LOT은 모두 같을 때만 상속, 다르면 NULL(`ext.mergedSupplierLots`에 목록), wo_id·현재 공정은 PROCESS일 때 상속.
3. 계보 MERGE (원 LOT마다, qty = 원 LOT 잔량).
4. STOCK: 원 LOT마다 `LotInventoryPort.transferQty(원, 새, 원 잔량, 로케이션, ref)`. PROCESS: 새 LOT qty = 합계, 원 LOT qty = 0.
5. 원 LOT마다 `closeIfEmpty(lotId, CONSUMED)`.
6. 상태 이력, (라벨), outbox.

### LOT-F07 추적 조회 (정·역방향)

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-LOT-02, `GET /api/v1/lot/lots/{id}/trace?direction=BACKWARD|FORWARD&depth=10`, `GET /api/v1/lot/trace?lotNo=&supplierLotNo=` |
| 권한 | `LOT_TRACE` |
| 입력 | 시작 LOT(id, lot_no, 또는 공급사 LOT 번호 → 후보 목록), `direction`, `depth`(1~`lot.trace_max_depth`), `includeReversed`(기본 false) |
| 출력 | 트리 노드 목록 `{depth, lotId, lotNo, lotClass, itemCode, relType, qty, status, parentLotId, isDefault, truncated}` + 보강 정보 + 요약(출하 고객 수, 보류 가능 LOT 수) |
| 이벤트 | 없음 (조회). 일괄 보류는 LOT-F04 호출 |

**처리**

1. 시작 LOT 확인(LOT-E001). 공급사 LOT 번호로 시작하면 같은 `supplier_lot_no`의 LOT 목록을 먼저 보여 주고 선택하게 한다.
2. DB 프로시저 `lot_trace(tenantId, start, direction, maxDepth)`(§14) 실행. 재귀 CTE, `reversed = false`만, 경로 문자열(`FIND_IN_SET`)로 **순환 방지**, 깊이 제한.
3. 결과 행이 `lot.trace_max_rows`(기본 5,000)를 넘으면 잘라서 `truncated = true`, 경고 LOT-E029(조회는 성공, 경고 표시).
4. 기본 LOT 노드는 확장하지 않는다(정방향).
5. **보강 조회(읽기 전용, 다른 파트 테이블 조회)**: 결과 LOT id 목록으로 한 번씩 묶어 조회한다.
   PRD `wip_op_record`(공정 순번·설비·작업자·시각·양품·불량), PRD `material_consumption`(투입 방식·시각), QC `inspection_request`(검사 유형·판정·일시), INV `shipment_line`+`shipment`(출하번호·고객·출하일·수량), INV `inventory_balance`(남은 위치·수량).
6. 응답 요약: 영향 LOT 수(상태별), 재고에 남은 LOT, 공정 중 LOT, 출하된 LOT과 고객 목록.

**일괄 보류**: 화면에서 결과 LOT을 선택(기본: 종료 상태가 아닌 모든 LOT) → LOT-F04 `hold(lotIds, reason, source=TRACE, traceRef)`. 출하된 LOT은 보류 대신 고객 목록으로 내보낸다(엑셀, IF-F02).

> 보강 조회는 다른 파트 테이블을 **읽기만** 한다(기준 문서 §2.2). 성능 목표: 10단계·1,000건 이하 3초 이내(§12).

### LOT-F08 LOT 이력 조회

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-LOT-01(상세 타임라인), T-LOT-01(스캔 조회), `GET /api/v1/lot/lots/{id}/history` |
| 권한 | `LOT_VIEW` |
| 입력 | `lotId` 또는 `lotNo`, `from?`, `to?`, `kinds?[]` |
| 출력 | 시간순 이벤트 목록 `{at, kind, title, qtyDelta?, statusFrom?, statusTo?, refDoc{type,id,no}, by}` |

- kind와 출처: STATUS(`lot_status_history`, 상태·단계·사유), GENEALOGY(`lot_genealogy`, 상대 LOT·취소 여부), LABEL(`lot_label_print`), STOCK(INV `inventory_txn` 읽기, 위치·수량 증감), PROCESS(PRD `wip_op_record` 읽기, 설비·작업자), QC(QC `inspection_request` 읽기, 판정).

- 기본 LOT은 STOCK 이력이 매우 많으므로 기간 입력을 필수로 한다(최대 31일).

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-LOT-01 | `lot_no`는 (테넌트, 사이트) 안에서 유일하다 | DB 제약 |
| BR-LOT-02 | LOT의 품목, `lot_class`, `lot_no`, `origin`은 생성 후 바꿀 수 없다 | 코어 강제 (LOT-E030) |
| BR-LOT-03 | AVAILABLE LOT만 투입·출하·병합할 수 있다 (PRD·INV는 `LotQuery.assertUsable` 사용) | 코어 강제 |
| BR-LOT-04 | 보류 해제는 사유와 권한이 필요하고 감사로그를 남긴다 | 코어 강제 |
| BR-LOT-05 | 유효기간이 지난 LOT은 투입·출하·병합할 수 없다 | 기본 강제, `lot.expired_lot_policy=WARN`으로 경고 전환 |
| BR-LOT-06 | 검사 판정(QC)으로 걸린 보류는 LOT-F04로 해제할 수 없고 QC 처리(특채·재검사)로만 푼다 | 코어 강제 |
| BR-LOT-07 | 상태 변경은 `LotStateMachine`만 한다. 모든 변경은 상태 이력과 `LotStatusChanged`를 남긴다 | 코어 강제 |
| BR-LOT-08 | STOCK LOT의 `qty`는 INV 잔량 합계와 같다. `qty`는 INV만 `adjustQty`로 바꾼다 | 코어 강제 + INV 정합성 배치 |
| BR-LOT-09 | 병합 LOT의 유효기간·제조일은 원 LOT 중 가장 이른 날짜 | 코어 강제 |
| BR-LOT-10 | 분할 LOT은 원 LOT의 공급사·공급사 LOT·제조일·유효기간·작업지시·검사 판정·확장 속성을 상속한다 | 코어 강제 |
| BR-LOT-11 | 생산 LOT 유효기간 = min(투입 자재 중 가장 이른 유효기간, 생산입고일 + 품목 유통기한). `toStock`에서 계산 | 설정(`lot.expiry_inherit`, 기본 적용) |
| BR-LOT-12 | 역분개로 잔량이 되살아나면 종료 상태에서 직전 상태로 복귀한다(`reopen`) | 코어 강제 |
| BR-LOT-13 | 분할 합계는 원 LOT 잔량보다 작아야 한다. 전량 분할 불가 | 코어 강제 |
| BR-LOT-14 | 계보는 삭제하지 않는다. 취소는 `reversed` 표시 | 코어 강제 (DB 트리거) |
| BR-LOT-15 | 계보에서 자기 자신·순환 연결을 만들 수 없다 | 코어 강제 (LOT-E028) |
| BR-LOT-16 | 라벨 재발행은 사유를 기록한다 | 코어 강제 |
| BR-LOT-17 | 기본 LOT은 품목·사이트당 하나, 종료되지 않으며 분할·병합·라벨 발행 불가 | DB 제약 + 코어 강제 |
| BR-LOT-18 | LOT 미관리 품목에는 수입·최종검사를 걸지 않는다(검사가 필요하면 LOT 관리 품목으로 설정) | MD 검증 |
| BR-LOT-19 | PROCESS 단계 LOT의 상태는 AVAILABLE·ON_HOLD만 가진다 | DB 제약 |
| BR-LOT-20 | 같은 LOT이 여러 로케이션에 나뉘어 있을 수 있다(D-TRC-06). 위치가 바뀌어도 번호를 유지한다 | 설계 규칙 |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `lot.auto_label_on_create` | SITE | true | 새 LOT 생성(입고·공정 LOT·분할·병합) 시 라벨 출력 요청 자동 생성 |
| `lot.split_numbering` | TENANT | PARENT_SUFFIX | 분할 번호: PARENT_SUFFIX(`부모-nn`) / INDEPENDENT(일반 번호) |
| `lot.expired_lot_policy` | SITE | BLOCK | 유효기간 경과 LOT 사용: BLOCK / WARN |
| `lot.expiry_inherit` | ITEM_SITE | true | 생산 LOT 유효기간을 투입 자재에서 상속(BR-LOT-11) |
| `lot.supplier_lot_required` | ITEM_SITE | false | 입고 LOT에 공급사 LOT 번호 필수 |
| `lot.merge_same_location_only` | SITE | true | STOCK 병합은 같은 로케이션 LOT만 |
| `lot.trace_max_depth` | TENANT | 30 | 추적 최대 깊이 |
| `lot.trace_max_rows` | TENANT | 5000 | 추적 결과 최대 행 수(넘으면 잘라서 경고) |
| `lot.label_default_lang` | SITE | (사이트 기본 언어) | 라벨 출력 언어 |
| `lot.manual_lot_no_entry` | SITE | false | 단말에서 LOT 번호 손입력 허용 (허용 시에도 권한 `LOT_MANUAL_ENTRY`) |

> 품목별 LOT 정책(`lot_controlled`, `lot_gen_rule`, `lot_size`, `expiry_required`, `shelf_life_days`, `qc_on_receipt`, `qc_on_final`)은 MD `item_site` 컬럼이다. 공정 LOT 생성 시점(`prd.wip_lot_create_on`)은 PRD 설정이다.

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `LOT_VIEW` | LOT 조회·이력 | 전체 역할 |
| `LOT_LABEL_PRINT` | 라벨 최초 발행 | WAREHOUSE, OPERATOR, LEADER, QC |
| `LOT_LABEL_REPRINT` | 라벨 재발행 | WAREHOUSE, LEADER, QC |
| `LOT_HOLD` | 보류 지정 | LEADER, QC, QC_MGR |
| `LOT_HOLD_RELEASE` | 보류 해제 | QC, QC_MGR |
| `LOT_SPLIT` | 분할 | WAREHOUSE, LEADER, QC |
| `LOT_MERGE` | 병합 | WAREHOUSE, QC_MGR |
| `LOT_TRACE` | 추적 조회 | QC, QC_MGR, PLANNER, TENANT_ADMIN |
| `LOT_TRACE_HOLD` | 추적 결과 일괄 보류 | QC_MGR |
| `LOT_MANUAL_ENTRY` | 단말에서 LOT 번호 손입력 | LEADER |

TENANT_ADMIN은 모든 LOT 권한을 가진다.

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-LOT-01 | LOT 조회·상세 | 전체 | 조건(품목, LOT·공급사 LOT 번호, 상태, 단계, 기간, 유효기간 임박). 상세: 속성, 위치별 잔량(INV), 타임라인(F08), 계보 미니 트리, 라벨 이력 |
| W-LOT-02 | LOT 추적 | 품질 | LOT·공급사 LOT 입력, 방향·깊이 선택, 트리/표 전환, 공정·검사·출하 보강 열, 상태별 요약, **선택 LOT 일괄 보류**, 엑셀 내보내기 |
| W-LOT-03 | 보류·해제 관리 | 품질 | 보류 LOT 목록(출처·사유·기간), 다건 보류·해제, 사유 입력, QC 보류는 해제 버튼 비활성 |
| W-LOT-04 | 분할·병합 | 창고, 품질 | 분할: 원 LOT 스캔, 수량 행 추가, 위치 선택, 자식 보류 여부. 병합: LOT 목록 스캔, 호환 검사 결과 표시 |
| W-LOT-05 | 라벨 발행 이력·재발행 | 창고, 품질 | 발행 이력(상태, 프린터, 실패 메시지), 재발행(사유 필수), 실패 재시도 |
| T-LOT-01 | LOT 스캔 조회 | 현장 | 스캔 → 품목·수량·상태·위치·유효기간 큰 글씨, 보류 지정 버튼(권한 시) |
| T-LOT-02 | 라벨 재발행 | 현장 | 스캔 → 사유 선택 → 출력. 가까운 프린터 기본 선택 |
| T-LOT-03 | 분할 | 현장 | 스캔 → 분할 수량 입력 → 자식 라벨 즉시 출력 |

---

## 11. API

| 메서드 | 경로 | 기능 ID | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| GET | `/api/v1/lot/lots` | F08 | itemId, lotNo, supplierLotNo, status, stage, isDefault, expiryBefore, page, size | items[{id, lotNo, itemCode, status, stage, qty, expiryDate}] |
| GET | `/api/v1/lot/lots/{id}` | F08 | – | lot 전체 속성, version |
| GET | `/api/v1/lot/lots/by-no/{lotNo}` | F08 | (X-Site-Id) | lot (스캔용, 1초 이내) |
| GET | `/api/v1/lot/lots/{id}/history` | F08 | from, to, kinds | items[{at, kind, title, refDoc}] |
| POST | `/api/v1/lot/lots/label-prints` | F02 | client_request_id, lotIds, labelType, templateCode, printerId, copies, lang, reasonCode | printIds, status |
| POST | `/api/v1/lot/lots/label-prints/{printId}/retry` | F02 | client_request_id | printId, status |
| GET | `/api/v1/lot/lots/{id}/label-prints` | F02 | – | items[{printedAt, isReprint, reasonCode, status}] |
| POST | `/api/v1/lot/lots/hold` | F04 | client_request_id, lotIds, reasonCode, memo, source, traceRef | results[{lotId, result, code}] |
| POST | `/api/v1/lot/lots/release` | F04 | client_request_id, lotIds, reasonCode, memo | results[] |
| POST | `/api/v1/lot/lots/{id}/split` | F05 | client_request_id, parts[{qty{value,unit}, qty2, locationId, status}], reasonCode, printLabel | children[{id, lotNo, qty}], parentQty |
| POST | `/api/v1/lot/lots/merge` | F06 | client_request_id, lotIds, reasonCode, targetLocationId, printLabel | lot{id, lotNo, qty, expiryDate} |
| GET | `/api/v1/lot/lots/{id}/trace` | F07 | direction, depth, includeReversed | nodes[], enrich{ops, inspections, shipments}, summary, truncated |
| GET | `/api/v1/lot/trace/start-candidates` | F07 | lotNo 또는 supplierLotNo | items[{lotId, lotNo, itemCode}] |

내부 서비스 (다른 파트가 호출, 기준 문서 §2.2 방향 준수):

| 서비스.메서드 | 호출 파트 | 설명 |
|---|---|---|
| `LotService.create(cmd)` | INV, PRD | LOT-F01 |
| `LotService.getOrCreateDefault(itemId, siteId)` | INV, PRD | 기본 LOT |
| `LotService.applyQcResult(lotId, judgement, ref)` | QC | LOT-F03 |
| `LotService.hold(lotIds, reason)` / `release(lotIds, reason)` | QC, PRD | LOT-F04 |
| `LotService.split(lotId, parts, reason)` / `merge(lotIds, reason)` | PRD, QC | LOT-F05·F06 |
| `LotService.link(parentLotId, childLotId, relType, qty, ref)` | PRD | 계보 기록 (CONSUME/TRANSFORM) |
| `LotService.reverseLinks(refDocType, refDocId)` | PRD | 실적 취소 시 계보 `reversed` 표시 |
| `LotService.toStock(lotId, receiptRef)` | PRD | PROCESS → STOCK, 최종검사 대상이면 PENDING_QC, 유효기간 계산(BR-LOT-11) |
| `LotService.toProcess(lotId, woOpId, ref)` | PRD | 생산입고 취소 전용(STOCK → PROCESS) |
| `LotService.moveToOperation(lotId, woOpId, processQty)` | PRD | 현재 공정 변경, op_state = QUEUED, qty = 다음 공정 투입 가능 수량 |
| `LotService.setOpState(lotId, opState)` | PRD | QUEUED ↔ RUNNING. ON_HOLD면 RUNNING 불가(LOT-E009) |
| `LotService.adjustQty(lotId, qtyDelta, qty2Delta, ref)` | INV | STOCK LOT 잔량 동기화 (`InventoryService.post` 안에서만) |
| `LotService.closeIfEmpty(lotId, terminalStatus)` | INV, PRD, LOT | 잔량 0이면 종료 상태 전환 |
| `LotService.reopen(lotId, ref)` | INV, PRD | 역분개로 잔량 복귀 시 직전 상태로 |
| `LotService.requestLabel(lotIds, labelType, opts)` | LOT 내부, PRD(런카드 재출력) | LOT-F02 출력 요청 기록 + `LabelPrintRequested` |
| `LotService.recordPrintResult(printId, result, message)` | IF | 라벨 출력 결과 |
| `LotService.revertSplit(childLotId, ref)` | PRD | 분할 취소: 자식 LOT 잔량을 부모로 되돌리고 자식은 종료(CONSUMED), SPLIT 계보 `reversed`. 자식이 이미 투입·출하되었으면 LOT-E010 |
| `LotService.voidUnused(lotId, reason)` | PRD | 공정 실적이 없는 QUEUED 공정 LOT 정리(확정 해제·지시 취소). 실적·계보가 있으면 LOT-E010. 종료 상태 SCRAPPED, 이력에 사유 기록 |
| `LotQuery.getByNo(siteId, lotNo)` / `assertUsable(lotId, usage)` | INV, PRD, QC | 스캔 조회, 사용 가능 검사(E001·E002·E005·E009·E022) |
| `LotQuery.labelData(lotId)` | IF | 라벨 출력 데이터: lot_no, 품목 코드·이름, 수량·단위, 제조일, 유효기간, 공급사 LOT, 작업지시 번호 |

SPI (LOT이 정의):

| 인터페이스 | 구현 | 용도 |
|---|---|---|
| `LotInventoryPort` | **INV** | `changeStockStatus(lotId, from, to, ref)`, `transferQty(fromLotId, toLotId, qty, qty2, locationId, ref)`, `balances(lotId)`. LOT 트랜잭션 안에서 호출, 내부는 `InventoryService.post` |
| `LotNumberGenerator` | 기본: PLT `NumberingService` | 번호 생성 교체 |
| `LotMergeRule` | 기본: 품목·상태·단계 동일 | 업종별 병합 호환 규칙 |
| `LotAttributeInheritance` | 기본: 유효기간만 | 생산 LOT에 자재 속성 상속(원산지 등) |

---

## 12. 이벤트

### 12.1 발행

| 이벤트 | 시점 | data 필드 |
|---|---|---|
| `LotCreated` | LOT 생성 (F01, F05·F06 자식·결과 LOT). 기본 LOT은 발행 안 함 | lotId, lotNo, itemId, lotClass, origin, stage, status, qty, unit, woId, supplierLotNo, expiryDate, originDoc |
| `LotStatusChanged` | 상태·단계 변경 | lotId, lotNo, fromStatus, toStatus, fromStage, toStage, reasonCode, holdSource, refDoc |
| `LotSplit` | 분할 완료 | parentLotId, parentLotNo, children[{lotId, lotNo, qty}], reasonCode |
| `LotMerged` | 병합 완료 | targetLotId, targetLotNo, sources[{lotId, lotNo, qty}] |
| `LabelPrintRequested` | 라벨 출력 요청 (F02, F01·F05·F06 자동) | printId, lotId, lotNo, itemId, labelType, templateCode, printerId, copies, lang, isReprint |

> `LabelPrintRequested`는 기준 문서 §8에 없는 **추가 이벤트**다. IF가 구독해 출력한다. IF는 `LotCreated`·`LotSplit`·`LotMerged`로 라벨을 출력하지 않는다(중복 출력 방지).

### 12.2 구독

- 없음. LOT은 1차에서 이벤트를 구독하지 않는다. 다른 파트가 LOT 서비스를 직접 호출한다(INV·PRD·QC → LOT, IF → LOT).

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| LOT-E001 | `lot.error.not_found` | LOT 없음 (번호·id) |
| LOT-E002 | `lot.error.not_available` | 가용(AVAILABLE) 상태가 아님 |
| LOT-E005 | `lot.error.expired` | 유효기간 경과 |
| LOT-E006 | `lot.error.qty_exceeded` | 수량 초과 (분할 합계 ≥ 잔량, 위치 잔량 부족, 종료 시 잔량 남음) |
| LOT-E009 | `lot.error.on_hold` | 보류 중인 LOT |
| LOT-E010 | `lot.error.split_not_allowed` | 분할 불가 공정·상태 |
| LOT-E011 | `lot.error.merge_incompatible` | 병합 조건 불일치 (품목·단계·공정·위치·SPI 규칙) |
| LOT-E020 | `lot.error.expiry_required` | 유효기간 필수 품목인데 값 없음 |
| LOT-E021 | `lot.error.invalid_transition` | 허용되지 않는 상태 전이 |
| LOT-E022 | `lot.error.closed` | 종료 상태(소진·출하·폐기·반품) LOT |
| LOT-E023 | `lot.error.stage_mismatch` | 단계(STOCK/PROCESS) 조건 불일치 |
| LOT-E024 | `lot.error.item_lot_policy` | 품목 LOT 정책 불일치 (LOT 미관리 품목에 LOT 생성, 관리 품목에 기본 LOT, 품목 유형과 구분 불일치) |
| LOT-E025 | `lot.error.default_lot_restricted` | 기본 LOT에 허용되지 않는 작업 (분할·병합·라벨) |
| LOT-E026 | `lot.error.reprint_reason_required` | 재발행 사유 필수 |
| LOT-E028 | `lot.error.genealogy_cycle` | 계보 자기 참조·순환 |
| LOT-E029 | `lot.warn.trace_truncated` | 추적 결과가 상한을 넘어 일부만 표시 (경고) |
| LOT-E030 | `lot.error.immutable_field` | 바꿀 수 없는 속성 변경 시도 |
| LOT-E031 | `lot.error.supplier_lot_required` | 공급사 LOT 번호 필수 |
| LOT-E032 | `lot.error.qc_hold_release` | 검사 판정 보류는 QC 처리로만 해제 가능 |
| LOT-E033 | `lot.error.location_required` | 여러 위치에 있는 LOT 분할 시 위치 지정 필요 |

> v0.1 코드 대응: E003·E004·E008·E012·E015~E019 → PRD 같은 번호, E007 → PLT-E013, E013(채번) → PLT-E020, E014 → PLT-E014. v0.1의 E003·E004·E007·E008·E012~E019 번호는 LOT에서 다시 쓰지 않는다.

---

## 14. DDL

```sql
-- =====================================================================
-- LOT 파트 DDL (MariaDB 10.11)
-- 선행: PLT(site, 공통 규칙 §14.1), MD(item, partner), UNIT(unit)
-- 뒤 순서 파트(WO, QC, IF) 참조 컬럼은 FK 없이 uuid
-- =====================================================================

CREATE TABLE lot (
    id                    uuid         PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    site_id               uuid NOT NULL,
    lot_no                varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    item_id               uuid NOT NULL,
    lot_class             varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    origin                varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    stage                 varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'STOCK',
    status                varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    op_state              varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    is_default            boolean NOT NULL DEFAULT false,
    qty                   decimal(18,6) NOT NULL DEFAULT 0,
    qty2                  decimal(18,6),
    initial_qty           decimal(18,6) NOT NULL DEFAULT 0,
    base_unit_id           uuid NOT NULL,
    qty2_unit_id           uuid,
    lot_date              date         NOT NULL,
    wo_id                 uuid,                              -- ref: work_order(id)
    current_wo_op_id      uuid,                              -- ref: wo_operation(id)
    parent_lot_id         uuid,
    supplier_id           uuid,
    supplier_lot_no       varchar(80) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    origin_doc_type       varchar(30) CHARACTER SET ascii COLLATE ascii_bin,
    origin_doc_id         uuid,
    mfg_date              date,
    expiry_date           date,
    received_at           datetime(6),
    qc_judgement          varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    last_insp_request_id  uuid,                              -- ref: inspection_request(id)
    status_before_hold    varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    hold_source           varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    hold_reason_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    held_at               datetime(6),
    closed_at             datetime(6),
    ext                   json NOT NULL DEFAULT '{}',
    created_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by            uuid NOT NULL,
    updated_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by            uuid NOT NULL,
    version               int NOT NULL DEFAULT 0,
    CONSTRAINT uq_lot_no UNIQUE (tenant_id, site_id, lot_no),
    CONSTRAINT ck_lot_class CHECK (lot_class IN ('RM','SF','FG')),
    CONSTRAINT ck_lot_origin CHECK (origin IN ('RECEIPT','PRODUCTION','SPLIT','MERGE','TRANSFORM','ADJUST','RETURN_IN','DEFAULT')),
    CONSTRAINT ck_lot_stage_val CHECK (stage IN ('STOCK','PROCESS')),
    CONSTRAINT ck_lot_status CHECK (status IN ('PENDING_QC','AVAILABLE','ON_HOLD','CONSUMED','SHIPPED','SCRAPPED','RETURNED')),
    CONSTRAINT ck_lot_op_state CHECK (op_state IS NULL OR op_state IN ('QUEUED','RUNNING')),
    CONSTRAINT ck_lot_stage_rule CHECK (
        (stage = 'STOCK' AND op_state IS NULL AND current_wo_op_id IS NULL)
     OR (stage = 'PROCESS' AND lot_class IN ('SF','FG') AND op_state IS NOT NULL
         AND current_wo_op_id IS NOT NULL AND wo_id IS NOT NULL
         AND status IN ('AVAILABLE','ON_HOLD'))
    ),
    CONSTRAINT ck_lot_qty CHECK (qty >= 0 AND initial_qty >= 0 AND (qty2 IS NULL OR qty2 >= 0)),
    CONSTRAINT ck_lot_default CHECK (
        NOT is_default OR (origin = 'DEFAULT' AND stage = 'STOCK' AND status IN ('AVAILABLE','ON_HOLD'))
    ),
    CONSTRAINT ck_lot_default_origin CHECK (origin <> 'DEFAULT' OR is_default),
    CONSTRAINT ck_lot_hold CHECK (
        (status = 'ON_HOLD' AND hold_source IS NOT NULL AND status_before_hold IS NOT NULL AND held_at IS NOT NULL)
     OR (status <> 'ON_HOLD' AND hold_source IS NULL AND status_before_hold IS NULL)
    ),
    CONSTRAINT ck_lot_hold_source CHECK (hold_source IS NULL OR hold_source IN ('MANUAL','TRACE','QC')),
    CONSTRAINT ck_lot_before_hold CHECK (status_before_hold IS NULL OR status_before_hold IN ('PENDING_QC','AVAILABLE')),
    CONSTRAINT ck_lot_closed CHECK (
        (status IN ('CONSUMED','SHIPPED','SCRAPPED','RETURNED')) = (closed_at IS NOT NULL)
    ),
    CONSTRAINT ck_lot_qc_judgement CHECK (qc_judgement IS NULL OR qc_judgement IN ('PASS','FAIL','CONDITIONAL','CONCESSION')),
    CONSTRAINT ck_lot_dates CHECK (expiry_date IS NULL OR mfg_date IS NULL OR expiry_date >= mfg_date),
    CONSTRAINT ck_lot_split_parent CHECK (origin <> 'SPLIT' OR parent_lot_id IS NOT NULL),
    CONSTRAINT fk_lot_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_lot_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_lot_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_lot_qty2_unit_id FOREIGN KEY (qty2_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_lot_parent_lot_id FOREIGN KEY (parent_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_lot_supplier_id FOREIGN KEY (supplier_id) REFERENCES partner(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE lot
    ADD COLUMN uk_lot_default varchar(111) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_default, CONCAT_WS('|', tenant_id, site_id, item_id), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_lot_default (uk_lot_default);
CREATE INDEX ix_lot_item_status ON lot (tenant_id, site_id, item_id, status);
CREATE INDEX ix_lot_wo ON lot (tenant_id, wo_id);
CREATE INDEX ix_lot_process ON lot (tenant_id, site_id, current_wo_op_id);
CREATE INDEX ix_lot_supplier_lot ON lot (tenant_id, supplier_lot_no);
CREATE INDEX ix_lot_expiry ON lot (tenant_id, site_id, item_id, expiry_date);
CREATE INDEX ix_lot_on_hold ON lot (tenant_id, site_id, held_at);
CREATE INDEX ix_lot_parent ON lot (parent_lot_id);
CREATE INDEX ix_lot_origin_doc ON lot (tenant_id, origin_doc_type, origin_doc_id);
CREATE INDEX ix_lot_lot_no ON lot (tenant_id, lot_no);

-- LOT 상태 이력 (불변)
CREATE TABLE lot_status_history (
    id            uuid         PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    site_id       uuid NOT NULL,
    lot_id        uuid NOT NULL,
    from_status   varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    to_status     varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    from_stage    varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    to_stage      varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    hold_source   varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    reason_code   varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    memo          text,
    ref_doc_type  varchar(30) CHARACTER SET ascii COLLATE ascii_bin,            -- INSPECTION_REQUEST / QC_DISPOSITION / HOLD / TRACE_HOLD / LOT_SPLIT / LOT_MERGE / WIP_OP_RECORD / INV_TXN ...
    ref_doc_id    uuid,
    ref_doc_no    varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    created_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by    uuid NOT NULL,
    CONSTRAINT ck_lsh_to_status CHECK (to_status IN ('PENDING_QC','AVAILABLE','ON_HOLD','CONSUMED','SHIPPED','SCRAPPED','RETURNED')),
    CONSTRAINT ck_lsh_from_status CHECK (from_status IS NULL OR from_status IN ('PENDING_QC','AVAILABLE','ON_HOLD','CONSUMED','SHIPPED','SCRAPPED','RETURNED')),
    CONSTRAINT ck_lsh_stage CHECK ((from_stage IS NULL OR from_stage IN ('STOCK','PROCESS')) AND (to_stage IS NULL OR to_stage IN ('STOCK','PROCESS'))),
    CONSTRAINT fk_lot_status_history_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_lsh_lot ON lot_status_history (lot_id, created_at);
CREATE INDEX ix_lsh_ref ON lot_status_history (tenant_id, ref_doc_type, ref_doc_id);

-- 계보 (불변, reversed 표시만 허용)
CREATE TABLE lot_genealogy (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid NOT NULL,
    parent_lot_id    uuid NOT NULL,
    child_lot_id     uuid NOT NULL,
    rel_type         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    qty              decimal(18,6) NOT NULL,     -- 부모 LOT 기준 단위의 사용 수량
    qty2             decimal(18,6),
    ref_doc_type     varchar(30) CHARACTER SET ascii COLLATE ascii_bin,               -- MATERIAL_CONSUMPTION / WIP_OP_RECORD / LOT_SPLIT / LOT_MERGE ...
    ref_doc_id       uuid,
    reversed         boolean NOT NULL DEFAULT false,
    reversed_at      datetime(6),
    reversed_by      uuid,
    reversal_ref_id  uuid,                      -- 취소를 일으킨 문서 (예: 실적 취소)
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by       uuid NOT NULL,
    CONSTRAINT ck_gen_self CHECK (parent_lot_id <> child_lot_id),
    CONSTRAINT ck_gen_rel CHECK (rel_type IN ('CONSUME','TRANSFORM','SPLIT','MERGE')),
    CONSTRAINT ck_gen_qty CHECK (qty >= 0),
    CONSTRAINT ck_gen_reversed CHECK ((reversed AND reversed_at IS NOT NULL AND reversed_by IS NOT NULL)
                                   OR (NOT reversed AND reversed_at IS NULL)),
    CONSTRAINT fk_lot_genealogy_parent_lot_id FOREIGN KEY (parent_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_lot_genealogy_child_lot_id FOREIGN KEY (child_lot_id) REFERENCES lot(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_gen_parent ON lot_genealogy (parent_lot_id);
CREATE INDEX ix_gen_child ON lot_genealogy (child_lot_id);
CREATE INDEX ix_gen_ref ON lot_genealogy (tenant_id, ref_doc_type, ref_doc_id);
ALTER TABLE lot_genealogy
    ADD COLUMN uk_gen_ref varchar(185) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(ref_doc_id IS NOT NULL AND NOT reversed, CONCAT_WS('|', tenant_id, ref_doc_type, ref_doc_id, parent_lot_id, child_lot_id), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_gen_ref (uk_gen_ref);

-- 라벨 발행 이력
CREATE TABLE lot_label_print (
    id                 uuid         PRIMARY KEY,
    tenant_id          uuid NOT NULL,
    site_id            uuid NOT NULL,
    lot_id             uuid NOT NULL,
    label_type         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'LOT_LABEL',
    template_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,             -- NULL이면 IF가 품목·유형 기본 양식 선택 (ref: label_template)
    printer_id         uuid,                    -- ref: printer(id)
    lang               varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    copies             int NOT NULL DEFAULT 1,
    is_reprint         boolean NOT NULL DEFAULT false,
    reason_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    memo               text,
    request_source     varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    status             varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    attempts           int NOT NULL DEFAULT 0,
    error_message      text,
    printed_at         datetime(6),
    client_request_id  varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    CONSTRAINT ck_llp_type CHECK (label_type IN ('LOT_LABEL','RUN_CARD')),
    CONSTRAINT ck_llp_copies CHECK (copies BETWEEN 1 AND 99),
    CONSTRAINT ck_llp_source CHECK (request_source IN ('AUTO','MANUAL')),
    CONSTRAINT ck_llp_status CHECK (status IN ('REQUESTED','PRINTED','FAILED','CANCELLED')),
    CONSTRAINT ck_llp_reprint CHECK (NOT is_reprint OR reason_code IS NOT NULL),
    CONSTRAINT ck_llp_printed CHECK (status <> 'PRINTED' OR printed_at IS NOT NULL),
    CONSTRAINT fk_lot_label_print_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_llp_lot ON lot_label_print (lot_id, created_at);
CREATE INDEX ix_llp_status ON lot_label_print (tenant_id, site_id, status);
```

```sql
-- 불변 보호: 계보는 reversed 관련 컬럼만 UPDATE 허용, DELETE 금지 (상태 이력은 앱 계정에서 UPDATE·DELETE 권한 회수)

DELIMITER //
CREATE TRIGGER trg_gen_guard_update BEFORE UPDATE ON lot_genealogy FOR EACH ROW
BEGIN
    IF NEW.parent_lot_id <> OLD.parent_lot_id OR NEW.child_lot_id <> OLD.child_lot_id
       OR NEW.rel_type <> OLD.rel_type OR NEW.qty <> OLD.qty
       OR NEW.tenant_id <> OLD.tenant_id OR NEW.created_at <> OLD.created_at
       OR (OLD.reversed AND NOT NEW.reversed) THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LOT-E030 only reversal marking is allowed on lot_genealogy';
    END IF;
END//
CREATE TRIGGER trg_gen_guard_delete BEFORE DELETE ON lot_genealogy FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LOT-E030 lot_genealogy rows cannot be deleted';
END//
DELIMITER ;
```

```sql
-- 추적 프로시저 (LOT-F07). 결과 집합을 돌려준다. 테넌트 조건은 호출하는 응용 프로그램이 p_tenant_id 로 넘긴다
-- p_direction: 'BACKWARD' (자식 → 부모, 원인) / 'FORWARD' (부모 → 자식, 영향)
DELIMITER //
CREATE PROCEDURE lot_trace(IN p_tenant_id uuid, IN p_lot_id uuid, IN p_direction varchar(10), IN p_max_depth int)
BEGIN
    IF p_direction NOT IN ('BACKWARD','FORWARD') THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLT-E010 invalid trace direction';
    END IF;
    IF p_max_depth IS NULL OR p_max_depth < 1 THEN
        SET p_max_depth = 1;
    END IF;

    IF p_direction = 'BACKWARD' THEN
        WITH RECURSIVE t AS (
            SELECT 1 AS d, g.parent_lot_id AS l, g.child_lot_id AS f, g.rel_type AS r,
                   g.qty AS q, g.id AS gid, CAST(CONCAT(g.child_lot_id, ',', g.parent_lot_id) AS CHAR(2000)) AS p
            FROM lot_genealogy g
            WHERE g.tenant_id = p_tenant_id AND g.child_lot_id = p_lot_id AND NOT g.reversed
          UNION ALL
            SELECT t.d + 1, g.parent_lot_id, g.child_lot_id, g.rel_type,
                   g.qty, g.id, CONCAT(t.p, ',', g.parent_lot_id)
            FROM t
            JOIN lot_genealogy g ON g.tenant_id = p_tenant_id AND g.child_lot_id = t.l AND NOT g.reversed
            WHERE t.d < p_max_depth
              AND NOT FIND_IN_SET(g.parent_lot_id, t.p)          -- 순환 방지
        )
        SELECT t.d AS depth, t.l AS lot_id, t.f AS from_lot_id, t.r AS rel_type, t.q AS qty, t.gid AS genealogy_id, t.p AS path,
               (t.d = p_max_depth AND EXISTS (SELECT 1 FROM lot_genealogy g2
                                              WHERE g2.tenant_id = p_tenant_id AND g2.child_lot_id = t.l AND NOT g2.reversed)) AS is_leaf_cut
        FROM t
        ORDER BY t.d, t.l;
    ELSE
        WITH RECURSIVE t AS (
            SELECT 1 AS d, g.child_lot_id AS l, g.parent_lot_id AS f, g.rel_type AS r,
                   g.qty AS q, g.id AS gid, CAST(CONCAT(g.parent_lot_id, ',', g.child_lot_id) AS CHAR(2000)) AS p
            FROM lot_genealogy g
            WHERE g.tenant_id = p_tenant_id AND g.parent_lot_id = p_lot_id AND NOT g.reversed
          UNION ALL
            SELECT t.d + 1, g.child_lot_id, g.parent_lot_id, g.rel_type,
                   g.qty, g.id, CONCAT(t.p, ',', g.child_lot_id)
            FROM t
            JOIN lot_genealogy g ON g.tenant_id = p_tenant_id AND g.parent_lot_id = t.l AND NOT g.reversed
            JOIN lot fl ON fl.id = t.l AND NOT fl.is_default   -- 기본 LOT은 정방향 확장 안 함
            WHERE t.d < p_max_depth
              AND NOT FIND_IN_SET(g.child_lot_id, t.p)
        )
        SELECT t.d AS depth, t.l AS lot_id, t.f AS from_lot_id, t.r AS rel_type, t.q AS qty, t.gid AS genealogy_id, t.p AS path,
               (t.d = p_max_depth AND EXISTS (SELECT 1 FROM lot_genealogy g2
                                              WHERE g2.tenant_id = p_tenant_id AND g2.parent_lot_id = t.l AND NOT g2.reversed)) AS is_leaf_cut
        FROM t
        ORDER BY t.d, t.l;
    END IF;
END//
DELIMITER ;
```


---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-LOT-01 | INV 입고에서 `create(count=2, origin=RECEIPT)`, 품목 qc_on_receipt=true | LOT 2건 R{오늘}-0001·0002, status PENDING_QC, qty 0 → INV 전기 후 qty = 수량, `LotCreated` 2건, 라벨 요청 2건 |
| TS-LOT-02 | 입고 트랜잭션이 INV 단계에서 실패 | LOT·번호·라벨 요청 모두 롤백, 다음 번호는 건너뛰지 않음 |
| TS-LOT-03 | 유효기간 필수 품목, 유효기간·유통기한 둘 다 없음 | LOT-E020 |
| TS-LOT-04 | LOT 미관리 품목 `getOrCreateDefault` 동시 2회 | 기본 LOT 1건(`{ITEM_CODE}-DEFAULT`), 두 호출 모두 같은 id |
| TS-LOT-05 | LOT 관리 품목으로 `getOrCreateDefault` | LOT-E024 |
| TS-LOT-06 | PRD 공정 LOT 생성 (`stage=PROCESS`, FG) | P{오늘}-0001, AVAILABLE, QUEUED, qty = 계획 수량, 재고 변화 없음 |
| TS-LOT-07 | 라벨 재발행, 사유 없음 / 있음 | LOT-E026 / 요청 행 is_reprint=true, `LabelPrintRequested` |
| TS-LOT-08 | 수입검사 PASS 반영 | PENDING_QC → AVAILABLE, STS 전기(INV 포트), 상태 이력 1건 |
| TS-LOT-09 | 수입검사 FAIL 후 LOT-F04로 해제 시도 | LOT-E032 |
| TS-LOT-10 | FAIL 보류 LOT 특채(CONCESSION) 반영 | AVAILABLE, qc_judgement CONCESSION, 감사로그 1건 |
| TS-LOT-11 | PENDING_QC LOT 수동 보류 후 해제 | ON_HOLD(status_before_hold PENDING_QC) → PENDING_QC 복귀 |
| TS-LOT-12 | 보류 LOT 10건 + 종료 LOT 2건 일괄 보류 | 10건 CHANGED, 2건 SKIPPED(LOT-E022), 한 트랜잭션 |
| TS-LOT-13 | 잔량 100 LOT을 30·20으로 분할 | 자식 `{부모}-01`(30), `-02`(20), 원 LOT 50, 계보 SPLIT 2건, 속성 상속 |
| TS-LOT-14 | 잔량 100 LOT을 100으로 분할 | LOT-E006 |
| TS-LOT-15 | 두 로케이션에 나뉜 LOT을 위치 없이 분할 | LOT-E033 |
| TS-LOT-16 | 유효기간이 다른 AVAILABLE LOT 2건 병합 | 새 번호, 유효기간 = 이른 날짜, 원 LOT CONSUMED, 계보 MERGE 2건 |
| TS-LOT-17 | 3단계 계보(원자재 → 반제품 → 제품) 역추적 | depth 1 반제품, depth 2 원자재, 공급사 LOT 표시 |
| TS-LOT-18 | 계보에 순환 데이터가 있는 상태에서 추적 | 무한 반복 없이 종료, 경로 중복 없음 |
| TS-LOT-19 | 기본 LOT에서 정방향 추적 | 1단계만 표시, 더 확장하지 않음 |
| TS-LOT-20 | 실적 취소로 `reverseLinks` | 계보 reversed=true, 추적 결과에서 제외, 행은 남음 |
| TS-LOT-21 | 잔량 0이 된 AVAILABLE LOT `closeIfEmpty(CONSUMED)` 후 역분개 `reopen` | CONSUMED → AVAILABLE, closed_at NULL |
| TS-LOT-22 | PROCESS LOT ON_HOLD 상태에서 `setOpState(RUNNING)` | LOT-E009 |
| TS-LOT-23 | 다른 테넌트 LOT 조회 | 저장소 기반 클래스가 `tenant_id` 조건을 붙여 0건 |
| TS-LOT-24 | 10단계·1,000건 계보 추적 성능 | 3초 이내 |

---

## 16. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-LOT-01 | 같은 LOT이 여러 로케이션에 나뉘는 것 허용 (D-TRC-06) | INV 잔량 키, 분할 위치 지정 | 현재안: 허용 |
| OI-LOT-02 | 박스·팔레트 번호(P261203-0001-B001)로 포장 단위 추적 (D-TRC-04) | 포장 라벨, 출하 스캔, 별도 테이블 | 2차 선택 기능 |
| OI-LOT-03 | 시리얼(개체) 관리와 LOT의 관계 (LOT ⊃ 시리얼) | 3차 확장 모듈 | 보류 |
| OI-LOT-04 | 연속 공정 탱크를 LOT으로 볼지 별도 모델로 볼지 | 업종 확장 | 검토 |
| OI-LOT-05 | 추적 성능: 재귀 쿼리 vs 계보 폐포(closure) 테이블 | 대용량 고객 | 측정 후 결정 |
| OI-LOT-06 | 외주 가공 출고 → 입고 시 LOT 번호 유지 여부 | 외주 모듈(2차) | 검토 |
| OI-LOT-07 | 여러 공장이 같은 LOT 번호 공간을 쓸지(테넌트 유일) | 번호 형식에 `{SITE}` 포함 여부 | 현재안: 사이트 유일 |
| OI-LOT-08 | 기본 LOT의 정방향 추적을 기간 기준으로 제한해 보여 줄지 | 추적 화면 | 검토 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. v0.1(SPEC-LOT-001)에서 LOT 자체만 남기고 재고는 INV, 공정 실행은 PRD로 이관. 기본 LOT(`is_default`), 라벨 출력 요청 이벤트(`LabelPrintRequested`), `LotInventoryPort`, 보류 출처, 추적 함수 추가. 오류 코드 재배치 |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
