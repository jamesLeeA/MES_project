# SPEC-IF 연동·출력 운영명세서

| 항목 | 내용 |
|---|---|
| 문서 ID | SPEC-IF |
| 버전 | v1.2 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 FLOW | [FLOW-IF 연동·출력 처리흐름](../04_처리흐름/FLOW-IF_연동출력.md) |
| 관련 명세 | [SPEC-MD](./SPEC-MD_기준정보.md) (엑셀 일괄 등록), [SPEC-LOT](./SPEC-LOT_LOT추적.md) (라벨 요청), [SPEC-WO](./SPEC-WO_작업지시.md) (ERP 작업지시, 런카드), [SPEC-PLT](./SPEC-PLT_플랫폼공통.md) (이벤트 구독) |

> IF는 **밖과 주고받는 모든 것**(엑셀 파일, ERP, 프린터, 외부 API)을 소유한다.
> 자기 소유가 아닌 데이터는 직접 쓰지 않고 **소유 파트의 서비스를 호출**한다(`IF ──▶ 각 파트`).
> 반대로 다른 파트는 IF를 직접 호출하지 않는다. 필요하면 **이벤트**(`LabelPrintRequested` 등)를 남기고 IF가 구독한다.
> 현장 작업은 외부 시스템(ERP, 프린터)이 멈춰도 계속되어야 한다. 모든 외부 호출은 **저장이 끝난 뒤** 이 파트가 따로 실행한다.

---

## 1. 목적과 범위

### 1.1 목적
- 엑셀 업로드·다운로드를 **모든 파트가 같은 방식**으로 쓰게 한다(양식, 행 검증 결과, 오류 파일).
- ERP와 **수신(품목·거래처·작업지시·출하지시)**, **송신(입고·투입·실적·생산입고·취소·조정·출하·작업지시 상태)**을 주고받는다. 1차는 파일·간단한 REST, 고객사별 ERP는 `ErpAdapter`로 교체한다.
- LOT 라벨, 런카드, 설비·로케이션·사원증 라벨, 작업지시서를 **프린터로 출력**한다. 기본은 산업용 라벨 프린터 명령(ZPL), 대체는 PDF.
- 외부 시스템이 MES를 호출하는 **외부 API 키**를 관리한다.

### 1.2 포함 기능

| 기능 ID | 기능 | 단계 | 비고 |
|---|---|---|---|
| IF-F01 | 엑셀 업로드 공통 | C | 양식 해석 → 행 검증 → 저장은 소유 파트 서비스 호출, 오류 파일 |
| IF-F02 | 엑셀 다운로드 공통 | C | 업로드 양식, 조회 화면 내려받기 |
| IF-F03 | ERP 수신 | C | 파일(CSV·엑셀) + REST 푸시. 품목·거래처·작업지시·출하 지시 |
| IF-F04 | ERP 송신 | C | 이벤트 구독 → 전송 레코드 → 파일 또는 REST. 재전송·실패 관리 |
| IF-F05 | 라벨·문서 출력 | C | 라벨 템플릿, 프린터, 자동·수동 출력, 재출력 |
| IF-F06 | 외부 API 키 관리 | C | 발급·폐기·범위(scope) |
| (확장) | ERP 종류별 어댑터(더존, 영림원, SAP 등) | S | `ErpAdapter` 구현 추가 |
| (확장) | 저울·계측기 연동, 메일·메신저 알림, 검사성적서 출력 | S | 확장 지점만 |
| (확장) | 설비(PLC) 연동 | A | 엣지 게이트웨이 방식 검토 |

### 1.3 제외

| 항목 | 소유 |
|---|---|
| 엑셀 행의 업무 검증·저장 | 각 파트(MD 등). IF는 호출만 한다 |
| LOT 라벨 요청 이력(`lot_label_print`) | LOT. IF는 출력 후 결과만 `LotService.recordPrintResult`로 알린다 |
| 작업지시서·런카드 내용 데이터 | WO(`WoQuery.printData`) |
| 이벤트 발행기·재시도·멱등성 | PLT |
| 양식에 들어갈 업무 데이터 조회 | 각 파트의 조회 서비스 |

---

## 2. 용어

| 용어 | 정의 |
|---|---|
| 연동 작업(interface job) | 엑셀 업로드·다운로드, ERP 수신·송신 한 번의 실행 기록. 번호 없이 id로 식별 |
| 행 오류 | 업로드·수신 중 한 행의 검증 실패. 행 번호·컬럼·오류 코드를 남김 |
| 송신 레코드(`erp_outbound`) | ERP로 보낼 한 건. 이벤트 한 건에서 만들어지며 전송 상태를 가짐 |
| 어댑터 | ERP 종류별로 주고받는 형식을 바꿔 주는 교체 가능 모듈(`ErpAdapter`) |
| 라벨 템플릿 | 라벨 모양을 정한 양식. 변수 `{lot_no}`를 실제 값으로 바꿔 출력 |
| ZPL | 산업용 라벨 프린터에 보내는 명령 언어 |
| 출력 작업(`print_job`) | LOT 라벨 외의 출력 요청(설비·로케이션·사원증 라벨, 작업지시서, 런카드 문서) 한 건 |
| API 키 | 외부 시스템이 MES API를 호출할 때 보내는 비밀 값. 해시만 저장 |

---

## 3. 설계 원칙

| ID | 원칙 | 이유 |
|---|---|---|
| P-01 | IF는 **다른 파트 테이블에 직접 쓰지 않는다**. 소유 파트 서비스를 호출한다 | 업무 규칙을 한 곳에서만 지킨다 |
| P-02 | 외부 호출(ERP, 프린터)은 **커밋 후 구독 처리**로만 한다. 업무 트랜잭션 안에서 하지 않는다 | 외부 장애가 현장 작업을 막지 않게 한다 |
| P-03 | 엑셀·ERP 수신은 **화면 입력과 같은 서비스 메서드**를 호출한다 | 검증 규칙이 입력 경로마다 달라지지 않는다 |
| P-04 | 엑셀 업로드는 **먼저 전체 행을 검증**(검증만 `dryRun`)해 오류를 한 번에 보여 준 뒤 저장한다 | 반복 업로드 줄이기 |
| P-05 | 송신은 **최소 한 번 전달**이다. 받는 쪽이 중복을 거를 수 있게 메시지에 고유 키(`messageKey`)를 넣는다 | 재시도 안전 |
| P-06 | 모든 연동 작업은 `interface_job`에 남기고, 실패는 재처리할 수 있다 | 운영 추적 |
| P-07 | ERP 종류별 차이는 `ErpAdapter`로 흡수한다. 코어 흐름은 하나다 | 코어 수정 방지 |
| P-08 | 라벨 바코드에는 **LOT 번호만** 담는다(기본). 나머지는 조회로 | 정보가 바뀌어도 라벨을 다시 만들지 않는다 |
| P-09 | 출력 실패는 **재출력 가능한 상태**로 남기고, 업무 처리를 되돌리지 않는다 | 프린터 장애 ≠ 업무 실패 |
| P-10 | 외부 API는 키와 범위(scope)로 제한하고, 키 원문은 발급 때 한 번만 보여 준다 | 보안 |

---

## 4. 데이터 모델

