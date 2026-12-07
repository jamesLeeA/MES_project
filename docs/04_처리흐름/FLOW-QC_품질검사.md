# FLOW-QC 품질검사 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-QC |
| 버전 | v1.1 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 명세 | [SPEC-QC 품질검사 운영명세서](../05_파트명세/SPEC-QC_품질검사.md) |

> 쓰기 흐름은 공통 파이프라인(인증 → 테넌트·사이트 → 멱등성 → 단위 환산 → 검증 → 잠금 → 처리 → outbox → 커밋)을 따른다. 아래 단계 표는 QC 고유 처리만 적는다.
> 잠금 순서: 검사 의뢰 → 불합격 처리 건 → LOT(id 오름차순, LOT 서비스 안) → 재고 잔량(INV) → 채번 시퀀스.
> LOT 상태는 `LotService.applyQcResult`로만 바꾼다. 재고 변경은 `InventoryService.post` 계열(`returnToSupplier`, `scrap`)로만 한다.

---

## 1. 처리흐름 목록

| 흐름 ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-QC-01 | 검사 의뢰 자동 생성 | QC-F01 | 이벤트 구독 `MaterialReceived`, `WipOperationReported`, `ProductionReceived`. 수동 의뢰(W-QC-01, T-QC-02) |
| FLOW-QC-02 | 결과 입력과 판정 확정 | QC-F02, QC-F03 | 검사자의 결과 저장·판정 확정 (W-QC-02, T-QC-01) |
| FLOW-QC-03 | 불합격 처리 | QC-F04 | 불합격·조건부 의뢰에 대한 반품·폐기·재작업 요청, `WorkOrderCreated` 구독 |
| FLOW-QC-04 | 특채 승인 | QC-F05 | 품질 관리자가 승인함(W-QC-04)에서 승인·반려 |
| FLOW-QC-05 | 불량 집계 조회 | QC-F06 | 불량 집계 화면(W-QC-05), 엑셀 다운로드 |

---

## 2. FLOW-QC-01 검사 의뢰 자동 생성

### 목적 / 트리거 / 참여자
- **목적**: 입고·공정 실적·생산입고가 일어나면 검사 대상 LOT에 검사 의뢰를 자동으로 만든다. 사람이 잊어도 검사가 빠지지 않게 한다(BR-QC-01).
- **트리거**: 이벤트 `MaterialReceived`(INV), `WipOperationReported`(PRD), `ProductionReceived`(PRD). 수동 의뢰는 `POST /api/v1/qc/inspection-requests`.
- **참여자**:
  - 화면: W-QC-01, T-QC-02 (수동 의뢰·재검사)
  - 서비스: `QcService.createRequest`, `NumberingService.next('INSP_REQUEST')`, `LotQuery.getByNo`, `LotService.hold`, `ConfigService.get`, `OutboxService.append`
  - 테이블: `inspection_request`(쓰기), `inspection_spec`·`inspection_spec_item`·`item_site`·`wo_operation`(MD·WO 읽기), `numbering_sequence`, `outbox_event`

### 흐름도

