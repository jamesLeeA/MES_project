# FLOW-IF 연동·출력 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-IF |
| 버전 | v1.1 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 명세 | [SPEC-IF 연동·출력 운영명세서](../05_파트명세/SPEC-IF_연동출력.md) |

> IF는 다른 파트 테이블에 직접 쓰지 않고 **소유 파트 서비스를 호출**한다(BR-IF-01). 엑셀·ERP 수신은 화면 입력과 같은 서비스·권한·검증을 거친다(BR-IF-03).
> 외부 호출(ERP, 프린터)은 **커밋 후 구독 처리**로만 한다. 업무 트랜잭션 안에서 하지 않으며, 외부 장애는 현장 작업을 막지 않는다(BR-IF-02).
> 잠금 순서: 연동 작업·송신 레코드 행 → (소유 파트 서비스 안의 잠금은 해당 파트 규칙).

---

## 1. 처리흐름 목록

| 흐름 ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-IF-01 | 엑셀 업로드 (검증 → 저장 → 오류 파일) | IF-F01 | W-IF-01, `POST /api/v1/if/excel-imports`, 재처리 |
| FLOW-IF-02 | 엑셀 다운로드와 양식 | IF-F02 | 각 조회 화면 [엑셀], `POST /api/v1/if/excel-exports`, 양식 받기 |
| FLOW-IF-03 | ERP 수신 (REST·파일, 멱등성) | IF-F03 | `POST /api/v1/if/erp/inbound/{entity}`, 폴더 스케줄, W-IF-03 |
| FLOW-IF-04 | ERP 송신 (이벤트 → 송신 레코드 → 전송·재시도) | IF-F04 | 업무 이벤트 구독 8종, 전송 작업 주기, 수동 재전송 |
| FLOW-IF-05 | 라벨 출력 | IF-F05 | `LabelPrintRequested` 구독, `POST /api/v1/if/print-jobs`, `WorkOrderReleased` 구독 |
| FLOW-IF-06 | 외부 API 키 발급·인증 | IF-F06 | W-IF-06 발급·교체·폐기, 외부 API 호출 인증 |

---

## 2. FLOW-IF-01 엑셀 업로드

### 목적 / 트리거 / 참여자
- **목적**: 모든 파트가 같은 방식으로 엑셀을 일괄 등록하게 한다. 전체 행을 먼저 검증(`dryRun`)한 뒤 저장하고, 오류 행은 오류 파일로 돌려준다(BR-IF-04).
- **트리거**: W-IF-01에서 [검증만]/[업로드], `POST /api/v1/if/excel-imports`(multipart). 실패 행 재처리는 `POST /api/v1/if/jobs/{id}/retry`.
- **참여자**:
  - 화면: W-IF-01, W-IF-02
  - 서비스: `ImportParser`, `MdImportService.importRows`, `UnitImportService.importRows`, `WoService.create`, `AuditService.record`, `IdempotencyService.run`
  - 테이블: `interface_job`, `interface_job_error`(IF 쓰기), 대상 파트 테이블(소유 파트 서비스가 씀)

### 흐름도