```mermaid
erDiagram
    INTERFACE_JOB ||--o{ INTERFACE_JOB_ERROR : "행 오류"
    INTERFACE_JOB ||--o{ ERP_OUTBOUND : "송신 레코드 묶음(재전송)"
    LABEL_TEMPLATE ||--o{ PRINT_JOB : "양식"
    PRINTER ||--o{ PRINT_JOB : "출력 장치"
    PRINTER ||--o{ LABEL_TEMPLATE : "기본 프린터(선택)"
    API_CLIENT ||--o{ INTERFACE_JOB : "호출 주체(선택)"
```

| 테이블 | 구분 | 설명 | 주요 컬럼 |
|---|---|---|---|
| `interface_job` | 이력 | 연동 작업 1건 | job_type, target, direction, status, total/success/failed/warning count, file_name, file_ref, options, started_at, finished_at |
| `interface_job_error` | 이력 | 행 오류 | job_id, row_no, sheet, field, error_code, message, raw_data |
| `erp_inbound_message` | 이력 | ERP 수신 메시지 처리 기록(중복 방지, **추가 테이블**) | source_system, entity, message_key, result, response |
| `erp_outbound` | 큐 | ERP 송신 레코드(**기준 문서 §5에 없던 추가 테이블**) | message_key, event_id, event_type, target, payload, status, attempts, next_attempt_at, sent_at, adapter |
| `label_template` | 마스터 | 라벨·문서 양식 | template_code, target, format(ZPL/PDF), body, width_mm, height_mm, is_default, lang |
| `printer` | 마스터 | 프린터 | site, printer_code, printer_type, connection_type, host, port, dpi, is_default |
| `print_job` | 이력 | LOT 라벨 외 출력 요청(**추가 테이블**) | ref_type, ref_id, template_id, printer_id, copies, status, error_message |
| `api_client` | 마스터 | 외부 시스템 API 키 | client_code, key_hash, key_prefix, scopes, expires_at, last_used_at |

---

## 5. 상태 모델

### 5.1 연동 작업 `interface_job.status`

```mermaid
stateDiagram-v2
    [*] --> QUEUED: 작업 생성
    QUEUED --> RUNNING: 처리 시작
    RUNNING --> SUCCESS: 전부 성공
    RUNNING --> PARTIAL: 일부 행 실패
    RUNNING --> FAILED: 전체 실패·시스템 오류
    PARTIAL --> RUNNING: 실패 행 재처리
    FAILED --> RUNNING: 재처리
    SUCCESS --> [*]
```

| 전이 | 조건 |
|---|---|
| QUEUED → RUNNING | 업로드는 요청 즉시(행 수가 `if.async_threshold` 이하면 동기), 큰 파일은 작업 큐에서 |
| RUNNING → SUCCESS | `failed_count = 0` |
| RUNNING → PARTIAL | `success_count > 0` 이고 `failed_count > 0` (행 단위 커밋일 때만) |
| RUNNING → FAILED | `success_count = 0` 이고 실패, 또는 전체 커밋 모드에서 한 행이라도 실패, 또는 시스템 오류 |
| PARTIAL·FAILED → RUNNING | 재처리(실패 행만 또는 전체), `IF_JOB_RETRY` 권한 |

### 5.2 ERP 송신 `erp_outbound.status`

| 값 | 의미 | 다음 |
|---|---|---|
| PENDING | 전송 대기 | SENT / FAILED / SKIPPED |
| SENT | 전송 성공(ERP 응답 확인) | – |
| FAILED | 재시도 한도 초과 | PENDING(수동 재전송) |
| SKIPPED | 이 고객사는 송신 대상 아님(설정 OFF) | – |

### 5.3 출력 `print_job.status`

REQUESTED → PRINTED / FAILED / CANCELLED (LOT 라벨의 `lot_label_print.status`와 같은 값). FAILED는 재출력할 수 있다.

---

## 6. 기능 명세

### IF-F01 엑셀 업로드 공통

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-IF-01 (파트 화면에서 열기), `POST /api/v1/if/excel-imports` (multipart) |
| 권한 | `IF_IMPORT` + 대상 파트의 등록 권한(예: MD는 `MD_BULK_IMPORT`) |
| 입력 | `target`(MD_ITEM, MD_BOM, …, WO_WORK_ORDER, INV_RECEIPT 등), 파일(.xlsx·.csv), `mode`(`INSERT_ONLY`/`UPSERT`), `dryRun`, `options{commitUnit, approve, confirmWarnings}`, `client_request_id` |
| 출력 | `{ jobId, status, total, success, failed, warnings, errorFileUrl }` |
| 이벤트 | 대상 파트가 발행하는 이벤트(예: `MasterDataChanged`), 실패 시 `InterfaceJobFailed` |

**지원 대상(`target`)과 호출 서비스**

| target | 호출 서비스 | 1차 |
|---|---|---|
| MD_ITEM · MD_ITEM_SITE · MD_BOM · MD_ROUTING · MD_PARTNER · MD_WAREHOUSE · MD_LOCATION · MD_WORK_CENTER · MD_EQUIPMENT · MD_WORKER · MD_SHIFT · MD_DEFECT_CODE · MD_INSPECTION_SPEC | `MdImportService.importRows(entity, rows, mode, dryRun)` | C |
| UNIT_ITEM_UNIT | UNIT-F02 서비스(일괄 등록 인터페이스를 UNIT 명세에 추가한 뒤) | S |
| WO_WORK_ORDER | `WoService.create` (행 그룹: 작업지시 헤더 1행) | C |
| INV_RECEIPT | `InventoryReceiptService.create`(입고 초안 생성만, 확정은 화면) | S |
| INV_SHIP_ORDER | `ShipOrderService.create` | S |

**검증·처리 (순서대로)**

1. 파일 형식(.xlsx, .csv UTF-8), 크기 `if.max_file_mb`(기본 20) → IF-E001, IF-E002
2. 양식 확인: 첫 시트(또는 시트 이름)가 해당 `target` 양식과 같음. 머리글(1행)이 양식 컬럼과 일치 → IF-E003
3. 최대 행 수 `if.max_rows`(기본 5,000) → IF-E004
4. `interface_job` INSERT (QUEUED, 요청자·옵션·파일 참조)
5. 행 해석: 각 행을 `Map<컬럼, 문자열>`로 만들고 빈 행 건너뜀. 참조는 **코드**로 받는다(`item_code` 등)
6. **dryRun 단계**: `importRows(..., dryRun = true)`를 호출해 전체 행을 검증만 한다. 행 검증 실패는 `interface_job_error`에 **IF-E010**으로 기록하고 소유 파트의 원 오류 코드는 메시지에 남긴다. 오류가 있고 `commitUnit = ALL`이면 여기서 중단(FAILED)
7. 저장 단계: 소유 파트 서비스 호출. `commitUnit = ROW`(기본)이면 행마다(문서 단위 대상은 묶음마다) 커밋, `ALL`이면 하나의 트랜잭션
8. 행 오류를 `interface_job_error`에 저장(행 번호, 컬럼, 오류 코드, 메시지(번역), 원본 행)
9. 결과 계산 → `status` 확정(§5.1). 오류 행을 표시한 결과 엑셀(`errorFileUrl`) 생성
10. 응답