```mermaid
flowchart TD
    A["이벤트 수신 또는 수동 의뢰"] --> B{"같은 source_event_id와 LOT 의뢰 있음?"}
    B -->|예| Z1["건너뜀 - 중복 전달"]
    B -->|아니오| C{"검사 대상 설정 켜짐?"}
    C -->|아니오| Z2["의뢰 없음 - 종료"]
    C -->|예| D{"LOT 존재 사이트 일치?"}
    D -->|아니오| E1["LOT-E001"]
    D -->|예| E{"LOT 종료 상태 또는 기본 LOT?"}
    E -->|예| E2["QC-E004"]
    E -->|아니오| F{"같은 LOT 유형 공정에 진행 중 의뢰?"}
    F -->|예| E3["QC-E005 - 자동이면 건너뜀"]
    F -->|아니오| G["검사기준 조회 - APPROVED 최신 버전"]
    G --> H{"검사기준 있음?"}
    H -->|아니오| I{"no_spec_policy"}
    I -->|BLOCK| E4["QC-E003"]
    I -->|MANUAL| J["기준 없이 생성 - 수동 판정"]
    H -->|예| J2["기준 스냅샷 복사"]
    J --> K["의뢰 번호 채번"]
    J2 --> K
    K --> L["inspection_request 저장 - REQUESTED"]
    L --> M{"공정검사 보류 설정 또는 holdLot?"}
    M -->|예| N["LotService.hold - QC_WAIT"]
    M -->|아니오| O["이벤트 기록"]
    N --> O
    O --> P["InspectionRequested 발행 후 커밋"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 이벤트 수신. 구독 이벤트별 검사 대상 조건 확인 (`item_site.qc_on_receipt`, `wo_operation.qc_required`, `item_site.qc_on_final`, 공정 실적은 `completed = true`) | QC 구독자 / `item_site`, `wo_operation` | 조건 불충족이면 의뢰 없이 종료 (오류 아님) |
| 2 | 중복 전달 확인: 같은 `source_event_id` + LOT의 의뢰가 있으면 건너뜀 | `inspection_request` (`uq_insp_source_event`) | 건너뜀, 오류 아님 |
| 3 | LOT 존재·같은 사이트 확인 | `LotQuery.getByNo` / `lot` | LOT-E001 |
| 4 | LOT이 종료 상태 아님, 기본 LOT 아님 (BR-QC-15) | `lot` | QC-E004 |
| 5 | 같은 LOT·유형·공정에 REQUESTED/IN_PROGRESS 의뢰 없음 (BR-QC-02) | `inspection_request` (`uq_insp_open`) | QC-E005 (자동 생성이면 건너뜀) |
| 6 | 검사기준 조회: 품목 × 유형의 APPROVED·활성 기준 중 최신 버전 | `inspection_spec`, `inspection_spec_item` | 없으면 `qc.no_spec_policy` BLOCK이면 QC-E003, MANUAL이면 기준 없이 진행 |
| 7 | 수동 의뢰 추가 검증: RECEIVING·FINAL은 LOT이 PENDING_QC 또는 ON_HOLD, AVAILABLE LOT 재검사는 `holdLot = true` 권장(경고) | `lot` | QC-E004 또는 409 warnings |
| 8 | 재검사면 `prevRequestId`가 JUDGED 상태인지 확인 | `inspection_request` | QC-E002 |
| 9 | 의뢰 번호 `IR{YYMMDD}-{SEQ:4}` 채번 | `NumberingService.next('INSP_REQUEST', {siteId, bizDate})` / `numbering_sequence` | 채번 실패 시 전체 롤백 |
| 10 | 샘플 수 결정: 입력값 ?? 기준 샘플 수 ?? `qc.default_sample_size`. 개수 단위 LOT 수량보다 크면 LOT 수량으로 줄임 | `ConfigService.get` | – |
| 11 | `inspection_request` INSERT: status REQUESTED, `spec_snapshot`(항목 seq·이름·측정 유형·LSL·USL·목표값·단위·필수 여부·불량 코드·허용 불량 수), `lot_qty`, `supplier_id`, `disposition_state = NOT_REQUIRED` | `inspection_request` | DB 제약 위반 시 롤백 |
| 12 | 공정검사이고 `qc.hold_wip_on_request = true`, 또는 수동 `holdLot = true`면 LOT 보류(reason QC_WAIT, MANUAL 출처) | `LotService.hold([lotId], QC_WAIT)` | LOT 오류 코드 그대로, 롤백 |
| 13 | `InspectionRequested` 이벤트 기록 | `OutboxService.append` / `outbox_event` | 롤백 |

> LOT 상태(PENDING_QC)는 LOT 생성·생산입고 때 LOT 파트가 이미 정한다. QC는 의뢰만 만든다.

### 트랜잭션·잠금
- 자동 생성은 이벤트 한 건당 한 트랜잭션이다. 입고 행에 LOT이 여러 개면 LOT마다 따로 처리하고, 한 LOT의 실패가 다른 LOT 의뢰를 막지 않는다.
- 잠금 순서: (보류가 필요하면) LOT → 채번 시퀀스 행. 중복 판단은 조건부 유일 인덱스(생성 열을 쓴 `uq_insp_open`, `uq_insp_source_event`)가 최종 보장한다.
- 구독 실패 시 발행기 재시도 규칙(PLT)을 따른다. 재시도되어도 단계 2에서 중복 생성이 막힌다.
- 수동 의뢰는 `client_request_id`로 멱등성 처리한다.

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `inspection_request` | INSERT | REQUESTED, 기준 스냅샷, 출처 문서(`receipt_line_id`, `wo_id`, `wo_op_id`, `wip_op_record_id`, `ship_order_id`), `supplier_id` |
| `numbering_sequence` | UPDATE (PLT) | INSP_REQUEST 시퀀스 증가 |
| `lot` | (LOT 서비스) | 보류가 필요할 때만 `LotService.hold`로 ON_HOLD |
| `outbox_event` | INSERT | `InspectionRequested` |

### 이벤트
- 발행: `InspectionRequested` (inspRequestId, inspNo, inspType, lotId, lotNo, itemId, sourceType, sampleSize, dueAt)
- 구독: `MaterialReceived` → RECEIVING (입고 행 LOT마다), `WipOperationReported` → IN_PROCESS, `ProductionReceived` → FINAL
- 출하 검사(SHIPPING)는 1차에서 수동 의뢰만 있다(OI-QC-05).

### 취소 (같은 기능)
- `POST /{id}/cancel`, 사유 필수. 판정 완료 의뢰는 취소할 수 없다(QC-E015).
- LOT이 PENDING_QC로 남는 취소는 같은 트랜잭션에서 대체 의뢰를 만들 때(`replaceWith`)만 허용한다(QC-E015).

---

## 3. FLOW-QC-02 결과 입력과 판정 확정

### 목적 / 트리거 / 참여자
- **목적**: 검사자가 샘플별 측정값을 입력하면 시스템이 합부를 계산해 판정을 제안하고, 검사자가 판정을 확정한다. 확정과 동시에 LOT 상태에 반영한다(BR-QC-07).
- **트리거**: 검사자의 `start`, 결과 저장(`PUT .../results`), 판정 확정(`POST .../judge`). `qc.auto_judgement_mode = AUTO_CONFIRM`이면 합격 제안 시 시스템이 확정을 이어서 실행한다.
- **참여자**:
  - 화면: W-QC-02(PC), T-QC-01(태블릿)
  - 서비스: `QcService`, `LotService.applyQcResult`, `LotService.release`, `AuditService.record`, `OutboxService.append`, `IdempotencyService.run`
  - 테이블: `inspection_request`, `inspection_result`, `inspection_result_item`, `qc_disposition`(조건부일 때), `lot`·`inventory_transaction`(LOT·INV 서비스 안)

### 흐름도

```mermaid
flowchart TD
    A["검사 시작 또는 결과 저장"] --> B{"의뢰 상태 REQUESTED 또는 IN_PROGRESS?"}
    B -->|아니오| E1["QC-E002"]
    B -->|예| C{"샘플 번호 범위 정상?"}
    C -->|아니오| E2["QC-E016"]
    C -->|예| D{"측정값 형식 정상?"}
    D -->|아니오| E3["QC-E006"]
    D -->|예| F{"version 일치?"}
    F -->|아니오| E4["PLT-E015"]
    F -->|예| G["샘플 항목 행 생성 또는 갱신 - IN_PROGRESS"]
    G --> H["항목 자동 합부 계산"]
    H --> I["샘플 합부와 의뢰 판정 제안 재계산"]
    I --> J{"AUTO_CONFIRM이고 제안 PASS?"}
    J -->|예| M
    J -->|아니오| K["검사자 판정 확정 요청"]
    K --> L{"필수 항목 입력 완료?"}
    L -->|아니오| E5["QC-E007"]
    L -->|예| L2{"제안과 다르면 사유 있음?"}
    L2 -->|아니오| E6["QC-E008"]
    L2 -->|예| L3{"CONDITIONAL이면 제안 FAIL?"}
    L3 -->|아니오| E7["QC-E009"]
    L3 -->|예| L4{"FAIL 제안을 PASS로 확정이면 OVERRIDE 권한?"}
    L4 -->|아니오| E8["PLT-E002"]
    L4 -->|예| M["의뢰 잠금 후 JUDGED 저장"]
    M --> N["LotService.applyQcResult"]
    N --> O{"PASS이고 QC_WAIT 보류 있음?"}
    O -->|예| P["LotService.release"]
    O -->|아니오| Q{"CONDITIONAL?"}
    P --> Q
    Q -->|예| R["특채 처리 건 자동 생성"]
    Q -->|아니오| S["감사로그와 이벤트 기록"]
    R --> S
    S --> T["InspectionJudged 발행 후 커밋"]