```mermaid
flowchart TD
    A["파일 업로드 - target mode dryRun options"] --> B{"형식 xlsx 또는 csv?"}
    B -->|아니오| E1["IF-E001"]
    B -->|예| C{"크기 if.max_file_mb 이내?"}
    C -->|아니오| E2["IF-E002"]
    C -->|예| D{"지원 대상 target?"}
    D -->|아니오| E0["IF-E006"]
    D -->|예| F{"머리글이 양식과 일치?"}
    F -->|아니오| E3["IF-E003"]
    F -->|예| G{"행 수 if.max_rows 이내?"}
    G -->|아니오| E4["IF-E004"]
    G -->|예| H{"같은 파일 해시 중복 시간 안?"}
    H -->|예, 미확인| E5["IF-E007 경고"]
    H -->|아니오 또는 확인함| I["interface_job 저장 - QUEUED"]
    I --> J{"행 수 async_threshold 초과?"}
    J -->|예| K["작업 큐로 비동기 처리"]
    J -->|아니오| L["동기 처리 - RUNNING"]
    K --> L
    L --> M["행 해석 - 빈 행 건너뜀"]
    M --> N["dryRun 전체 행 검증"]
    N --> O{"오류 있음 그리고 commitUnit ALL 또는 dryRun?"}
    O -->|예| P["저장 없이 중단 - 오류 기록"]
    O -->|아니오| Q["소유 파트 서비스로 저장 - ROW 또는 ALL"]
    Q --> R["행 오류 저장 - interface_job_error"]
    P --> R
    R --> S["결과 계산 - SUCCESS PARTIAL FAILED"]
    S --> T["오류 파일 생성 후 응답"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 파일 형식(.xlsx, .csv UTF-8)과 크기(`if.max_file_mb`, 기본 20) 확인 | `ImportParser` | IF-E001, IF-E002 |
| 2 | `target` 지원 여부 확인 (MD_ITEM 등 MD 13종, UNIT_ITEM_UNIT, WO_WORK_ORDER; INV_RECEIPT·INV_SHIP_ORDER는 2차) | 대상 레지스트리 | IF-E006 |
| 3 | 양식 확인: 첫 시트(또는 시트 이름)가 `target` 양식과 같음, 1행 머리글이 양식 컬럼과 일치 | `ImportTemplateProvider` | IF-E003 |
| 4 | 최대 행 수 `if.max_rows`(기본 5,000) 확인 | – | IF-E004 |
| 5 | 중복 업로드 확인: 같은 파일 해시·`target`·`mode`가 `if.duplicate_window_min`(기본 10분) 안에 성공했으면 경고. `confirmWarnings = true`면 통과 | `interface_job` (`ix_if_job_hash`) | IF-E007 |
| 6 | `interface_job` INSERT (QUEUED, 요청자·옵션·파일 참조·해시, `client_request_id`) | `interface_job` | 롤백 |
| 7 | 행 수 > `if.async_threshold`(기본 500)이면 QUEUED로 응답하고 작업 큐가 처리. 화면은 `GET /excel-imports/{id}`로 진행률 조회. 이하이면 동기 처리 | 작업 큐 | – |
| 8 | 상태 RUNNING. 각 행을 `Map<컬럼, 문자열>`로 해석, 빈 행 건너뜀. 참조는 **코드**로 받음(`item_code` 등) | `ImportParser` | – |
| 9 | **dryRun 단계**: `importRows(..., dryRun = true)`로 전체 행 검증만. 오류가 있고 `commitUnit = ALL`이면 중단(FAILED). 요청 `dryRun = true`면 여기서 종료 | `MdImportService` 등 | 행 오류 기록, IF-E010 (원 오류 코드는 행 오류에 보존) |
| 10 | **저장 단계**: 소유 파트 서비스를 **요청자 권한으로** 호출. `commitUnit = ROW`(기본)이면 행마다(문서 단위 대상은 묶음마다) 커밋, `ALL`이면 하나의 트랜잭션 | `MdImportService.importRows`, `UnitImportService.importRows`, `WoService.create` | 행 단위 실패는 기록 후 계속(ROW), 전체 롤백(ALL) |
| 11 | 경고(WARN): 소유 파트가 돌려준 경고는 `confirmWarnings = true`면 통과, 아니면 오류로 기록 | 소유 파트 서비스 | 오류 행으로 기록 |
| 12 | 행 오류를 `interface_job_error`에 저장 (행 번호, 시트, 컬럼, 오류 코드, 번역 메시지, 원본 행) | `interface_job_error` | – |
| 13 | 결과 계산 → `status` 확정: `failed = 0` SUCCESS / `success > 0`이고 `failed > 0`(ROW 모드) PARTIAL / 그 외 FAILED. 개수 갱신, `finished_at` | `interface_job` | – |
| 14 | 오류 행을 표시한 결과 엑셀 생성(`result_file_ref`, `errorFileUrl`) | 파일 저장소 (OI-IF-04) | – |
| 15 | 감사로그 1줄 (`INTERFACE_JOB`), FAILED이면 `InterfaceJobFailed` 이벤트 | `AuditService.record`, `OutboxService.append` | – |
| 16 | 응답 `{ jobId, status, total, success, failed, warnings, errorFileUrl }` | – | – |

재처리 (`POST /jobs/{id}/retry`): PARTIAL·FAILED만 가능(IF-E011). `failedOnly`가 기본이며 이미 성공한 행은 건드리지 않는다(BR-IF-14). 새 작업은 `retry_of_job_id`로 연결한다. 권한은 `IF_JOB_RETRY`.

### 트랜잭션·잠금
- 작업 기록(`interface_job`, `interface_job_error`)은 업무 저장과 **별도 트랜잭션**이다. 업무 저장이 롤백되어도 작업 기록과 오류 행은 남는다.
- `commitUnit = ROW`: 행(또는 문서 묶음)마다 소유 파트 서비스가 자기 트랜잭션을 연다. `ALL`: 하나의 트랜잭션으로 모두 저장하거나 모두 롤백한다.
- 소유 파트 서비스 안에서 각 파트의 잠금 규칙을 따른다. IF는 다른 파트 테이블에 직접 잠금을 걸지 않는다.
- 멱등성: `client_request_id`로 같은 요청의 재시도를 한 번만 처리한다.

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `interface_job` | INSERT·UPDATE | QUEUED → RUNNING → SUCCESS / PARTIAL / FAILED, 건수, `file_hash`, `file_ref`, `result_file_ref`, `options` |
| `interface_job_error` | INSERT | 행 번호, 시트, 필드, 오류 코드, 메시지, `raw_data`, `is_warning` |
| 대상 파트 테이블 | (소유 파트 서비스) | MD 기준정보, 품목 단위, 작업지시 등 |
| `audit_log` | INSERT | 업로드 1건당 1줄 |
| `outbox_event` | INSERT | `InterfaceJobFailed` (FAILED일 때) |

### 이벤트
- 발행: `InterfaceJobFailed` (jobId, jobType, target, errorCode, message)
- 대상 파트가 발행하는 이벤트(예: `MasterDataChanged`)는 소유 파트 서비스가 발행한다.
- 구독: 없음

---

## 3. FLOW-IF-02 엑셀 다운로드와 양식

### 목적 / 트리거 / 참여자
- **목적**: 조회 화면의 결과를 화면과 같은 조건으로 내려받고, 업로드용 양식 파일(예시·허용 값 포함)을 제공한다.
- **트리거**: 각 조회 화면의 [엑셀] 버튼(`POST /api/v1/if/excel-exports`), 양식 받기(`GET /api/v1/if/import-templates/{target}`).
- **참여자**:
  - 화면: W-IF-01(양식 받기), 각 파트 조회 화면
  - 서비스: 대상 파트 조회 서비스, `ImportTemplateProvider`, `ImportParser`(쓰기 변환), `ConfigService.get`
  - 테이블: `interface_job`(대용량 비동기일 때), 대상 파트 조회 대상 테이블(읽기)

### 흐름도

```mermaid
flowchart TD
    A["다운로드 요청"] --> B{"양식 받기?"}
    B -->|예| C["ImportTemplateProvider에서 양식 정의 조회"]
    C --> C2["머리글 필수 표시 입력 예시 1행 허용 값 시트 생성"]
    C2 --> Z["양식 파일 응답"]
    B -->|아니오| D{"IF_EXPORT와 대상 조회 권한?"}
    D -->|아니오| E1["PLT-E002"]
    D -->|예| E{"target 지원?"}
    E -->|아니오| E0["IF-E006"]
    E -->|예| F["대상 파트 조회 서비스 호출 - 같은 조회 조건"]
    F --> G{"건수 export_max_rows 초과?"}
    G -->|예| E2["IF-E005"]
    G -->|아니오| H{"건수 async_threshold 초과?"}
    H -->|예| I["interface_job 생성 후 비동기 파일 생성"]
    H -->|아니오| J["즉시 xlsx 생성"]
    I --> K["jobId 응답 - 완료 후 파일 링크"]
    J --> L["머리글 번역 수량 숫자 셀 날짜 사이트 시간대"]
    K --> L
    L --> M["파일 응답"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 권한 확인: `IF_EXPORT` + 대상 조회 권한 (양식 받기는 로그인만) | 권한 확인 | PLT-E002 |
| 2 | `target` 지원 여부 확인 | 대상 레지스트리 | IF-E006 |
| 3 | 대상 파트의 조회 서비스를 **화면과 같은 조회 조건**(`query`)으로 호출. 권한·공장 범위도 같음 | 대상 파트 조회 서비스 | 조회 서비스 오류 그대로 |
| 4 | 건수가 `if.export_max_rows`(기본 100,000) 초과면 오류 | – | IF-E005 |
| 5 | 건수가 `if.async_threshold`를 넘으면 비동기: `interface_job`(EXCEL_EXPORT, OUT) 생성 후 작업 큐에서 파일 생성, 파일 링크 제공 | `interface_job` | 실패 시 FAILED, `InterfaceJobFailed` |
| 6 | 컬럼 머리글을 요청 언어(`lang`)로 번역. `columns`가 있으면 해당 컬럼만. 수량은 숫자 셀, 단위는 별도 컬럼. 날짜는 사이트 시간대의 날짜 | `ImportParser`(쓰기) | – |
| 7 | 양식 파일: `label`(필수 `*` 표시), 입력 예시 1행, 허용 값 목록 시트 포함. 양식 정의는 각 파트가 `ImportTemplateProvider`로 제공 | `ImportTemplateProvider` | IF-E006 |
| 8 | 파일 응답 (.xlsx) 또는 `jobId` | – | – |

### 트랜잭션·잠금
- 읽기 전용 흐름이다. 대상 파트 조회는 읽기 트랜잭션만 쓰고 잠금하지 않는다.
- 비동기일 때만 `interface_job` 행을 INSERT·UPDATE한다(별도 짧은 트랜잭션).
- 다운로드 결과는 조회 시점의 스냅샷이다. 조회 중 변경은 반영하지 않을 수 있다.

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `interface_job` | INSERT·UPDATE | 비동기 다운로드일 때만. job_type EXCEL_EXPORT, direction OUT, `result_file_ref` |
| 대상 파트 테이블 | 읽기 | 변경 없음 |

### 이벤트
- 발행: 비동기 실패 시 `InterfaceJobFailed`만. 정상 흐름은 이벤트 없음.
- 구독: 없음

---

## 4. FLOW-IF-03 ERP 수신

### 목적 / 트리거 / 참여자
- **목적**: ERP에서 품목·거래처·작업지시·출하 지시를 받아 MES에 반영한다. 같은 메시지를 다시 받아도 한 번만 처리하고 같은 응답을 돌려준다(BR-IF-05).
- **트리거**: (a) REST `POST /api/v1/if/erp/inbound/{entity}` (API 키 인증), (b) 폴더(`if.inbound_folder`)의 CSV·엑셀을 스케줄이 읽음, 또는 W-IF-03 수동 수신.
- **참여자**:
  - 화면: W-IF-03, W-IF-02
  - 서비스: `ErpAdapter.parseInbound`, `MdImportService`(MD-F01·F11 경로), `WoService.create`(WO-F01), `ShipOrderService.create`(INV-F07), `IdempotencyService.run`
  - 테이블: `erp_inbound_message`, `interface_job`, `interface_job_error`, `api_client`

### 흐름도

```mermaid
flowchart TD
    A["ERP 메시지 도착 - REST 또는 파일"] --> B{"API 키와 scope 확인?"}
    B -->|아니오| E1["IF-E020 계열"]
    B -->|예| C{"어댑터 있음?"}
    C -->|아니오| E2["IF-E026"]
    C -->|예| D["ErpAdapter.parseInbound - MES 표준 형식"]
    D --> E{"메시지 형식 정상?"}
    E -->|아니오| E3["IF-E025 - 메시지 오류 응답"]
    E -->|예| F{"erp_inbound_message에 같은 messageKey 있음?"}
    F -->|예| G["저장된 응답을 그대로 반환 - 업무 처리 안 함"]
    F -->|아니오| H["소유 파트 서비스 호출 - 시스템 사용자"]
    H --> I{"처리 성공?"}
    I -->|예| J["erp_inbound_message 저장 - OK"]
    I -->|아니오| K["erp_inbound_message 저장 - ERROR 와 행 오류 기록"]
    J --> L["메시지별 결과 응답"]
    K --> L
    G --> L
    L --> M{"파일 수신?"}
    M -->|예| N["processed 또는 error 폴더로 이동"]
    M -->|아니오| O["종료"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 인증·scope 확인: API 키 scope `ERP_INBOUND` 또는 사용자 권한 `IF_ERP_RECEIVE` (FLOW-IF-06 인증과 같음) | `api_client` | IF-E020 |
| 2 | 어댑터 선택: `if.erp_adapter`(기본 `GENERIC_FILE`)에서 `supports(entity)` 확인 | `ErpAdapter` | IF-E026 |
| 3 | `interface_job` INSERT (ERP_INBOUND, IN, `source_system`, `api_client_id`) | `interface_job` | – |
| 4 | `ErpAdapter.parseInbound(entity, rawMessage)`로 **MES 표준 형식**으로 변환(필드 이름·코드 변환). 메시지 `messageKey` 확인 | `ErpAdapter` | IF-E025 (메시지 단위 오류) |
| 5 | **중복 방지**: `(tenant, source_system, entity, messageKey)`가 `erp_inbound_message`에 이미 있으면 업무 처리를 다시 하지 않고 **저장된 응답**을 반환 | `erp_inbound_message` (`uq_erp_inbound`) | – |
| 6 | 표준 형식으로 소유 파트 서비스를 호출. 사용자는 ERP 연동용 시스템 사용자, `X-Site-Id`는 메시지의 공장 코드로 결정 | 아래 표 | 소유 파트 오류 코드를 메시지 결과로 반환 |
| 7 | 결과 저장: `erp_inbound_message`(result OK/ERROR, response). 실패 메시지는 `interface_job_error`에 `message_key`와 함께 기록 | `erp_inbound_message`, `interface_job_error` | – |
| 8 | 메시지별 응답 `{messageKey, result: OK/ERROR, code?, message?}`. 실패는 ERP가 재전송하거나 운영자가 재처리 | – | – |
| 9 | 파일 수신이면 처리 후 `processed/`로 이동, 오류 파일은 `error/`에 결과와 함께 저장 | 폴더(`if.inbound_folder`) | – |
| 10 | 작업 건수·상태 확정, 전부 실패하거나 시스템 오류면 `InterfaceJobFailed` | `interface_job` | – |

| entity | ERP 데이터 | 호출 | 갱신 키 |
|---|---|---|---|
| ITEM | 품목 마스터 | MD-F01 서비스(`MdImportService`와 같은 경로) | `item_code` |
| PARTNER | 거래처 | MD-F11 | `erp_code` |
| WORK_ORDER | 생산오더 | WO-F01 (`source = ERP`) | `erp_order_no` (같으면 갱신, 확정 이후는 WO 규칙) |
| SHIP_ORDER | 출하 지시·수주 | INV-F07 | `erp_ref` |

### 트랜잭션·잠금
- 메시지 한 건이 한 트랜잭션이다. 소유 파트 서비스 호출과 `erp_inbound_message` 저장을 **같은 트랜잭션**으로 묶어, 업무 처리와 중복 방지 기록이 함께 커밋되거나 함께 롤백된다.
- 같은 `messageKey`가 동시에 도착해도 `uq_erp_inbound`가 한 건만 통과시킨다. 진 쪽은 저장된 응답을 반환한다.
- 업무 오류로 롤백된 메시지는 ERROR 응답을 별도 트랜잭션으로 저장한다. ERP가 같은 키로 재전송하면 저장된 ERROR 응답이 반환되므로, 수정 후 재전송은 **새 `messageKey`**로 보낸다(운영 규약, TS-IF-10).
- 외부 API 호출도 사용자 호출과 같은 파이프라인(멱등성 키, 오류 응답, 감사로그)을 탄다.

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `erp_inbound_message` | INSERT | `source_system`, `entity`, `message_key`, `result`, `response`, `job_id` |
| `interface_job` | INSERT·UPDATE | ERP_INBOUND 실행 기록, 건수 |
| `interface_job_error` | INSERT | 실패 메시지(`message_key` 포함) |
| 대상 파트 테이블 | (소유 파트 서비스) | 품목·거래처, 작업지시(source ERP), 출하 지시 |
| `api_client` | UPDATE | `last_used_at` (5분 단위 묶음 갱신) |

### 이벤트
- 발행: `InterfaceJobFailed` (처리 전체 실패 시). 업무 이벤트는 소유 파트가 발행(예: `WorkOrderCreated`).
- 구독: 없음

---

## 5. FLOW-IF-04 ERP 송신

### 목적 / 트리거 / 참여자
- **목적**: 입고·투입·실적·생산입고·실적 취소·조정·출하·작업지시 상태 이벤트를 ERP로 보낸다. 최소 한 번 전달하고, 고유 `messageKey`로 ERP가 중복을 거르게 한다(BR-IF-06).
- **트리거**: 이벤트 구독 8종(`MaterialReceived`, `MaterialConsumed`, `WipOperationReported`, `ProductionReceived`, `ProductionReportReversed`, `InventoryAdjusted`, `ShipmentConfirmed`, `WorkOrderStatusChanged`), 전송 작업 주기(`if.erp_send_interval_sec`), 수동 재전송 `POST /api/v1/if/erp/outbound/{id}/retry`.
- **참여자**:
  - 화면: W-IF-04
  - 서비스: `IF.ErpOutbound`(구독자), `ErpAdapter.buildOutbound`·`send`, `ErpOutboundSender`(별도 전송 작업), `OutboxService`, `ConfigService.get`
  - 테이블: `erp_outbound`(쓰기), `outbox_event`(읽기·FK), `interface_job`(선택)

### 흐름도

```mermaid
flowchart TD
    A["업무 이벤트 구독 - outbox 발행기"] --> B{"if.erp_outbound_enabled?"}
    B -->|아니오| S1["erp_outbound SKIPPED 기록 - 종료"]
    B -->|예| C{"if.erp_send.target 켜짐?"}
    C -->|아니오| S2["건너뜀"]
    C -->|예| D{"같은 event_id와 target 있음?"}
    D -->|예| S3["건너뜀 - 중복 전달"]
    D -->|아니오| E["ErpAdapter.buildOutbound - ERP 메시지 구성"]
    E --> F["messageKey 부여 - erp_outbound PENDING 저장"]
    F --> G["커밋 - 구독 처리 종료"]
    G --> H["ErpOutboundSender 주기 실행"]
    H --> I["PENDING 조회 - 오래된 순 같은 aggregate는 발생 순서"]
    I --> J{"앞 메시지 FAILED이고 strict_order?"}
    J -->|예| K["대기 - 이번에는 보내지 않음"]
    J -->|아니오| L["ErpAdapter.send"]
    L --> M{"ERP 응답 확인?"}
    M -->|예| N["SENT - sent_at 기록"]
    M -->|아니오| O["attempts 증가 - 지수 백오프 next_attempt_at"]
    O --> P{"attempts가 if.erp_max_attempts 초과?"}
    P -->|아니오| H
    P -->|예| Q["FAILED - InterfaceJobFailed 발행"]
    Q --> R["운영자 수동 재전송 - PENDING으로 복귀"]
    R --> H
```

### 처리 단계

구독 처리 (이벤트 1건 → 송신 레코드)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | `if.erp_outbound_enabled`가 false이면 `SKIPPED`로 기록하고 끝 | `ConfigService.get` / `erp_outbound` | – |
| 2 | 대상별 설정 `if.erp_send.{target}`이 false이면 건너뜀. 실적은 `if.erp_report_level`(EACH_REPORT / COMPLETED)에 따라 보고마다 또는 공정 완료 때만 | `ConfigService.get` | – |
| 3 | 어댑터 선택(`if.erp_adapter`) | `ErpAdapter.supports(target)` | IF-E026 (구독 재시도) |
| 4 | `ErpAdapter.buildOutbound(eventType, eventData)`로 ERP 메시지 구성. ERP 단위로 환산이 필요하면 이벤트의 원본 입력 단위(`inputUnit`)를 사용 | `ErpAdapter` | 구독 재시도 (PLT 발행기 규칙) |
| 5 | `messageKey = {tenant}-{eventId}-{n}`로 `erp_outbound` INSERT (PENDING, `aggregate_id`, `occurred_at`, `adapter`, `payload`). 같은 `event_id`+`target`이 있으면 건너뜀 | `erp_outbound` (`uq_erp_outbound_event`, `uq_erp_outbound_key`) | 중복은 건너뜀 (BR-IF-07) |

전송 (별도 전송 작업, 업무 트랜잭션 밖)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 6 | `ErpOutboundSender`가 주기(`if.erp_send_interval_sec`, 기본 10초)로 PENDING 중 `next_attempt_at ≤ now`를 오래된 순(같은 `aggregate_id`는 발생 순서)으로 읽음 | `erp_outbound` (`ix_erp_outbound_pending`) | – |
| 7 | 순서 보장: 같은 작업지시·LOT 키의 앞 메시지가 FAILED이면 뒤 메시지는 대기 (`if.erp_strict_order`, 기본 true) | `erp_outbound` (`ix_erp_outbound_agg`) | 대기 (BR-IF-08) |
| 8 | `ErpAdapter.send(message)`: 1차 기본은 CSV 파일 떨어뜨리기(`GenericFileAdapter`) 또는 REST JSON(`GenericRestAdapter`) | `ErpAdapter` | IF-E027 (재시도 대상) |
| 9 | 성공(ERP 응답 확인) → `SENT`, `sent_at`, `erp_response` | `erp_outbound` | – |
| 10 | 실패 → `attempts + 1`, `last_error_code`·`last_error`, 지수 백오프로 `next_attempt_at` 갱신 | `erp_outbound` | – |
| 11 | `attempts`가 `if.erp_max_attempts`(기본 10) 초과 → `FAILED` + `InterfaceJobFailed` 이벤트(운영 알림) | `erp_outbound`, `OutboxService.append` | – |
| 12 | 수동 재전송: `IF_ERP_RETRY` 권한으로 FAILED를 PENDING으로 되돌림. **같은 `messageKey`**로 다시 보냄(ERP가 중복 제거) | `erp_outbound` | 상태가 FAILED가 아니면 오류 응답 |
| 13 | 보관: SENT는 `if.outbound_retention_days`(기본 90일) 후 보관 테이블로 이동 | 정리 작업 | – |

| 이벤트 | `target` |
|---|---|
| `MaterialReceived` | RECEIPT |
| `MaterialConsumed` | CONSUMPTION |
| `WipOperationReported` | PRODUCTION_REPORT |
| `ProductionReceived` | PRODUCTION_RECEIPT |
| `ProductionReportReversed` | PRODUCTION_REVERSAL |
| `InventoryAdjusted` | ADJUSTMENT |
| `ShipmentConfirmed` | SHIPMENT |
| `WorkOrderStatusChanged` | WORK_ORDER_STATUS (`erpOrderNo`가 있는 지시만) |

### 트랜잭션·잠금
- 구독 처리(1~5)는 이벤트 한 건당 한 트랜잭션이다. `erp_outbound` INSERT와 구독 완료 표시가 함께 커밋된다.
- 전송(6~11)은 구독 트랜잭션과 **완전히 분리**된다. 외부 호출 중에는 DB 트랜잭션을 열어 두지 않고, 대상 행을 `FOR UPDATE SKIP LOCKED`로 잡아 결과만 짧게 갱신한다. 여러 전송 작업이 떠도 같은 행을 중복 전송하지 않는다.
- 전송 후 결과 저장 전에 장애가 나면 같은 `messageKey`로 다시 보낼 수 있다(최소 한 번 전달, P-05).
- ERP 장애는 현장 작업에 영향을 주지 않는다(TS-IF-12).

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `erp_outbound` | INSERT·UPDATE | PENDING → SENT / FAILED / SKIPPED, `attempts`, `next_attempt_at`, `sent_at`, `erp_response`, `last_error` |
| `outbox_event` | INSERT | `InterfaceJobFailed` (FAILED일 때) |
| `audit_log` | INSERT | 수동 재전송 |

### 이벤트
- 발행: `InterfaceJobFailed` (outboundId, jobType = ERP_OUTBOUND, target, errorCode, message)
- 구독: 위 표의 8종 (구독자 이름 `IF.ErpOutbound`)

### 시퀀스 다이어그램 (ERP 송신)

```mermaid
sequenceDiagram
    participant B as 업무 파트 (INV PRD WO)
    participant X as OutboxService 발행기
    participant S as IF.ErpOutbound 구독자
    participant D as erp_outbound
    participant T as ErpOutboundSender
    participant A as ErpAdapter
    participant E as ERP
    B->>X: 업무 트랜잭션 커밋 - 이벤트 기록
    X->>S: 이벤트 전달 (커밋 후)
    S->>S: 설정 확인 (enabled, send target)
    S->>A: buildOutbound(eventType, data)
    A-->>S: ERP 메시지
    S->>D: INSERT PENDING (messageKey)
    loop 전송 주기
        T->>D: PENDING 조회 (순서 보장, SKIP LOCKED)
        T->>A: send(message)
        A->>E: 전송 (파일 또는 REST)
        alt 성공
            E-->>A: 응답 확인
            T->>D: SENT
        else 실패
            E--xA: 오류 또는 무응답
            T->>D: attempts 증가, next_attempt_at
            T->>X: 한도 초과 시 InterfaceJobFailed
        end
    end
```

---

## 6. FLOW-IF-05 라벨 출력

### 목적 / 트리거 / 참여자
- **목적**: LOT 라벨·런카드, 설비·로케이션·사원증 라벨, 작업지시서를 프린터로 출력하고 결과를 반영한다. 출력 실패는 업무를 되돌리지 않고 재출력 가능한 상태로 남긴다(BR-IF-10).
- **트리거**: (a) 이벤트 `LabelPrintRequested`(LOT 파트가 발행), (b) `POST /api/v1/if/print-jobs`, 마스터 화면 [라벨 출력], T-IF-01, (c) `WorkOrderReleased` 구독(`if.auto_print_runcard_on_release = true`).
- **참여자**:
  - 화면: T-IF-01, W-IF-05, 마스터 화면 [라벨 출력]
  - 서비스: `IF.LabelPrinter`, `IF.RunCardPrinter`, `LotQuery.labelData`, `WoQuery.printData`, `MdQuery.equipment/location/worker`, `LabelRenderer.render`, `PrinterGateway.send`, `LotService.recordPrintResult`
  - 테이블: `print_job`, `label_template`, `printer`, (LOT 소유) `lot_label_print`

### 흐름도

```mermaid
flowchart TD
    A["출력 요청 - LabelPrintRequested 또는 print-jobs 또는 WorkOrderReleased"] --> B{"이미 PRINTED인 printId 재전달?"}
    B -->|예| Z["건너뜀 - 중복 출력 방지"]
    B -->|아니오| C{"출력 대상 있음 권한 범위?"}
    C -->|아니오| E0["IF-E034"]
    C -->|예| D["양식 결정 - templateCode 또는 기본 양식"]
    D --> E{"양식 있음?"}
    E -->|아니오| E1["IF-E030 - FAILED"]
    E -->|예| F["프린터 결정 - printerId 템플릿 기본 사이트 기본"]
    F --> G{"프린터 있음?"}
    G -->|아니오| E2["IF-E031 - FAILED"]
    G -->|예| H["데이터 수집 - labelData 또는 printData"]
    H --> I["LabelRenderer.render - ZPL 또는 PDF"]
    I --> J{"렌더링 성공?"}
    J -->|아니오| E3["IF-E033 - FAILED"]
    J -->|예| K["PrinterGateway.send - 타임아웃 print_timeout_sec"]
    K --> L{"전송 성공?"}
    L -->|아니오| E4["IF-E032 - FAILED 재출력 가능"]
    L -->|예| M["PRINTED 기록"]
    M --> N["결과 반영 - recordPrintResult 또는 print_job 갱신"]
    E1 --> N
    E2 --> N
    E3 --> N
    E4 --> N
```

### 처리 단계

(a) LOT 라벨·런카드 — `LabelPrintRequested` 구독 (구독자 `IF.LabelPrinter`)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 이벤트 data 수신: `printId, lotId, lotNo, itemId, labelType(LOT_LABEL/RUN_CARD), templateCode?, printerId?, copies, lang, isReprint` | 구독자 | – |
| 2 | 중복 전달 확인: 같은 `printId`가 이미 PRINTED이면 건너뜀 | `lot_label_print` 결과 | 건너뜀 |
| 3 | 양식 결정: `templateCode`가 있으면 그것, 없으면 `label_template`에서 `target`(LOT_RM/LOT_SF/LOT_FG 또는 RUN_CARD) × `is_default` × 언어 | `label_template` | IF-E030 |
| 4 | 프린터 결정: `printerId` 우선 → 템플릿 기본 프린터 → 사이트·사용자 단말 기본 프린터 | `printer` | IF-E031 |
| 5 | 데이터 수집: `LotQuery.labelData(lotId)` (LOT 번호, 품목 코드·이름(언어별), 수량·단위, 제조일, 유효기간, 공급사 LOT, 작업지시 번호, 바코드 값 = `lot_no`). 런카드는 `WoQuery.printData(woId, 'RUN_CARD')`를 합침 | `LotQuery`, `WoQuery` | IF-E034 |
| 6 | 렌더링: `LabelRenderer.render(template, data, lang)` → ZPL 문자열 또는 PDF 바이트. 변수 `{lot_no}` 등 치환, 바코드 기호는 `if.barcode_symbology`(기본 QR) 또는 템플릿 값 | `LabelRenderer` | IF-E033 |
| 7 | 전송: `PrinterGateway.send(printer, payload)` (TCP 9100 직접 또는 PDF 출력 서버). 타임아웃 `if.print_timeout_sec`(기본 10) | `PrinterGateway` | IF-E032 |
| 8 | 결과를 LOT에 알림: `LotService.recordPrintResult(printId, PRINTED|FAILED, message)`. 실패해도 업무는 그대로 | `LotService.recordPrintResult` → `lot_label_print` | 결과 알림 실패는 구독 재시도 |

(b) 일반 출력 — `POST /api/v1/if/print-jobs` (`print_job`)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 9 | 권한 `IF_PRINT`, `ref_type`(EQUIPMENT / LOCATION / WORKER_BADGE / WORK_ORDER / BOX) 확인. 데이터 조회는 **호출한 사용자 권한 범위**에서 수행 | 권한 확인 | IF-E034 |
| 10 | `print_job` INSERT (REQUESTED, `ref_type`, `ref_id`, `copies`, `lang`, `client_request_id`) | `print_job` | – |
| 11 | 양식·프린터 결정, 데이터 조회(`MdQuery.equipment/location/worker`, `WoQuery.printData(woId, 'WORK_ORDER')`), 렌더링, 전송은 (a)의 3~7과 같음 | 위와 같음 | IF-E030 / E031 / E033 / E032 |
| 12 | 결과를 `print_job`에 저장: 성공 PRINTED(`printed_at`), 실패 FAILED(`error_code`, `error_message`, `attempts + 1`) | `print_job` | – |
| 13 | 재출력: `POST /print-jobs/{id}/retry` (FAILED만). LOT 라벨 재출력은 LOT 쪽 재발행(LOT-F02)이 새 `LabelPrintRequested`를 발행 | `print_job` | – |

(c) 런카드 자동 출력 — `WorkOrderReleased` 구독 (구독자 `IF.RunCardPrinter`)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 14 | `if.auto_print_runcard_on_release`(기본 false)가 true일 때만 `print_job` 생성(ref_type WORK_ORDER 문서) 후 (b)의 11~12 실행 | `print_job` | – |

### 트랜잭션·잠금
- 출력은 업무 트랜잭션 **밖**이다. LOT 생성·작업지시 확정이 커밋된 뒤 이벤트 구독으로 실행한다(BR-IF-02). 프린터가 꺼져 있어도 LOT 생성·작업지시 확정은 성공한다(TS-IF-16).
- 프린터 전송 중에는 DB 잠금을 잡지 않는다. 결과 기록만 짧은 트랜잭션이다.
- 같은 `printId`의 중복 전달은 PRINTED 확인으로 한 번만 출력한다(TS-IF-17). 단 FAILED 상태의 `printId`는 재시도할 수 있다.
- `LotService.recordPrintResult` 호출은 IF → LOT 방향이다(허용). LOT 이력(`lot_label_print`)은 LOT이 쓴다.

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `print_job` | INSERT·UPDATE | LOT 라벨 외 출력: REQUESTED → PRINTED / FAILED / CANCELLED, `attempts`, `error_code`, `printed_at` |
| `lot_label_print` | UPDATE (LOT 서비스) | LOT 라벨: PRINTED / FAILED 결과 |
| `label_template`, `printer` | 읽기 | 양식·프린터 결정 |

### 이벤트
- 구독: `LabelPrintRequested` (LOT, 구독자 `IF.LabelPrinter`), `WorkOrderReleased` (WO, 구독자 `IF.RunCardPrinter`)
- 발행: 없음 (출력 실패는 `print_job` / `lot_label_print`의 FAILED로 남기고 W-IF-05·T-IF-01에서 재출력)
- `LotCreated`·`LotSplit`·`LotMerged`는 IF가 구독하지 않는다(중복 출력 방지).

### 시퀀스 다이어그램 (LOT 라벨 출력)

```mermaid
sequenceDiagram
    participant L as LOT 파트
    participant X as OutboxService 발행기
    participant P as IF.LabelPrinter
    participant Q as LotQuery
    participant R as LabelRenderer
    participant G as PrinterGateway
    participant Pr as 프린터
    L->>X: LabelPrintRequested 기록 (LOT 트랜잭션 안)
    X->>P: 이벤트 전달 (커밋 후)
    P->>P: 중복 확인 (printId PRINTED?)
    P->>P: 양식·프린터 결정 (label_template, printer)
    P->>Q: labelData(lotId)
    Q-->>P: LOT 번호, 품목, 수량, 날짜
    P->>R: render(template, data, lang)
    R-->>P: ZPL 또는 PDF
    P->>G: send(printer, payload)
    G->>Pr: TCP 9100 또는 PDF 서버
    alt 출력 성공
        Pr-->>G: 완료
        P->>L: recordPrintResult(printId, PRINTED)
    else 출력 실패
        Pr--xG: 연결 실패 또는 타임아웃
        P->>L: recordPrintResult(printId, FAILED, message)
        Note over P,L: 업무는 유지, 재출력 가능
    end
```

---

## 7. FLOW-IF-06 외부 API 키 발급·인증

### 목적 / 트리거 / 참여자
- **목적**: 외부 시스템(ERP 등)이 MES API를 호출할 수 있게 키를 발급하고, 호출마다 키·범위·IP를 검증한다. 키 원문은 저장하지 않고 발급·교체 때 한 번만 보여 준다(BR-IF-11).
- **트리거**: W-IF-06의 발급(`POST /api/v1/if/api-clients`)·교체(`/{id}/rotate`)·폐기(`/{id}/revoke`), 외부 시스템의 API 호출(헤더 `X-Api-Key`).
- **참여자**:
  - 화면: W-IF-06
  - 서비스: API 키 인증 필터, `AuditService.record`, `IdempotencyService.run`, `ConfigService.get('if.api_key_grace_hours')`
  - 테이블: `api_client`, `interface_job`(`api_client_id`)

### 흐름도

```mermaid
flowchart TD
    A["키 발급 요청 - clientCode name scopes siteIds expiresAt ipAllowList"] --> B{"IF_API_CLIENT_MANAGE 권한?"}
    B -->|아니오| E1["PLT-E002"]
    B -->|예| C{"clientCode 중복?"}
    C -->|예| E2["IF-E024"]
    C -->|아니오| D["무작위 32바이트 키 생성 - base64url"]
    D --> E["SHA-256과 솔트 해시 저장 - 앞 8자리 key_prefix"]
    E --> F["키 원문 1회 응답 - 이후 조회 불가"]
    F --> G["감사로그 기록"]
    H["외부 API 호출 - X-Api-Key"] --> I{"key_prefix로 후보 조회 후 해시 일치?"}
    I -->|아니오| E3["IF-E020"]
    I -->|예| J{"만료 또는 폐기 아님? 교체 유예 이전 키는 기간 안?"}
    J -->|아니오| E4["IF-E021"]
    J -->|예| K{"IP 허용 목록 통과?"}
    K -->|아니오| E5["IF-E023"]
    K -->|예| L{"요청 API가 scope 안?"}
    L -->|아니오| E6["IF-E022"]
    L -->|예| M["시스템 사용자 api:client_code로 파이프라인 실행"]
    M --> N["last_used_at 갱신 - 5분 단위 묶음"]
```

### 처리 단계

발급·교체·폐기

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 권한 `IF_API_CLIENT_MANAGE` 확인 | 권한 확인 | PLT-E002 |
| 2 | 발급: `clientCode` 중복 확인 (`uq_api_client_code`) | `api_client` | IF-E024 |
| 3 | 키 원문 = 무작위 32바이트(base64url). 저장은 해시(SHA-256 + 솔트 `key_salt`)와 `key_prefix`(앞 8자리)만 | `api_client` | – |
| 4 | `scopes[]`(ERP_INBOUND, ERP_OUTBOUND_READ, MASTER_READ 등), `site_ids[]`, `ip_allow_list[]`, `expires_at` 저장 | `api_client` | – |
| 5 | 응답에 `{ apiKey }` **원문 1회**. 이후 화면은 `key_prefix`만 표시 | – | – |
| 6 | 교체(rotate): 새 키 발급 후 이전 해시를 `prev_key_hash`·`prev_key_salt`·`prev_key_until`에 보관. **유예 기간**(`if.api_key_grace_hours`, 기본 24) 동안 이전 키도 허용 | `api_client` | – |
| 7 | 폐기(revoke): `revoked_at` 기록, `is_active = false`. 즉시 모든 키 거부 | `api_client` | – |
| 8 | 감사로그 (발급·교체·폐기) | `AuditService.record` | – |

인증 (외부 API 호출마다)

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 9 | `X-Api-Key` 헤더에서 `key_prefix`로 후보를 찾고 솔트 해시를 비교(현재 키, 유예 중이면 이전 키도) | `api_client` (`ix_api_client_prefix`) | IF-E020 |
| 10 | 만료(`expires_at`)·폐기(`revoked_at`)·비활성 확인. 이전 키는 `prev_key_until` 안에서만 허용 | `api_client` | IF-E021 |
| 11 | 호출 IP가 `ip_allow_list`에 있는지 확인 (목록이 비어 있으면 제한 없음) | `api_client` | IF-E023 |
| 12 | 요청 API가 `scopes` 안인지, 요청 공장(`X-Site-Id`)이 `site_ids` 안인지 확인 | `api_client` | IF-E022 |
| 13 | 시스템 사용자 `api:{client_code}`로 사용자 호출과 같은 파이프라인 실행(멱등성 키, 오류 응답, 감사로그) | 공통 파이프라인 | – |
| 14 | `last_used_at` 갱신. 5분 단위로 묶어 갱신해 쓰기 부하를 줄임 | `api_client` | – |

### 트랜잭션·잠금
- 발급·교체·폐기는 `api_client` 행 하나를 바꾸는 한 트랜잭션이다. 교체와 폐기는 `FOR UPDATE`와 `version`으로 동시 변경을 막는다.
- 키 원문은 응답 메모리에만 존재하고 로그·DB에 남기지 않는다. 키 원문이 응답으로 나가기 전에 커밋이 실패하면 키도 만들어지지 않는다.
- 인증은 읽기 전용이며 잠금이 없다. `last_used_at`만 묶음 갱신한다(실패해도 요청은 계속).
- scope 밖 API와 허용 외 IP는 항상 거부한다(BR-IF-12).

### 생성·변경 데이터

| 테이블 | 작업 | 내용 |
|---|---|---|
| `api_client` | INSERT·UPDATE | `key_hash`, `key_salt`, `key_prefix`, `prev_key_*`, `scopes`, `site_ids`, `ip_allow_list`, `expires_at`, `revoked_at`, `last_used_at`, `is_active` |
| `audit_log` | INSERT | 발급·교체·폐기 |
| `interface_job` | (참조) | `api_client_id`로 ERP 수신 작업과 연결 |

### 이벤트
- 발행·구독 없음. 인증 실패는 오류 응답과 감사·접근 로그로만 남긴다.

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.1 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