| 처리 규칙 | 내용 |
|---|---|
| 중복 업로드 | 같은 파일 해시·`target`·`mode`가 `if.duplicate_window_min`(기본 10분) 안에 성공했으면 경고 후 재확인(`confirmWarnings`) |
| 비동기 | 행 수 > `if.async_threshold`(기본 500)이면 `QUEUED`로 응답하고 작업 큐가 처리. 화면은 `GET /excel-imports/{id}`로 진행률 조회 |
| 경고(WARN) | 소유 파트가 돌려준 경고는 `confirmWarnings = true`이면 통과, 아니면 오류로 기록 |
| 권한 | 소유 파트 서비스를 **요청자 권한으로** 호출한다(IF가 권한을 우회하지 않는다) |
| 감사로그 | 업로드 1건당 `AuditService.record(INTERFACE_JOB, …)` 한 줄 |

### IF-F02 엑셀 다운로드 공통

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 각 조회 화면의 [엑셀] 버튼, `POST /api/v1/if/excel-exports`, 양식: `GET /api/v1/if/import-templates/{target}` |
| 권한 | `IF_EXPORT` + 대상 조회 권한 |
| 입력 | `target`, `query`(화면의 조회 조건 그대로), `columns?`, `lang?` |
| 출력 | 파일(.xlsx) 또는 비동기 `jobId` |

**처리**
1. 대상 파트의 조회 서비스를 **같은 조회 조건**으로 호출(화면에서 본 것과 같은 결과). 권한·공장 범위도 같다.
2. 행 수가 `if.export_max_rows`(기본 100,000)를 넘으면 IF-E005. `if.async_threshold`(기본 500)를 넘고 `export_max_rows` 이하이면 비동기로 처리해 파일 링크를 준다.
3. 컬럼 머리글은 요청 언어로 번역한다. 수량은 숫자 셀, 단위는 별도 컬럼. 날짜는 사이트 시간대의 날짜.
4. 업로드 양식은 `label`(필수 `*` 표시), 입력 예시 1행, 허용 값 목록 시트를 포함한다. 양식 정의는 각 파트가 `ImportTemplateProvider`로 제공(MD는 `GET /md/import-templates`).

### IF-F03 ERP 수신

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | (a) 파일: 지정 폴더의 CSV·엑셀을 주기적으로 읽음(스케줄), 또는 W-IF-03 업로드 (b) REST: `POST /api/v1/if/erp/inbound/{entity}` (API 키 인증) |
| 권한 | API 키 scope `ERP_INBOUND` 또는 `IF_ERP_RECEIVE` |
| 입력 | `entity`(ITEM, PARTNER, WORK_ORDER, SHIP_ORDER), 메시지 배열, 각 메시지 `messageKey`(ERP 쪽 고유 키) |
| 출력 | 메시지별 `{messageKey, result: OK/ERROR, code?, message?}` |

**수신 대상과 호출 서비스**

| entity | ERP 데이터 | 호출 | 갱신 키 |
|---|---|---|---|
| ITEM | 품목 마스터 | MD-F01 서비스(`MdImportService`와 같은 경로) | `item_code` |
| PARTNER | 거래처 | MD-F11 | `erp_code` |
| WORK_ORDER | 생산오더 | WO-F01 (`source = ERP`) | `erp_order_no` (같으면 **갱신**, 확정 이후는 WO 규칙 따름) |
| SHIP_ORDER | 출하 지시·수주 | INV-F07 | `erp_ref` |

**처리**
1. 인증·scope 확인 → IF-E020
2. `ErpAdapter.parseInbound(entity, rawMessage)`로 **MES 표준 형식**으로 바꾼다(필드 이름·코드 변환)
3. 중복 방지: `erp_inbound_message`에 `(tenant, source_system, entity, messageKey)`가 이미 있으면 업무 처리를 다시 하지 않고 **저장된 응답**을 돌려준다(BR-IF-05).
4. 표준 형식으로 소유 파트 서비스를 호출 (사용자 = ERP 연동용 시스템 사용자, `X-Site-Id`는 메시지의 공장 코드로 결정)
5. 결과를 메시지별로 응답. 실패 메시지는 `interface_job_error`에 남기고 ERP가 재전송하거나 운영자가 재처리한다
6. 파일은 처리 후 `processed/`로 이동, 오류 파일은 `error/`에 결과와 함께 저장

### IF-F04 ERP 송신

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | 이벤트 구독(자동), 재전송 `POST /api/v1/if/erp/outbound/{id}/retry`, 화면 W-IF-04 |
| 권한 | 자동은 시스템 사용자. 재전송 `IF_ERP_RETRY` |

**송신 대상 이벤트 (1차)**

| 이벤트 | ERP 송신 종류(`target`) | 내용 |
|---|---|---|
| `MaterialReceived` | `RECEIPT` | 입고(발주 번호 `erpRef`, 행별 품목·수량·LOT) |
| `MaterialConsumed` | `CONSUMPTION` | 작업지시별 자재 소비 |
| `WipOperationReported` | `PRODUCTION_REPORT` | 공정 실적(양품·불량·작업 시간·설비). `if.erp_report_level`로 공정별/완료 시만 선택 |
| `ProductionReceived` | `PRODUCTION_RECEIPT` | 생산입고(완제품·반제품 입고) |
| `ProductionReportReversed` | `PRODUCTION_REVERSAL` | 실적 취소 |
| `InventoryAdjusted` | `ADJUSTMENT` | 재고 조정·폐기·반품 |
| `ShipmentConfirmed` | `SHIPMENT` | 출하(수주 번호 `erpRef`, 행별 LOT·수량) |
| `WorkOrderStatusChanged` | `WORK_ORDER_STATUS` | 작업지시 상태·수량(`erpOrderNo`가 있는 지시만) |

**구독 처리 (이벤트 1건 → 송신 레코드)**
1. 설정 `if.erp_outbound_enabled`가 false이면 `SKIPPED`로 기록하고 끝.
2. 대상별 설정 `if.erp_send.{target}`이 false이면 건너뜀.
3. `ErpAdapter.buildOutbound(eventType, eventData)`로 ERP 메시지를 만든다. 수량·단위는 **ERP 단위로 환산**해야 하면 원본 입력 단위(`inputUnit`)를 쓴다(INV·PRD가 이벤트에 보관).
4. `messageKey = {tenant}-{eventId}-{n}`로 `erp_outbound` INSERT(PENDING). 같은 `event_id`+`target`이 이미 있으면 건너뜀(구독 중복 전달).
5. 전송은 **별도 전송 작업**(`ErpOutboundSender`, 주기 `if.erp_send_interval_sec`)이 PENDING을 오래된 순(같은 `aggregate`는 발생 순서)으로 읽어 `ErpAdapter.send`로 보낸다.
6. 성공(ERP 응답 확인) → `SENT`. 실패 → `attempts + 1`, 지수 백오프로 `next_attempt_at`. `if.erp_max_attempts`(기본 10) 초과 → `FAILED` + `InterfaceJobFailed` 이벤트(운영 알림).
7. 전송 방식은 `ErpAdapter`가 정한다: 파일(CSV 떨어뜨리기), REST 호출, DB 연결 테이블 등. 1차 기본 구현은 **CSV 파일**과 **REST(JSON)** 두 가지.