```

### 처리 단계

결과 입력 (QC-F02)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 의뢰 상태 확인. REQUESTED면 자동 시작 | `inspection_request` | QC-E002 |
| 2 | 단말에서 스캔한 LOT이 의뢰 LOT과 같은지 확인 | `lot` | QC-E017 |
| 3 | `start`: REQUESTED → IN_PROGRESS, `started_at`, 검사자 기록. 기준 스냅샷으로 샘플 1..n과 항목 행 생성(측정값 NULL). 기준 없으면 샘플 0 한 행 | `inspection_request`, `inspection_result`, `inspection_result_item` | – |
| 4 | 샘플 번호 0..sample_size 확인 | – | QC-E016 |
| 5 | 숫자 항목은 숫자 형식·소수 6자리 이하, OK/NG 항목은 `OK`·`NG`만, 불량 개수 0 이상 | – | QC-E006 |
| 6 | `version` 일치 확인 (동시 편집) | `inspection_request.version` | PLT-E015 |
| 7 | 항목 `auto_result` 계산: 숫자는 LSL ≤ 값 ≤ USL이면 PASS, OK/NG는 `OK`이고 불량 개수 ≤ 허용 불량 수이면 PASS, 값 없으면 NULL | `inspection_result_item` | – |
| 8 | 항목 `item_judgement`: 검사자가 덮어쓰면 그 값(`is_overridden = true`), 아니면 `auto_result` | `inspection_result_item` | – |
| 9 | 샘플 `result_judgement`: 필수 항목 판정이 모두 있고 하나라도 FAIL이면 FAIL, 모두 PASS면 PASS, 미입력 있으면 NULL. 샘플 `defect_qty`는 항목 불량 개수 합(같은 불량 코드는 큰 값 하나) | `inspection_result` | – |
| 10 | 의뢰 `proposed_judgement`: 모든 샘플 합부가 있을 때 FAIL 샘플 수 > `accept_count`이면 FAIL, 아니면 PASS. 미완료면 NULL | `inspection_request` | – |
| 11 | `AUTO_CONFIRM`이고 제안이 PASS면 저장 직후 판정 확정 단계 실행(불합격은 항상 사람이 확정) | `ConfigService.get('qc.auto_judgement_mode')` | – |

판정 확정 (QC-F03)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 12 | 의뢰 상태 IN_PROGRESS 확인 | `inspection_request` | QC-E002 |
| 13 | 필수 항목 모두 입력 (기준 없는 의뢰는 생략) | `inspection_result_item` | QC-E007 |
| 14 | 판정 ≠ 제안이면 사유 필수 (`qc.override_reason_required`) | – | QC-E008 |
| 15 | CONDITIONAL은 제안이 FAIL이거나 기준이 없을 때만 | – | QC-E009 |
| 16 | 제안 FAIL을 PASS로 확정하려면 `QC_JUDGE_OVERRIDE` 권한 | 권한 확인 | PLT-E002 |
| 17 | 대상 LOT이 종료 상태가 아님 | `lot` | QC-E004 |
| 18 | 의뢰 `FOR UPDATE` 잠금 후 UPDATE: JUDGED, `judgement`, `judged_by`, `judged_at`, 사유. `disposition_state`는 PASS면 NOT_REQUIRED, 그 밖은 PENDING | `inspection_request` | – |
| 19 | LOT 상태 반영. 재고 상태(STS)는 LOT이 INV 포트로 같은 트랜잭션에서 맞춤 | `LotService.applyQcResult(lotId, judgement, ref)` | LOT 오류 그대로, 전체 롤백 |
| 20 | 의뢰 때 QC가 건 대기 보류(QC_WAIT)가 있고 판정 PASS면 보류 해제 (reason QC_PASSED) | `LotService.release` | 전체 롤백 |
| 21 | CONDITIONAL이면 `qc_disposition` INSERT (CONCESSION, 수량 = LOT 현재 잔량, REQUESTED) → 승인함에 표시 | `qc_disposition` | 전체 롤백 |
| 22 | 판정 ≠ 제안이면 감사로그 (before 제안, after 판정, 사유) | `AuditService.record` | 전체 롤백 |
| 23 | `InspectionJudged` 이벤트 기록 | `OutboxService.append` | 전체 롤백 |

판정 값에 따른 LOT 반영

| 판정 | LOT 상태 변화 | 후속 |
|---|---|---|
| PASS | PENDING_QC → AVAILABLE (QC 보류면 해제) | 없음 |
| FAIL | ON_HOLD (보류 출처 QC) | FLOW-QC-03 |
| CONDITIONAL | ON_HOLD (보류 출처 QC) | 특채 처리 건 자동 생성 → FLOW-QC-04 |

### 트랜잭션·잠금
- 결과 저장은 한 번의 호출이 한 트랜잭션이다. 판정 전에는 여러 번 저장할 수 있고, 저장할 때마다 제안을 다시 계산한다.
- 판정 확정은 한 트랜잭션이다. 의뢰 `FOR UPDATE` → (LOT 서비스 안) LOT 잠금 → 재고 잔량 잠금 순서다. LOT 반영이 실패하면 의뢰 상태 변경도 롤백한다(BR-QC-07).
- 판정 후에는 결과·판정을 바꾸지 않는다. 틀렸으면 재검사 의뢰(source REINSPECT)로 바로잡는다(BR-QC-08, QC-E002).
- 동시 편집은 `version`으로 막는다(PLT-E015). 멱등성은 `client_request_id`로 처리한다.

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `inspection_request` | UPDATE | IN_PROGRESS(`started_at`), 제안 판정, JUDGED(`judgement`, `judged_by`, `judged_at`, `disposition_state`) |
| `inspection_result` | INSERT·UPDATE | 샘플별 `result_judgement`, `defect_qty`, `inspected_at` |
| `inspection_result_item` | INSERT·UPDATE | 측정값(숫자 그대로), 규격 스냅샷, `auto_result`, `item_judgement`, `is_overridden` |
| `qc_disposition` | INSERT | CONDITIONAL일 때 CONCESSION 건 |
| `lot` · `lot_status_history` | UPDATE · INSERT (LOT 서비스) | 판정 반영, `qc_judgement` |
| `inventory_transaction` | INSERT (INV 서비스) | 재고 상태 전환(STS) |
| `audit_log` | INSERT | 판정이 제안과 다를 때 |
| `outbox_event` | INSERT | `InspectionJudged`, (LOT) `LotStatusChanged` |

### 이벤트
- 발행: `InspectionJudged` (inspRequestId, inspNo, inspType, lotId, lotNo, itemId, judgement, proposedJudgement, judgedAt, defectQty, failedItems, supplierId)
- 함께 발행: `LotStatusChanged` (LOT 파트)
- 결과 저장 단계에서는 이벤트를 발행하지 않는다.

---

## 4. FLOW-QC-03 불합격 처리

### 목적 / 트리거 / 참여자
- **목적**: FAIL·CONDITIONAL로 보류된 LOT의 처리 방법(반품·폐기·재작업·특채 요청)을 정하고 실행한다. 일부 수량만 처리하면 LOT을 먼저 분할한다(BR-QC-10).
- **트리거**: W-QC-03의 처리 등록(`POST /api/v1/qc/dispositions`)과 확정(`POST /{id}/confirm`). 재작업 완료 연결은 이벤트 `WorkOrderCreated` 구독.
- **참여자**:
  - 화면: W-QC-03
  - 서비스: `QcService`, `LotService.split`, `InventoryService.returnToSupplier`, `InventoryService.scrap`, `LotService.closeIfEmpty`(INV 안), `OutboxService.append`
  - 테이블: `qc_disposition`, `inspection_request`, `lot`, `inventory_adjustment`(INV 소유), `work_order`(WO 소유, 읽기·연결)

### 흐름도

```mermaid
flowchart TD
    A["처리 등록 - 유형 수량 사유"] --> B{"의뢰 JUDGED이고 FAIL 또는 CONDITIONAL?"}
    B -->|아니오| E1["QC-E012"]
    B -->|예| C{"LOT 종료 아님 ON_HOLD?"}
    C -->|아니오| E2["QC-E004"]
    C -->|예| D{"처리 수량 합계 LOT 수량 이내?"}
    D -->|아니오| E3["QC-E010"]
    D -->|예| F{"유형 허용? RETURN 입고 LOT과 공급사, REWORK SF FG"}
    F -->|아니오| E4["QC-E011"]
    F -->|예| G{"다중 로케이션 부분 처리에 locationId?"}
    G -->|아니오| E5["LOT-E033"]
    G -->|예| H["qc_disposition 등록 - REQUESTED"]
    H --> I["처리 확정 요청 - QC_MGR"]
    I --> J{"처리 건 REQUESTED이고 특채 아님?"}
    J -->|아니오| E6["QC-E014"]
    J -->|예| K{"처리 수량 LOT 잔량보다 적음?"}
    K -->|예| L["LotService.split - 자식 LOT이 대상"]
    K -->|아니오| M["원 LOT이 대상"]
    L --> N{"유형"}
    M --> N
    N -->|RETURN| O["InventoryService.returnToSupplier"]
    N -->|SCRAP| P["InventoryService.scrap"]
    N -->|REWORK| Q["상태 APPROVED - LOT 보류 유지"]
    O --> R["조정 문서 id 저장 - COMPLETED"]
    P --> R
    Q --> S["QcDispositionDecided 발행"]
    R --> S
    S --> T["의뢰 disposition_state 재계산 후 커밋"]
```

### 처리 단계

등록

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 의뢰가 JUDGED이고 판정이 FAIL 또는 CONDITIONAL | `inspection_request` | QC-E012 |
| 2 | 대상 LOT이 종료 상태 아님, 상태 ON_HOLD | `lot` | QC-E004 |
| 3 | 수량 > 0. (진행 중·완료 처리 건 수량 + 새 수량) ≤ 의뢰 LOT 현재 잔량 + 이미 분할된 처리 건 수량 (BR-QC-13) | `qc_disposition`, `lot` | QC-E010 |
| 4 | RETURN은 LOT origin이 RECEIPT이고 공급사(입력 또는 LOT의 공급사) 있음 | `lot` | QC-E011 |
| 5 | REWORK는 LOT 구분이 SF/FG (BR-QC-11) | `lot` | QC-E011 |
| 6 | 여러 로케이션에 있는 LOT의 부분 처리는 `locationId` 필수 | `lot` | LOT-E033 |
| 7 | `confirmNow = true`면 확정 권한 필요. `qc.disposition_confirm_required = false`면 등록 권한으로 확정 가능 | 권한 확인 | PLT-E002 |
| 8 | `qc_disposition` INSERT (REQUESTED, `disp_seq`, `disp_no = {insp_no}-D{seq}`, `lot_id`·`source_lot_id` = 의뢰 LOT). 의뢰 `disposition_state` 갱신. `confirmNow`면 이어서 확정 | `qc_disposition`, `inspection_request` | 롤백 |

확정 (처리 건마다 한 트랜잭션)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 9 | 처리 건 `FOR UPDATE`, status REQUESTED 확인 | `qc_disposition` | QC-E014 |
| 10 | CONCESSION은 확정 대상이 아님 (FLOW-QC-04로) | – | QC-E014 |
| 11 | 부분 수량이면 LOT 분할: 처리 수량 < 대상 LOT 잔량이면 자식 LOT(ON_HOLD, 보류 출처 QC, 판정 상속)을 만들고 `lot_id`를 자식으로 바꿈. 전량이면 원 LOT 그대로 | `LotService.split(lotId, parts, QC_DISPOSITION)` | LOT 오류 그대로, 롤백 |
| 12 | RETURN: 반품 재고 처리 후 `inv_adjustment_id` 저장, COMPLETED. 잔량이 0이면 INV가 LOT RETURNED로 닫음 | `InventoryService.returnToSupplier` → `LotService.closeIfEmpty(RETURNED)` | INV 오류(예: 잔량 부족) 시 분할 포함 전체 롤백 |
| 13 | SCRAP: 폐기 재고 처리 후 `inv_adjustment_id` 저장, COMPLETED. LOT SCRAPPED | `InventoryService.scrap` | 위와 같음 |
| 14 | REWORK: status APPROVED. LOT은 ON_HOLD 유지 | `qc_disposition` | – |
| 15 | `approved_by`, `approved_at` 기록, `QcDispositionDecided` 이벤트 기록 | `OutboxService.append` | 롤백 |
| 16 | 의뢰 `disposition_state` 재계산: 처리 완료 수량 = 판정 시 LOT 수량이면 DONE, 일부면 PARTIAL | `inspection_request` | 롤백 |

재작업 연결 (이벤트 구독)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 17 | WO가 `QcDispositionDecided`(REWORK)를 받아 재작업 작업지시를 만들고 `WorkOrderCreated`(`data.sourceRef = {type: QC_DISPOSITION, id}`)를 발행 | WO | WO 쪽 오류는 WO 문서 따름 |
| 18 | QC가 `WorkOrderCreated`를 구독해 `sourceRef.type = QC_DISPOSITION`이면 `rework_wo_id` 저장, status COMPLETED | `qc_disposition` | 구독 재시도 (eventId로 중복 제거) |

반려·취소

| 처리 | 설명 |
|---|---|
| 반려 | `POST /{id}/reject` (QC_MGR, 사유 필수). status REJECTED, LOT은 ON_HOLD로 남고 다른 처리를 다시 등록한다 |
| 취소 | `POST /{id}/cancel` (등록자·QC_MGR). status CANCELLED, LOT은 ON_HOLD로 남는다 |

### 트랜잭션·잠금
- 등록은 한 트랜잭션, 확정은 처리 건마다 한 트랜잭션이다. 같은 의뢰의 여러 건은 서로 다른 트랜잭션이므로 일부만 완료될 수 있다(PARTIAL).
- 잠금 순서: 처리 건 → LOT(id 오름차순, `split` 안) → 재고 잔량(INV) → 채번 시퀀스(자식 LOT 번호).
- 분할, INV 반품·폐기, 처리 건 상태 변경은 같은 트랜잭션이다. INV 오류가 나면 분할까지 모두 롤백한다(TS-QC-27).
- 반품·폐기는 INV를 직접 호출하고(같은 트랜잭션), 재작업은 이벤트로 WO에 넘긴다(P-07).
- 재작업 지정 LOT은 ON_HOLD 상태로 투입된다(PRD 규칙: 재작업 지시에 지정된 LOT은 보류여도 투입 허용). 재작업 후 생산 LOT은 다시 검사 의뢰된다(FLOW-QC-01).

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `qc_disposition` | INSERT·UPDATE | REQUESTED → COMPLETED / APPROVED / REJECTED / CANCELLED, `lot_id`(분할 시 자식), `inv_adjustment_id`, `rework_wo_id`, `approved_by` |
| `inspection_request` | UPDATE | `disposition_state` (PENDING / PARTIAL / DONE) |
| `lot` · `lot_genealogy` · `lot_status_history` | INSERT·UPDATE (LOT 서비스) | 분할 자식 LOT, SPLIT 계보, 반품·폐기 종료 상태 |
| `inventory_adjustment` · `inventory_transaction` | INSERT (INV 서비스) | 반품·폐기 조정 문서와 재고 트랜잭션 |
| `outbox_event` | INSERT | `QcDispositionDecided` (건마다) |

### 이벤트
- 발행: `QcDispositionDecided` (dispositionId, dispNo, inspRequestId, disposition, lotId, lotNo, itemId, qty, unit, reasonCode, invAdjustmentId, concessionCondition)
- 함께 발행: (LOT) `LotSplit`, `LotStatusChanged`, (INV) `InventoryAdjusted`
- 구독: `WorkOrderCreated` (WO) — 재작업 처리 건 연결

### 시퀀스 다이어그램 (부분 수량 반품 확정)

```mermaid
sequenceDiagram
    participant U as W-QC-03 품질 관리자
    participant Q as QcService
    participant L as LotService
    participant I as InventoryService
    participant O as OutboxService
    U->>Q: 처리 확정 요청 (disposition id, version)
    Q->>Q: 처리 건 FOR UPDATE, 상태 REQUESTED 확인
    Q->>L: split(lotId, parts, QC_DISPOSITION)
    L-->>Q: 자식 LOT (ON_HOLD, 출처 QC)
    Q->>I: returnToSupplier(자식 LOT, 수량, 공급사, ref)
    I->>L: closeIfEmpty(RETURNED)
    I-->>Q: adjustmentId
    Q->>Q: status COMPLETED, inv_adjustment_id 저장
    Q->>Q: disposition_state 재계산 (PARTIAL 또는 DONE)
    Q->>O: append(QcDispositionDecided)
    Q-->>U: status, targetLotNo, invAdjustmentId