| 처리 규칙 | 내용 |
|---|---|
| 순서 | 같은 작업지시·LOT의 메시지는 발생 순서대로 보낸다. 앞 메시지가 FAILED이면 같은 키의 뒤 메시지는 대기(설정 `if.erp_strict_order`, 기본 true) |
| 재전송 | 운영자가 FAILED를 PENDING으로 되돌리면 같은 `messageKey`로 다시 보낸다(ERP가 중복 제거) |
| 보관 | SENT는 `if.outbound_retention_days`(기본 90일) 후 보관 테이블로 이동 |

### IF-F05 라벨·문서 출력

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | (a) 이벤트 구독 `LabelPrintRequested`(LOT 라벨·런카드) (b) `POST /api/v1/if/print-jobs`(설비·로케이션·사원증 라벨, 작업지시서) (c) 마스터 화면 [라벨 출력] |
| 권한 | `IF_PRINT`. 템플릿·프린터 관리는 `IF_TEMPLATE_MANAGE`, `IF_PRINTER_MANAGE` |

**(a) LOT 라벨·런카드 (`LabelPrintRequested` 구독)**

1. 이벤트 data: `printId, lotId, lotNo, itemId, labelType(LOT_LABEL/RUN_CARD), templateCode?, printerId?, copies, lang, isReprint`.
2. 양식 결정: `templateCode`가 있으면 그것, 없으면 `label_template`에서 `target`(LOT_RM/LOT_SF/LOT_FG 또는 RUN_CARD) × `is_default` × 언어. 없으면 IF-E030.
3. 프린터 결정: `printerId` 우선, 없으면 템플릿의 기본 프린터, 없으면 사이트·사용자 단말의 기본 프린터. 없으면 IF-E031.
4. 데이터 수집: `LotQuery.labelData(lotId)`(LOT 번호, 품목 코드·이름(언어별), 수량·단위, 제조일, 유효기간, 공급사 LOT, 작업지시 번호, 바코드 값 = `lot_no`). 런카드는 `WoQuery.printData(woId, 'RUN_CARD')`를 합친다.
5. 렌더링: `LabelRenderer.render(template, data, lang)` → ZPL 문자열 또는 PDF 바이트.
6. 전송: `PrinterGateway.send(printer, payload)`(TCP 9100 직접, 또는 PDF를 출력 서버로). 타임아웃 `if.print_timeout_sec`(기본 10).
7. 결과를 `LotService.recordPrintResult(printId, PRINTED|FAILED, message)`로 알린다(IF → LOT 호출). 실패해도 업무는 그대로.
8. 이벤트가 중복 전달되어도 같은 `printId`가 이미 PRINTED이면 건너뜀.

**(b) 일반 출력 (`print_job`)**

| `ref_type` | 설명 | 데이터 조회 |
|---|---|---|
| EQUIPMENT | 설비 라벨 | `MdQuery.equipment` |
| LOCATION | 로케이션 라벨 | `MdQuery.location` |
| WORKER_BADGE | 사원증 바코드 | `MdQuery.worker` |
| WORK_ORDER | 작업지시서(문서) | `WoQuery.printData(woId, 'WORK_ORDER')` |
| BOX | 박스·팔레트 라벨(2차) | INV·LOT 조회 |

처리 순서는 (a)의 2~7과 같다. 결과는 `print_job`에 저장한다. 출력 데이터 조회는 호출한 **사용자 권한 범위**에서 한다.

**자동 출력 설정**: LOT 생성 시 라벨을 자동으로 낼지는 LOT 설정(`lot.auto_label_on_create`)이 결정하고, IF는 `LabelPrintRequested`가 오면 출력한다. 작업지시 확정 시 런카드 자동 출력은 `if.auto_print_runcard_on_release`(기본 false)이며 `WorkOrderReleased`를 구독해 `print_job`을 만든다.

| 템플릿 변수 | 설명 |
|---|---|
| `{lot_no}` `{barcode}` | LOT 번호. 바코드 값 |
| `{item_code}` `{item_name}` `{item_spec}` | 품목(요청 언어) |
| `{qty}` `{unit}` `{qty2}` `{unit2}` | 수량·단위(이중 단위) |
| `{mfg_date}` `{expiry_date}` | 제조일·유효기간(공장 날짜 형식) |
| `{supplier_lot_no}` `{supplier_name}` | 공급사 정보 |
| `{wo_no}` `{op_list}` | 작업지시 번호, 공정 목록(런카드) |
| `{site_name}` `{print_date}` `{reprint_mark}` | 공장 이름, 출력일, 재발행 표시 |

바코드 기호: 기본 QR(`if.barcode_symbology` = QR / CODE128 / DATAMATRIX). 템플릿마다 덮어쓸 수 있다.

### IF-F06 외부 API 키 관리

| 구분 | 내용 |
|---|---|
| 단계 | C |
| 호출 | W-IF-06, `POST /api/v1/if/api-clients`, `POST /api/v1/if/api-clients/{id}/rotate`, `POST /api/v1/if/api-clients/{id}/revoke` |
| 권한 | `IF_API_CLIENT_MANAGE` |
| 입력 | `clientCode`, `name`, `scopes[]`(ERP_INBOUND, ERP_OUTBOUND_READ, MASTER_READ, …), `siteIds[]`, `expiresAt?`, `ipAllowList[]?` |
| 출력 | 생성·교체 시 **키 원문 1회** `{ apiKey }`, 이후엔 앞 8자리(`key_prefix`)만 표시 |

**처리 규칙**
1. 키 원문은 무작위 32바이트(base64url). 저장은 해시(SHA-256 + 솔트)만.
2. 요청 헤더 `X-Api-Key`. 인증 시 해시 비교, 만료·폐기·IP 허용 목록·scope 확인 → IF-E020 ~ E023.
3. 사용 시각 `last_used_at`을 갱신(5분 단위로 묶어 갱신).
4. 교체(rotate)는 새 키 발급 후 **유예 기간**(`if.api_key_grace_hours`, 기본 24) 동안 이전 키도 허용.
5. 외부 API 호출도 사용자 호출과 같은 파이프라인을 탄다(멱등성 키, 오류 응답, 감사로그). 시스템 사용자 `api:{client_code}`로 기록.

---

## 7. 비즈니스 규칙