```

---

## 5. FLOW-QC-04 특채 승인

### 목적 / 트리거 / 참여자
- **목적**: 불합격·조건부 LOT을 조건을 붙여 사용하도록 품질 관리자가 승인하고, LOT을 가용 상태로 전환한다(BR-QC-12).
- **트리거**: W-QC-04 승인함에서 승인(`POST /api/v1/qc/dispositions/{id}/approve`) 또는 반려(`/reject`). 특채 건은 조건부 판정 시 자동 생성되거나 QC-F04에서 등록한다.
- **참여자**:
  - 화면: W-QC-04
  - 서비스: `QcService`, `LotService.split`(부분 수량), `LotService.applyQcResult(CONCESSION)`, `AuditService.record`, `OutboxService.append`
  - 테이블: `qc_disposition`, `inspection_request`, `lot`

### 흐름도

```mermaid
flowchart TD
    A["승인함에서 특채 건 선택"] --> B{"CONCESSION이고 REQUESTED?"}
    B -->|아니오| E1["QC-E014"]
    B -->|예| C{"승인자가 등록자 판정자와 다름?"}
    C -->|아니오| C2{"concession_self_approval 허용?"}
    C2 -->|아니오| E2["QC-E013"]
    C2 -->|예| D
    C -->|예| D{"승인 또는 반려?"}
    D -->|반려| R["status REJECTED - 사유 기록"]
    D -->|승인| F{"사용 조건 입력?"}
    F -->|아니오| E3["PLT-E011"]
    F -->|예| G{"LOT ON_HOLD이고 FAIL 또는 CONDITIONAL?"}
    G -->|아니오| E4["QC-E004"]
    G -->|예| H{"부분 수량?"}
    H -->|예| I["LotService.split - 자식 LOT 대상"]
    H -->|아니오| J["원 LOT 대상"]
    I --> K["applyQcResult CONCESSION - LOT AVAILABLE"]
    J --> K
    K --> L["status COMPLETED - 조건 승인자 기록"]
    L --> M["감사로그 기록"]
    M --> N["QcDispositionDecided 와 LotStatusChanged 발행"]
    R --> N2["LOT ON_HOLD 유지 - 새 처리 등록 가능"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 처리 건이 CONCESSION이고 REQUESTED인지 확인 | `qc_disposition` | QC-E014 |
| 2 | 승인자 ≠ 등록자(판정자). `qc.concession_self_approval = false`일 때 검사 | `qc_disposition.requested_by`, `inspection_request.judged_by` | QC-E013 |
| 3 | 승인 시 `concessionCondition`(사용처·기간·고객 승인 번호 등) 필수 | – | PLT-E011 |
| 4 | 대상 LOT이 ON_HOLD이고 판정이 FAIL 또는 CONDITIONAL | `lot`, `inspection_request` | QC-E004 |
| 5 | 처리 건 `FOR UPDATE` 잠금 | `qc_disposition` | – |
| 6 | 부분 수량이면 FLOW-QC-03의 분할과 같이 자식 LOT을 만들고 대상으로 삼음 | `LotService.split` | LOT 오류, 롤백 |
| 7 | LOT 가용 전환: LOT AVAILABLE, `qc_judgement = CONCESSION`, LOT 쪽 감사로그 | `LotService.applyQcResult(targetLotId, CONCESSION, ref)` | LOT 오류, 롤백 |
| 8 | 처리 건 UPDATE: COMPLETED, `approved_by`, `approved_at`, `concession_condition` | `qc_disposition` | – |
| 9 | 감사로그 (qc_disposition, 승인) | `AuditService.record` | 롤백 |
| 10 | `LotStatusChanged`(LOT), `QcDispositionDecided` 기록 | `OutboxService.append` | 롤백 |
| 11 | 반려: status REJECTED, `rejected_reason` 필수, LOT ON_HOLD 유지 | `qc_disposition` | – |

### 트랜잭션·잠금
- 승인·반려는 처리 건 한 개당 한 트랜잭션이다. 처리 건 `FOR UPDATE` → LOT(`split`·`applyQcResult` 안) → 재고 잔량 순서다.
- LOT 반영과 처리 건 완료는 같은 트랜잭션이다. LOT 반영 실패 시 처리 건은 REQUESTED로 남는다.
- 동시에 두 승인자가 같은 건을 처리해도 `version`과 `FOR UPDATE`로 한 명만 성공한다(나머지 QC-E014 또는 PLT-E015).
- 분할 시 승인되지 않은 나머지 수량은 원 LOT에 남아 ON_HOLD를 유지한다(TS-QC-16).

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `qc_disposition` | UPDATE | COMPLETED / REJECTED, `concession_condition`, `approved_by`, `approved_at`, `completed_at`, `rejected_reason`, 분할 시 `lot_id` |
| `inspection_request` | UPDATE | `disposition_state` 재계산 |
| `lot` · `lot_status_history` · `lot_genealogy` | UPDATE · INSERT (LOT 서비스) | AVAILABLE, `qc_judgement = CONCESSION`, 분할 계보 |
| `inventory_transaction` | INSERT (INV 서비스) | 재고 상태 전환(STS) |
| `audit_log` | INSERT | 특채 승인 |
| `outbox_event` | INSERT | `QcDispositionDecided`, `LotStatusChanged` |

### 이벤트
- 발행: `QcDispositionDecided` (disposition = CONCESSION, concessionCondition 포함), `LotStatusChanged` (LOT)
- 반려 시 LOT 상태가 바뀌지 않으므로 `LotStatusChanged`는 발행하지 않는다.
- 구독: 없음

---

## 6. FLOW-QC-05 불량 집계 조회

### 목적 / 트리거 / 참여자
- **목적**: 공정 불량(PRD)과 검사 결과(QC)를 합쳐 불량 유형·공정·기간·공급사별로 집계해 보여 준다. 파레토 상위 5개와 누적 비율을 함께 준다.
- **트리거**: 불량 집계 화면 W-QC-05의 조회(`GET /api/v1/qc/defect-stats`), 엑셀 다운로드(IF-F02).
- **참여자**:
  - 화면: W-QC-05
  - 서비스: QC 조회 서비스(조회 전용), `ConfigService.get('qc.defect_stats_max_days')`
  - 테이블(모두 읽기 전용): `defect_record`, `wip_op_record`(PRD), `inspection_result_item`, `inspection_result`, `inspection_request`, `qc_disposition`(QC), `defect_code`(MD)

### 흐름도

```mermaid
flowchart TD
    A["조회 조건 입력 - 기간 출처 groupBy 필터"] --> B{"QC_DEFECT_STATS 권한?"}
    B -->|아니오| E1["PLT-E002"]
    B -->|예| C{"기간이 최대 조회 일수 이내?"}
    C -->|아니오| E2["입력 오류 - PLT 공통 검증"]
    C -->|예| D["업무 일자를 사이트 현지 날짜로 UTC 범위 변환"]
    D --> E{"source"}
    E -->|PRD 또는 ALL| F["공정 불량 집계 - defect_record와 wip_op_record"]
    E -->|QC 또는 ALL| G["검사 불량 집계 - inspection_result_item"]
    F --> H["검사 불합격률 집계 - inspection_request JUDGED"]
    G --> H
    H --> I["불합격 처리 현황 - qc_disposition 유형별 수량"]
    I --> J["불량 코드 이름 결합 - MD defect_code 다국어"]
    J --> K["정렬 후 파레토 상위 5개 누적 비율 계산"]
    K --> L["응답 rows 와 pareto"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 권한 `QC_DEFECT_STATS` 확인 | 권한 확인 | PLT-E002 |
| 2 | 입력 검증: `from` ≤ `to`, 기간 ≤ `qc.defect_stats_max_days`(기본 366일), `groupBy` 허용 값 (DEFECT_CODE / OPERATION / LINE / ITEM / SUPPLIER / INSP_TYPE / DAY / WEEK / MONTH) | `ConfigService.get` | 입력 오류 (PLT 공통 검증 코드) |
| 3 | 업무 일자를 사이트 현지 날짜 기준 UTC 범위로 변환 | `site` 시간대 | – |
| 4 | 공정 불량 수량: 불량 코드·공정·라인·일자별 합계, 불량률 = 불량 / (양품 + 불량) | `defect_record` + `wip_op_record` (PRD, 읽기 전용) | – |
| 5 | 검사 불량 수량: 불량 코드·품목·유형별 `defect_count` 합계 | `inspection_result_item`, `inspection_result` | – |
| 6 | 검사 불합격률: 불합격 건수 / 판정 건수 (공급사·품목·유형별, JUDGED만) | `inspection_request` | – |
| 7 | 불합격 처리 현황: 유형별 수량 (반품·폐기·재작업·특채) | `qc_disposition` | – |
| 8 | 불량 코드 이름 결합(다국어), 정렬, 파레토 상위 5개 누적 비율 | `defect_code` (MD) | – |
| 9 | 응답 `rows[{key, keyName, defectQty, inspectedQty?, defectRate?, failCount?, inspCount?, failRate?}]` | – | – |

### 트랜잭션·잠금
- 읽기 전용 흐름이다. 읽기 트랜잭션(READ COMMITTED)만 쓰고 잠금과 쓰기는 하지 않는다.
- 다른 파트 테이블(PRD, MD)은 읽기 전용으로만 접근한다. 집계 중 값이 바뀌어도 허용한다(최종 일관성).
- 1차는 조회 시 집계한다. 대용량 대응 일별 집계 테이블은 2차에서 검토한다(OI-QC-04).
- 다른 테넌트 데이터는 RLS로 보이지 않는다(TS-QC-29).

### 생성·변경 데이터
- 없음. 조회 전용이며 어떤 테이블도 변경하지 않는다.
- 엑셀 다운로드는 IF-F02가 같은 조회 서비스를 같은 조건으로 호출한다(IF 쪽 `interface_job`만 기록).

### 이벤트
- 발행·구독 없음.

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.0.1 | 2026-12-03 | PostgreSQL 전용 표현(ON CONFLICT, set_config, RLS 등)을 MariaDB 기준(INSERT IGNORE, ON DUPLICATE KEY UPDATE, 요청 컨텍스트)으로 정정 |
| v1.1 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