| ID | 규칙 | 강제 수준 |
|---|---|---|
| BR-IF-01 | IF는 다른 파트 테이블에 직접 쓰지 않고 소유 파트 서비스를 호출한다 | 코어 강제(구조 테스트) |
| BR-IF-02 | 외부 호출은 업무 트랜잭션 밖(구독 처리)에서 한다 | 코어 강제 |
| BR-IF-03 | 엑셀·ERP 수신은 화면 입력과 같은 서비스·권한·검증을 거친다 | 코어 강제 |
| BR-IF-04 | 업로드는 전체 행 검증(dryRun) 후 저장한다 | 코어 강제 |
| BR-IF-05 | 같은 `messageKey`의 수신은 한 번만 처리하고 같은 응답을 돌려준다 | 코어 강제 |
| BR-IF-06 | ERP 송신 메시지에는 고유 `messageKey`가 있고, 같은 키는 같은 내용이다(재전송 안전) | 코어 강제 |
| BR-IF-07 | `erp_outbound`는 같은 `event_id`+`target`당 한 건만 만든다 | DB 제약 |
| BR-IF-08 | 같은 집합(작업지시·LOT)의 송신은 발생 순서대로, 앞 건이 FAILED면 뒤 건은 대기한다 | 설정(`if.erp_strict_order`) |
| BR-IF-09 | 라벨 바코드 값은 LOT 번호이다 | 기본값(템플릿으로 변경 가능) |
| BR-IF-10 | 출력 실패는 업무를 되돌리지 않고 재출력 가능 상태로 남긴다 | 코어 강제 |
| BR-IF-11 | API 키 원문은 저장하지 않고 생성·교체 때 한 번만 보여 준다 | 코어 강제 |
| BR-IF-12 | 외부 시스템 호출 사용자는 `api:{code}` 시스템 사용자이며 scope 밖 API는 거부한다 | 코어 강제 |
| BR-IF-13 | 업로드 파일 원본은 `if.file_retention_days`(기본 30일) 동안 보관한다 | 설정 |
| BR-IF-14 | 재처리는 실패 행만 다시 처리하는 것이 기본이고 이미 성공한 행은 건드리지 않는다 | 코어 강제 |

---

## 8. 설정 항목

| 키 | 범위 | 기본값 | 설명 |
|---|---|---|---|
| `if.max_file_mb` | TENANT | 20 | 업로드 파일 최대 크기(MB) |
| `if.max_rows` | TENANT | 5000 | 업로드 최대 행 수 |
| `if.async_threshold` | TENANT | 500 | 이 행 수를 넘으면 비동기 처리 |
| `if.export_max_rows` | TENANT | 100000 | 다운로드 최대 행 수 |
| `if.duplicate_window_min` | TENANT | 10 | 같은 파일 중복 업로드 경고 시간(분) |
| `if.file_retention_days` | TENANT | 30 | 업로드 파일 보관 일수 |
| `if.erp_adapter` | TENANT | `GENERIC_FILE` | 사용 ERP 어댑터(GENERIC_FILE / GENERIC_REST / 고객사별) |
| `if.erp_outbound_enabled` | TENANT | false | ERP 송신 사용 |
| `if.erp_send.{target}` | TENANT | true | 대상별 송신(RECEIPT, PRODUCTION_REPORT, …) |
| `if.erp_report_level` | TENANT | `COMPLETED` | 실적 송신 단위: `EACH_REPORT`(보고마다) / `COMPLETED`(공정 완료 시) |
| `if.erp_send_interval_sec` | TENANT | 10 | 송신 작업 주기(초) |
| `if.erp_max_attempts` | TENANT | 10 | 송신 재시도 횟수 |
| `if.erp_strict_order` | TENANT | true | 같은 키의 송신 순서 보장 |
| `if.outbound_retention_days` | TENANT | 90 | 송신 완료 기록 보관 일수 |
| `if.inbound_folder` / `if.outbound_folder` | SITE | `/data/erp/in` · `/data/erp/out` | 파일 연동 폴더 |
| `if.print_timeout_sec` | SITE | 10 | 프린터 전송 제한 시간 |
| `if.auto_print_runcard_on_release` | SITE | false | 작업지시 확정 시 런카드 자동 출력 |
| `if.barcode_symbology` | TENANT | `QR` | QR / CODE128 / DATAMATRIX |
| `if.api_key_grace_hours` | TENANT | 24 | API 키 교체 유예 시간 |

---

## 9. 권한

| 권한 코드 | 설명 | 기본 부여 역할 |
|---|---|---|
| `IF_IMPORT` | 엑셀 업로드 | TENANT_ADMIN, MASTER_MGR, PLANNER, WAREHOUSE |
| `IF_EXPORT` | 엑셀 다운로드 | 전체(조회 권한이 있는 범위) |
| `IF_JOB_VIEW` | 연동 작업 조회 | TENANT_ADMIN, MASTER_MGR, PLANNER |
| `IF_JOB_RETRY` | 연동 작업 재처리 | TENANT_ADMIN |
| `IF_ERP_RECEIVE` | ERP 파일 수동 수신 | TENANT_ADMIN |
| `IF_ERP_RETRY` | ERP 송신 재전송 | TENANT_ADMIN |
| `IF_PRINT` | 라벨·문서 출력 | WAREHOUSE, OPERATOR, LEADER, QC, PLANNER |
| `IF_TEMPLATE_MANAGE` | 라벨 템플릿 관리 | TENANT_ADMIN, MASTER_MGR |
| `IF_PRINTER_MANAGE` | 프린터 관리 | TENANT_ADMIN |
| `IF_API_CLIENT_MANAGE` | 외부 API 키 관리 | TENANT_ADMIN |

---

## 10. 화면

| 화면 ID | 이름 | 사용자 | 주요 항목·동작 |
|---|---|---|---|
| W-IF-01 | 엑셀 업로드 | 담당자 | 대상 선택, 양식 받기, 파일 선택, 모드·옵션, [검증만]/[업로드], 결과(성공·실패·경고), 오류 파일 받기 |
| W-IF-02 | 연동 작업 이력 | 관리자 | 작업 목록(유형·상태·기간), 상세(행 오류), [재처리] |
| W-IF-03 | ERP 수신 | 관리자 | 수신 파일 목록, 수동 수신, 수신 결과 |
| W-IF-04 | ERP 송신 현황 | 관리자 | 송신 레코드 목록(상태·대상), 실패 보기, [재전송] |
| W-IF-05 | 라벨 템플릿·프린터 | 관리자 | 템플릿 목록·편집(변수 미리보기), 프린터 목록·테스트 출력 |
| W-IF-06 | 외부 API 키 | 관리자 | 키 목록, 발급(원문 1회 표시), 교체, 폐기, 범위 설정 |
| T-IF-01 | 라벨 출력(현장) | 창고·작업자 | LOT 스캔 → 라벨 유형·장수 → [출력], 프린터 선택, 실패 시 [다시 출력] |

---

## 11. API

| 메서드 | 경로 | 기능 | 요청 주요 필드 | 응답 주요 필드 |
|---|---|---|---|---|
| POST | `/api/v1/if/excel-imports` | IF-F01 | target, file, mode, dryRun, options | jobId, status, counts, errorFileUrl |
| GET | `/api/v1/if/excel-imports/{id}` | IF-F01 | – | 진행률·결과 |
| GET | `/api/v1/if/import-templates/{target}` | IF-F02 | lang | 양식 파일 |
| POST | `/api/v1/if/excel-exports` | IF-F02 | target, query, columns | 파일 또는 jobId |
| GET | `/api/v1/if/jobs` | – | jobType, status, from, to | 작업 목록 |
| GET | `/api/v1/if/jobs/{id}/errors` | – | page | 행 오류 목록 |
| POST | `/api/v1/if/jobs/{id}/retry` | IF-F01·F03 | failedOnly | 새 상태 |
| POST | `/api/v1/if/erp/inbound/{entity}` | IF-F03 | messages[] | 메시지별 결과 |
| GET | `/api/v1/if/erp/outbound` | IF-F04 | target, status, from, to | 송신 레코드 목록 |
| POST | `/api/v1/if/erp/outbound/{id}/retry` | IF-F04 | – | status |
| POST | `/api/v1/if/print-jobs` | IF-F05 | refType, refId, templateCode?, printerId?, copies, lang | printJobId |
| POST | `/api/v1/if/print-jobs/{id}/retry` | IF-F05 | – | status |
| GET·POST·PATCH | `/api/v1/if/label-templates` | IF-F05 | code, target, format, body, … | 템플릿 |
| POST | `/api/v1/if/label-templates/{id}/preview` | IF-F05 | sampleRefId | 미리보기(이미지·ZPL) |
| GET·POST·PATCH | `/api/v1/if/printers` | IF-F05 | … | 프린터 |
| POST | `/api/v1/if/printers/{id}/test` | IF-F05 | – | 결과 |
| GET·POST | `/api/v1/if/api-clients` | IF-F06 | clientCode, scopes, siteIds | apiKey(1회) |
| POST | `/api/v1/if/api-clients/{id}/rotate` · `/revoke` | IF-F06 | – | apiKey(1회) |

---

## 12. 이벤트

### 12.1 발행

| 이벤트 | 시점 | data |
|---|---|---|
| `InterfaceJobFailed` | 연동 작업·송신이 FAILED가 됨 | jobId 또는 outboundId, jobType, target, errorCode, message |

### 12.2 구독

| 이벤트 (발행 파트) | 구독자 이름 | 처리 |
|---|---|---|
| `LabelPrintRequested` (LOT) | `IF.LabelPrinter` | IF-F05(a) 출력 후 `LotService.recordPrintResult` |
| `WorkOrderReleased` (WO) | `IF.RunCardPrinter` | `if.auto_print_runcard_on_release`이면 런카드 출력 작업 생성 |
| `MaterialReceived` (INV) | `IF.ErpOutbound` | `RECEIPT` 송신 레코드 |
| `MaterialConsumed` (PRD) | `IF.ErpOutbound` | `CONSUMPTION` |
| `WipOperationReported` (PRD) | `IF.ErpOutbound` | `PRODUCTION_REPORT` |
| `ProductionReceived` (PRD) | `IF.ErpOutbound` | `PRODUCTION_RECEIPT` |
| `ProductionReportReversed` (PRD) | `IF.ErpOutbound` | `PRODUCTION_REVERSAL` |
| `InventoryAdjusted` (INV) | `IF.ErpOutbound` | `ADJUSTMENT` |
| `ShipmentConfirmed` (INV) | `IF.ErpOutbound` | `SHIPMENT` |
| `WorkOrderStatusChanged` (WO) | `IF.ErpOutbound` | `WORK_ORDER_STATUS` (`erpOrderNo`가 있을 때) |

> `LotCreated`·`LotSplit`·`LotMerged`는 IF가 구독하지 않는다. 라벨은 LOT이 만든 `LabelPrintRequested`만 처리한다(중복 출력 방지, SPEC-LOT §12).

### 12.3 다른 파트가 제공해야 하는 조회·연동 서비스

| 서비스 | 소유 | 용도 |
|---|---|---|
| `MdImportService.importRows(entity, rows, mode, dryRun)` | MD | IF-F01 |
| `ImportTemplateProvider` | 각 파트 | 업로드 양식 정의 |
| `WoService.create` · `WoQuery.printData(woId, docType)` | WO | 수신, 출력 |
| `ShipOrderService.create` | INV | 출하 지시 수신 |
| `LotQuery.labelData(lotId)` · `LotService.recordPrintResult(printId, result, message)` | LOT | 라벨 |
| `MdQuery.equipment/location/worker` | MD | 마스터 라벨 |

### 12.4 교체 가능 인터페이스 (SPI)

| 인터페이스 | 메서드 | 기본 구현 |
|---|---|---|
| `ErpAdapter` | `parseInbound(entity, raw)`, `buildOutbound(eventType, data)`, `send(message)`, `supports(entity|target)` | `GenericFileAdapter`(CSV), `GenericRestAdapter`(JSON) |
| `LabelRenderer` | `render(template, data, lang) → payload` | ZPL 템플릿 엔진, PDF 렌더러 |
| `PrinterGateway` | `send(printer, payload)` | TCP 9100 직접, PDF 출력 서버 |
| `ImportParser` | `parse(file) → rows` | .xlsx, .csv |

---

## 13. 오류 코드

| 코드 | 메시지 키 | 의미 |
|---|---|---|
| IF-E001 | `if.error.file_format` | 지원하지 않는 파일 형식 |
| IF-E002 | `if.error.file_too_large` | 파일 크기 초과 |
| IF-E003 | `if.error.template_mismatch` | 양식과 머리글이 다름 |
| IF-E004 | `if.error.too_many_rows` | 최대 행 수 초과 |
| IF-E005 | `if.error.export_too_many_rows` | 다운로드 최대 행 수 초과 |
| IF-E006 | `if.error.unknown_target` | 지원하지 않는 대상 |
| IF-E007 | `if.error.duplicate_upload` | 같은 파일 중복 업로드(확인 필요) |
| IF-E010 | `if.error.row_invalid` | 행 검증 실패(상세는 행 오류의 원 오류 코드) |
| IF-E011 | `if.error.job_not_retryable` | 재처리할 수 없는 작업 |
| IF-E020 | `if.error.api_key_invalid` | API 키가 없거나 틀림 |
| IF-E021 | `if.error.api_key_expired` | 만료·폐기·비활성 키 |
| IF-E022 | `if.error.api_scope_denied` | scope 밖 API |
| IF-E023 | `if.error.api_ip_denied` | 허용 IP가 아님 |
| IF-E024 | `if.error.api_client_duplicated` | 같은 클라이언트 코드 |
| IF-E025 | `if.error.message_invalid` | 수신 메시지 형식 오류 |
| IF-E026 | `if.error.adapter_not_found` | ERP 어댑터 없음 |
| IF-E027 | `if.error.erp_send_failed` | ERP 전송 실패(재시도 대상) |
| IF-E030 | `if.error.template_not_found` | 라벨 양식 없음 |
| IF-E031 | `if.error.printer_not_found` | 프린터 없음 |
| IF-E032 | `if.error.print_failed` | 프린터 전송 실패 |
| IF-E033 | `if.error.template_render_failed` | 양식 변수 처리 실패 |
| IF-E034 | `if.error.print_ref_invalid` | 출력 대상이 없거나 권한 없음 |

---

## 14. DDL

> IF는 실행 순서의 마지막이므로 앞 파트 테이블에 FK를 걸 수 있다. 업무 테이블을 직접 참조하는 값(`ref_id`)은 대상이 여러 종류라 FK 없이 둔다.

```sql
-- ============ IF-F01~F04: 연동 작업 ============
CREATE TABLE api_client (
    id            uuid         PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    client_code   varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    client_name   varchar(100) NOT NULL,
    key_hash      varchar(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    key_salt      varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    key_prefix    varchar(12) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    prev_key_hash varchar(128) CHARACTER SET ascii COLLATE ascii_bin,                   -- 교체 유예 기간 동안 이전 키
    prev_key_salt varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    prev_key_until datetime(6),
    scopes        json NOT NULL DEFAULT '[]',
    site_ids      json NOT NULL DEFAULT '[]',
    ip_allow_list json NOT NULL DEFAULT '[]',
    expires_at    datetime(6),
    revoked_at    datetime(6),
    last_used_at  datetime(6),
    is_active     boolean NOT NULL DEFAULT true,
    ext           json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_api_client_code UNIQUE (tenant_id, client_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_api_client_prefix ON api_client (key_prefix);

CREATE TABLE interface_job (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid,
    job_type         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    target           varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    direction        varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'QUEUED',
    mode             varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    dry_run          boolean NOT NULL DEFAULT false,
    total_count      int NOT NULL DEFAULT 0,
    success_count    int NOT NULL DEFAULT 0,
    failed_count     int NOT NULL DEFAULT 0,
    warning_count    int NOT NULL DEFAULT 0,
    file_name        varchar(255),
    file_ref         varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    file_hash        varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    result_file_ref  varchar(500) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    source_system    varchar(50) CHARACTER SET ascii COLLATE ascii_bin,
    api_client_id    uuid,
    options          json NOT NULL DEFAULT '{}',
    retry_of_job_id  uuid,
    client_request_id varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    started_at       datetime(6),
    finished_at      datetime(6),
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT ck_if_job_type CHECK (job_type IN ('EXCEL_IMPORT','EXCEL_EXPORT','ERP_INBOUND','ERP_OUTBOUND')),
    CONSTRAINT ck_if_job_dir CHECK (direction IN ('IN','OUT')),
    CONSTRAINT ck_if_job_status CHECK (status IN ('QUEUED','RUNNING','SUCCESS','PARTIAL','FAILED')),
    CONSTRAINT ck_if_job_mode CHECK (mode IS NULL OR mode IN ('INSERT_ONLY','UPSERT')),
    CONSTRAINT ck_if_job_counts CHECK (total_count >= 0 AND success_count >= 0 AND failed_count >= 0 AND warning_count >= 0),
    CONSTRAINT fk_interface_job_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_interface_job_api_client_id FOREIGN KEY (api_client_id) REFERENCES api_client(id),
    CONSTRAINT fk_interface_job_retry_of_job_id FOREIGN KEY (retry_of_job_id) REFERENCES interface_job(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_if_job_list ON interface_job (tenant_id, job_type, status, created_at DESC);
CREATE INDEX ix_if_job_hash ON interface_job (tenant_id, target, file_hash);

CREATE TABLE interface_job_error (
    id          uuid         PRIMARY KEY,
    tenant_id   uuid NOT NULL,
    job_id      uuid NOT NULL,
    row_no      int NOT NULL,
    sheet       varchar(100),
    field       varchar(100) CHARACTER SET ascii COLLATE ascii_bin,
    error_code  varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    message     text,
    raw_data    json,
    message_key varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                     -- 수신 메시지 키 (ERP 수신)
    is_warning  boolean NOT NULL DEFAULT false,
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT fk_interface_job_error_job_id FOREIGN KEY (job_id) REFERENCES interface_job(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_if_job_error_job ON interface_job_error (job_id, row_no);
CREATE INDEX ix_if_job_error_msgkey ON interface_job_error (tenant_id, message_key);

-- 수신 메시지 처리 기록 (ERP 수신 멱등성, BR-IF-05)
CREATE TABLE erp_inbound_message (
    id             uuid         PRIMARY KEY,
    tenant_id      uuid NOT NULL,
    source_system  varchar(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    entity         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    message_key    varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    job_id         uuid,
    result         varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    response       json NOT NULL DEFAULT '{}',
    processed_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT uq_erp_inbound UNIQUE (tenant_id, source_system, entity, message_key),
    CONSTRAINT ck_erp_inbound_result CHECK (result IN ('OK','ERROR')),
    CONSTRAINT fk_erp_inbound_message_job_id FOREIGN KEY (job_id) REFERENCES interface_job(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE erp_outbound (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid,
    message_key      varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    event_id         uuid NOT NULL,
    event_type       varchar(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    target           varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    aggregate_id     uuid NOT NULL,           -- 순서 보장 키 (작업지시·LOT·입고 등)
    occurred_at      datetime(6) NOT NULL,
    adapter          varchar(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    payload          json NOT NULL,
    status           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
    attempts         int NOT NULL DEFAULT 0,
    next_attempt_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    last_error_code  varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    last_error       text,
    sent_at          datetime(6),
    erp_response     json,
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT uq_erp_outbound_event UNIQUE (event_id, target),
    CONSTRAINT uq_erp_outbound_key UNIQUE (tenant_id, message_key),
    CONSTRAINT ck_erp_outbound_status CHECK (status IN ('PENDING','SENT','FAILED','SKIPPED')),
    CONSTRAINT ck_erp_outbound_target CHECK (target IN ('RECEIPT','CONSUMPTION','PRODUCTION_REPORT','PRODUCTION_RECEIPT','PRODUCTION_REVERSAL','ADJUSTMENT','SHIPMENT','WORK_ORDER_STATUS')),
    CONSTRAINT fk_erp_outbound_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_erp_outbound_event_id FOREIGN KEY (event_id) REFERENCES outbox_event(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_erp_outbound_pending ON erp_outbound (next_attempt_at, occurred_at);
CREATE INDEX ix_erp_outbound_agg ON erp_outbound (tenant_id, aggregate_id, occurred_at);

-- ============ IF-F05: 라벨·출력 ============
CREATE TABLE printer (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid NOT NULL,
    printer_code     varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    printer_name     varchar(100) NOT NULL,
    printer_type     varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    connection_type  varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    host             varchar(200),
    port             int,
    dpi              int NOT NULL DEFAULT 203,
    location_note    varchar(200),
    is_default       boolean NOT NULL DEFAULT false,
    is_active        boolean NOT NULL DEFAULT true,
    ext              json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_printer_code UNIQUE (tenant_id, site_id, printer_code),
    CONSTRAINT ck_printer_type CHECK (printer_type IN ('ZPL','PDF')),
    CONSTRAINT ck_printer_conn CHECK (connection_type IN ('TCP','PDF_SERVER','LOCAL')),
    CONSTRAINT ck_printer_port CHECK (port IS NULL OR port BETWEEN 1 AND 65535),
    CONSTRAINT ck_printer_dpi CHECK (dpi IN (203, 300, 600)),
    CONSTRAINT fk_printer_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE printer
    ADD COLUMN uk_printer_default varchar(74) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_default AND is_active, CONCAT_WS('|', tenant_id, site_id), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_printer_default (uk_printer_default);

CREATE TABLE label_template (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid NOT NULL,
    template_code   varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    template_name   varchar(100) NOT NULL,
    target          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    format          varchar(5) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    lang            varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                     -- NULL = 모든 언어
    width_mm        decimal(6,1) NOT NULL,
    height_mm       decimal(6,1) NOT NULL,
    barcode_symbology varchar(12) CHARACTER SET ascii COLLATE ascii_bin,
    body            text         NOT NULL,
    default_printer_id uuid,
    is_default      boolean NOT NULL DEFAULT false,
    is_active       boolean NOT NULL DEFAULT true,
    ext             json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_label_template_code UNIQUE (tenant_id, template_code),
    CONSTRAINT ck_label_template_target CHECK (target IN ('LOT_RM','LOT_SF','LOT_FG','RUN_CARD','EQUIPMENT','LOCATION','WORKER_BADGE','WORK_ORDER','BOX')),
    CONSTRAINT ck_label_template_format CHECK (format IN ('ZPL','PDF')),
    CONSTRAINT ck_label_template_size CHECK (width_mm > 0 AND height_mm > 0),
    CONSTRAINT ck_label_template_symb CHECK (barcode_symbology IS NULL OR barcode_symbology IN ('QR','CODE128','DATAMATRIX')),
    CONSTRAINT fk_label_template_default_printer_id FOREIGN KEY (default_printer_id) REFERENCES printer(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE label_template
    ADD COLUMN uk_label_template_default varchar(111) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_default AND is_active, CONCAT_WS('|', tenant_id, target, COALESCE(lang, '*')), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_label_template_default (uk_label_template_default);

CREATE TABLE print_job (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid NOT NULL,
    site_id         uuid NOT NULL,
    ref_type        varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    ref_id          uuid NOT NULL,
    ref_no          varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    template_id     uuid,
    printer_id      uuid,
    lang            varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    copies          int NOT NULL DEFAULT 1,
    status          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    attempts        int NOT NULL DEFAULT 0,
    error_code      varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    error_message   text,
    printed_at      datetime(6),
    client_request_id varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT ck_print_job_ref CHECK (ref_type IN ('EQUIPMENT','LOCATION','WORKER_BADGE','WORK_ORDER','BOX')),
    CONSTRAINT ck_print_job_copies CHECK (copies BETWEEN 1 AND 99),
    CONSTRAINT ck_print_job_status CHECK (status IN ('REQUESTED','PRINTED','FAILED','CANCELLED')),
    CONSTRAINT ck_print_job_printed CHECK (status <> 'PRINTED' OR printed_at IS NOT NULL),
    CONSTRAINT fk_print_job_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_print_job_template_id FOREIGN KEY (template_id) REFERENCES label_template(id),
    CONSTRAINT fk_print_job_printer_id FOREIGN KEY (printer_id) REFERENCES printer(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_print_job_ref ON print_job (tenant_id, ref_type, ref_id, created_at DESC);
CREATE INDEX ix_print_job_status ON print_job (tenant_id, status);
```

---

## 15. 테스트 시나리오

| ID | 시나리오 | 기대 결과 |
|---|---|---|
| TS-IF-01 | 품목 엑셀 100행(정상) 업로드 | job SUCCESS, success 100, MD 품목 100건 생성 |
| TS-IF-02 | 100행 중 3행 오류, `commitUnit=ROW` | job PARTIAL, success 97, 행 오류 3건(행 번호·컬럼·코드), 오류 파일 생성 |
| TS-IF-03 | 같은 파일, `commitUnit=ALL` | 오류 3건이면 job FAILED, 저장된 행 없음 |
| TS-IF-04 | `dryRun = true` | 저장 없이 오류만 반환, job 기록됨 |
| TS-IF-05 | 머리글이 양식과 다른 파일 | IF-E003, 저장 없음 |
| TS-IF-06 | 같은 파일 10분 안 재업로드 | IF-E007 경고, `confirmWarnings`로 진행 가능 |
| TS-IF-07 | 권한 없는 사용자가 MD 품목 업로드 | PLT-E002 (소유 파트 권한 그대로) |
| TS-IF-08 | ERP 작업지시 REST 푸시, 새 `erp_order_no` | WO 생성(source ERP), 응답 OK |
| TS-IF-09 | 같은 `messageKey`로 재전송 | 저장된 응답을 그대로 반환, WO 중복 생성 없음 |
| TS-IF-10 | 같은 `erp_order_no` 다른 `messageKey`(수정) | WO 갱신(확정 전), 확정 후 수량 변경은 WO 규칙대로 오류 |
| TS-IF-11 | `WipOperationReported` 발행, ERP 송신 켬 | `erp_outbound` 1건 PENDING → 전송 → SENT |
| TS-IF-12 | ERP 응답 오류 10회 | FAILED, `InterfaceJobFailed` 발행, 현장 실적은 영향 없음 |
| TS-IF-13 | 같은 이벤트가 두 번 전달됨 | `erp_outbound` 1건 (`uq_erp_outbound_event`) |
| TS-IF-14 | 같은 작업지시의 앞 송신 FAILED | 뒤 송신은 PENDING으로 대기(strict order) |
| TS-IF-15 | `LabelPrintRequested` → ZPL 프린터 정상 | PRINTED, `lot_label_print.status = PRINTED` |
| TS-IF-16 | 프린터 연결 실패 | FAILED, LOT 라벨 이력 FAILED, 업무는 유지, 재출력 가능 |
| TS-IF-17 | 같은 `printId` 이벤트 중복 전달 | 한 번만 출력 |
| TS-IF-18 | 기본 템플릿 없음 | IF-E030, FAILED |
| TS-IF-19 | API 키 발급 | 원문 1회 표시, DB에는 해시만, 이후 조회엔 앞 8자리 |
| TS-IF-20 | 만료 키·scope 밖 API·허용 외 IP | IF-E021 / IF-E022 / IF-E023 |
| TS-IF-21 | 키 교체 후 24시간 안에 이전 키 | 허용, 24시간 후 거부 |
| TS-IF-22 | 다른 고객사 job 조회 | 저장소 기반 클래스가 `tenant_id` 조건을 붙여 0건 |
| TS-IF-23 | 엑셀 다운로드 100,001행 | IF-E005 |
| TS-IF-24 | 라벨 템플릿 변수 `{item_name}`, 언어 vi | 품목 번역(vi)이 있으면 그것, 없으면 기본 언어 |

---

## 16. 미결 사항

| ID | 내용 | 영향 | 상태 |
|---|---|---|---|
| OI-IF-01 | 기준 문서 §5에 없던 테이블(`erp_outbound`, `erp_inbound_message`, `print_job`)을 03 전체 운영명세서에 추가 | 03 §5 | 반영 필요 |
| OI-IF-02 | 1차에서 ERP 송신을 파일(CSV)로 할지 REST로 할지(고객사 ERP에 따라) | `if.erp_adapter` 기본값 | 파일럿 고객 확정 후 |
| OI-IF-03 | 실적 송신 단위(보고마다 / 공정 완료 시) | `if.erp_report_level` | 파일럿 고객 확정 후 |
| OI-IF-04 | 업로드 원본 파일 저장소(DB / 파일 서버 / 객체 저장소) | `file_ref` | 기술 스택과 함께 |
| OI-IF-05 | 검사성적서·고객 지정 라벨 양식(2차) | 템플릿 `target` 확장 | 2차 |
| OI-IF-06 | 저울·계측기 연동 방식(시리얼, 네트워크) | 확장 SPI | 2차 |
| OI-IF-07 | 프린터 직접 연결(TCP 9100)이 서버에서 불가한 환경(클라우드 배포)의 출력 에이전트 | `PrinterGateway` | 배포 형태 결정 후 |

---

## 17. 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 작성. 엑셀 공통, ERP 수신·송신, 라벨·문서 출력, 외부 API 키 정의. 추가 테이블 `erp_outbound`, `erp_inbound_message`, `print_job` |
| v1.1 | 2026-12-03 | DDL(§14)를 MariaDB 10.11 기준으로 변환해 실제 실행 검증 (FK 별도 선언, 조건부·NULL 유일 키는 생성 열, 불변 트리거 분리). PostgreSQL 전용 구문 제거 |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
