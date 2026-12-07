# FLOW-MD 기준정보 처리흐름

| 항목 | 내용 |
|---|---|
| 문서 ID | FLOW-MD |
| 버전 | v1.2 |
| 작성일 | 2026-12-03 |
| 상위 문서 | [03 전체 운영명세서](../03_전체명세/03_전체_운영명세서.md) |
| 관련 명세 | [SPEC-MD 기준정보 운영명세서](../05_파트명세/SPEC-MD_기준정보.md) |

> 모든 쓰기 흐름은 공통 파이프라인(인증 → 테넌트 설정 → 멱등성 → 검증 → 잠금 → 처리 → 감사로그 → outbox → 커밋)을 따른다. 아래 단계 표는 MD 고유 처리만 적는다.
> 단위·재고·작업지시 관련 검증은 `MasterDataValidator` SPI(SPEC-MD §3.3)로 UNIT·INV·WO 구현을 호출한다.

---

## 1. 처리흐름 목록

| ID | 이름 | 관련 기능 ID | 트리거 |
|---|---|---|---|
| FLOW-MD-01 | 기준정보 등록 순서 | MD-F01 ~ F12, UNIT-F01·F02 | 도입 초기 데이터 준비, 신규 공장·품목 추가 |
| FLOW-MD-02 | BOM 버전 승인 | MD-F03 | 기준정보 담당이 DRAFT BOM 승인 요청 |
| FLOW-MD-03 | 라우팅 등록·검증 | MD-F05 (MD-F04·F06·F07 참조) | 라우팅 저장·승인 요청 |
| FLOW-MD-04 | 엑셀 일괄 등록 | MD-F13, IF-F01 | 엑셀 업로드 |
| FLOW-MD-05 | 품목 비활성화 | MD-F01 | 단종·코드 정리 |

---

## 2. FLOW-MD-01 기준정보 등록 순서

### 목적
참조 관계 때문에 기준정보는 정해진 순서로 등록해야 한다. 앞 단계가 없으면 뒤 단계 저장이 `MD-E004`(참조 없음) 또는 `MD-E060`(엑셀 참조 코드 없음)으로 실패한다.

### 트리거
- 도입 초기 이관(엑셀 일괄 등록 FLOW-MD-04가 같은 순서로 시트를 처리).
- 신규 공장 추가, 신규 품목 양산 준비.

### 참여자
- 화면: W-MD-01 ~ W-MD-12, W-UNIT-01·02, W-PLT(사이트·공통코드·설정)
- 서비스: PLT(사이트, 공통코드, 설정, 다국어), MD 각 서비스, UNIT 단위·품목 단위 서비스
- 테이블: `site`, `code_value`, `config_value`, MD 소유 18개 테이블, `unit`, `item_unit`

### 흐름도

```mermaid
flowchart TD
    A["PLT 사이트·공통코드·설정"] --> B["MD-F06 작업장·라인"]
    B --> C["MD-F07 설비"]
    A --> D["MD-F08 창고·로케이션"]
    B --> D
    A --> E["MD-F11 거래처"]
    A --> F["UNIT-F01 단위 마스터"]
    F --> G["MD-F01 품목"]
    G --> H["UNIT-F02 품목 단위·환산"]
    G --> I["MD-F02 품목-사이트 정책"]
    D --> I
    A --> J["MD-F04 공정"]
    J --> K["MD-F05 라우팅 작성·승인"]
    C --> K
    H --> K
    I --> K
    H --> L["MD-F03 BOM 작성·승인"]
    K --> L
    K --> M["MD-F12 검사기준 작성·승인"]
    A --> N["MD-F09 근무조"]
    N --> O["MD-F09 작업자"]
    B --> O
    J --> P["MD-F10 불량코드"]
    L --> Q["기본 BOM·라우팅 지정 MD-F02"]
    M --> R["운영 시작 가능"]
    Q --> R
    O --> R
    P --> R
    E --> R
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 사이트(시간대·기본 언어), 공통코드(`ITEM_TYPE`, `INSP_TYPE`, `OP_CATEGORY`, `EQUIPMENT_TYPE`, `DEFECT_CATEGORY`), `md.default_*` 설정 | PLT · `site`, `code_value`, `config_value` | 이후 단계 MD-E010 |
| 2 | 작업장(AREA) → 라인(LINE). LINE은 AREA 소속 필수 | MD-F06 · `work_center` | MD-E042 계층 오류 |
| 3 | 설비(라인 소속) | MD-F07 · `equipment` | MD-E036 |
| 4 | 창고(기본 로케이션 자동) → 로케이션(라인 사이드는 라인 지정) | MD-F08 · `warehouse`, `location` | MD-E046 |
| 5 | 거래처 | MD-F11 · `partner` | MD-E001 |
| 6 | 단위 마스터(고객사 단위 SHOT, COIL 등) | UNIT-F01 · `unit` | UNIT 오류 |
| 7 | 품목(기준 단위) → 품목 단위·환산 | MD-F01 · `item`, `item_site`(자동) / UNIT-F02 · `item_unit` | UNIT 검증기 오류 |
| 8 | 품목-사이트 정책(LOT·검사·투입·불량·창고) | MD-F02 · `item_site` | MD-E012 ~ E016 |
| 9 | 공정 마스터 | MD-F04 · `operation` | MD-E001 |
| 10 | 라우팅 작성·승인 (FLOW-MD-03) | MD-F05 · `routing`, `routing_operation`, `routing_op_equipment` | MD-E035 ~ E039, UNIT-E005 |
| 11 | BOM 작성·승인 (FLOW-MD-02). 하위 품목부터(원자재 → 반제품 → 완제품) | MD-F03 · `bom_header`, `bom_line` | MD-E026 순환, MD-E034 경고 |
| 12 | 검사기준(수입·공정·최종) 작성·승인 | MD-F12 · `inspection_spec`, `inspection_spec_item` | MD-E055 ~ E058 |
| 13 | 근무조 → 작업자(사원증 출력) | MD-F09 · `shift`, `worker` | MD-E049, MD-E052 |
| 14 | 불량코드(공정별) | MD-F10 · `defect_code` | MD-E010 |
| 15 | 품목-사이트 기본 BOM·라우팅 지정(선택) | MD-F02 · `item_site` | MD-E016 |

### 트랜잭션·잠금
- 단계마다 독립 트랜잭션. 한 단계 실패가 이전 단계 결과를 되돌리지 않는다.
- 버전 문서 승인만 대상 행 잠금(BOM: `item` 행, 라우팅: `item_site` 행) — FLOW-MD-02·03.

### 생성·변경 데이터

| 테이블 | 내용 |
|---|---|
| MD 18개 테이블 | 신규 행 |
| `i18n_text` (PLT) | 이름 번역 |
| `audit_log` (PLT) | 등록·승인 이력 |
| `outbox_event` (PLT) | `MasterDataChanged` |

### 이벤트
- `MasterDataChanged` (단계마다, 엑셀은 업로드당 1건 `BULK`).

---

## 3. FLOW-MD-02 BOM 버전 승인

### 목적
DRAFT BOM을 검증해 APPROVED로 바꾸고, 같은 품목의 이전 승인본 유효기간을 겹치지 않게 정리한다. 승인 후 작업지시 확정(WO-F03)에서 이 BOM을 쓸 수 있다.

### 트리거
W-MD-03 "승인" 버튼 → `POST /api/v1/md/boms/{id}/approve` (`version`, `confirmWarnings`).

### 참여자
- 화면: W-MD-03 BOM 관리
- 서비스: `BomService.approve`, `MdVersionStateMachine`, `BomCycleChecker`, `MasterDataValidatorRegistry`(UNIT·WO 구현), PLT `AuditService`, `OutboxService`
- 테이블: `bom_header`, `bom_line`, `item`, `routing`, `routing_operation`

### 흐름도

```mermaid
flowchart TD
    A["승인 요청 version 포함"] --> B{"권한 MD_BOM_APPROVE"}
    B -->|아니오| E1["PLT-E002"]
    B -->|예| C["상위 품목 행 잠금 FOR UPDATE"]
    C --> D{"상태 DRAFT 이고 version 일치"}
    D -->|아니오| E2["MD-E005 또는 PLT-E015"]
    D -->|예| F{"라인 1건 이상"}
    F -->|아니오| E3["MD-E028"]
    F -->|예| G{"자기 승인 허용"}
    G -->|아니오| E4["MD-E029"]
    G -->|예| H["순환·깊이 검사"]
    H --> I{"순환 없음"}
    I -->|아니오| E5["MD-E026 경로 표시"]
    I -->|예| J["SPI 검증 UNIT 단위 환산"]
    J --> K{"오류 없음"}
    K -->|아니오| E6["UNIT-E001 등"]
    K -->|예| L["유효기간 겹침 검사"]
    L --> M{"이후 시작 승인본 있음"}
    M -->|예| E7["MD-E009"]
    M -->|아니오| N["경고 수집 MD-E033 MD-E034"]
    N --> O{"경고 있고 미확인"}
    O -->|예| W["409 warnings 반환"]
    O -->|아니오| P["이전 승인본 valid_to 자르기"]
    P --> Q["상태 APPROVED 승인자 기록"]
    Q --> R["감사로그 기록"]
    R --> S["MasterDataChanged APPROVED"]
    S --> T["커밋 후 응답"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 멱등성 확인 | PLT `IdempotencyService.run` | 처리 중 PLT-E013 |
| 2 | 상위 품목 `item` 행 `FOR UPDATE` (같은 품목 동시 승인 직렬화) | `item` | 5초 초과 PLT-E014 |
| 3 | 상태·버전 확인 | `MdVersionStateMachine` · `bom_header` | MD-E005 / PLT-E015 |
| 4 | 라인 수, 자기 승인 | `BomService` | MD-E028 / MD-E029 |
| 5 | 각 라인 하위 품목 활성·자기 참조 | `item`, `bom_line` | MD-E004 / MD-E023 |
| 6 | 라인마다 순환 검사(SPEC-MD §6.1 재귀 쿼리), 깊이 검사 | `BomCycleChecker` · `bom_header`, `bom_line` | MD-E026 / MD-E027 |
| 7 | SPI `validateApprove(BOM)` — UNIT: 헤더 기준 단위 = 품목 기준 단위, 라인 단위 환산 가능 | UNIT 구현 | UNIT-E001 / E002 |
| 8 | 유효기간 겹침: `valid_from ≥ 새 valid_from`인 승인본 존재 여부 | `bom_header` | MD-E009 |
| 9 | 경고: 투입 공정이 라우팅에 없음, 하위 반제품 BOM 미승인 | `routing_operation`, `bom_header` | 409 + warnings |
| 10 | 이전 승인본 중 `valid_from < 새 valid_from`이고 겹치는 것의 `valid_to = 새 valid_from − 1일` | `bom_header` UPDATE | – |
| 11 | `status = APPROVED`, `approved_by/at`, `version + 1` | `bom_header` UPDATE | – |
| 12 | 감사로그(승인본, 잘린 이전본) | PLT `AuditService.record` | 롤백 |
| 13 | `MasterDataChanged{entityType: BOM, changeType: APPROVED, revNo}` | PLT `OutboxService.append` | 롤백 |

### 트랜잭션·잠금
- 한 트랜잭션. 잠금은 `item`(상위 품목) 1행. 이전 승인본 UPDATE는 같은 품목이므로 추가 교착 위험 없음.
- 순환 검사는 잠금 없이 읽는다. 동시에 다른 품목 BOM이 승인되어 순환이 생기는 경우를 막기 위해, 승인 시 **순환 경로상의 모든 품목**이 아니라 상위 품목만 잠근다는 한계가 있다 → 일 1회 정합성 점검(전체 BOM 순환 검사 배치, 2차)으로 보완.

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `bom_header` | 대상 행 APPROVED, 이전 승인본 `valid_to` 변경 |
| `audit_log` | 1~2건 |
| `outbox_event` | 1건 |
| `client_request_log` | 1건 |

### 이벤트
- 발행: `MasterDataChanged(BOM, APPROVED)`. 구독: UNIT 캐시 무효화. 이미 확정된 작업지시는 스냅샷을 쓰므로 반응하지 않는다.

### 순서도 (sequenceDiagram)

```mermaid
sequenceDiagram
    participant U as W-MD-03
    participant API as MD API
    participant B as BomService
    participant V as ValidatorRegistry
    participant UNIT as UnitMasterDataValidator
    participant DB as MariaDB
    participant P as PLT Audit Outbox
    U->>API: POST boms id approve
    API->>B: approve(id, version, confirmWarnings)
    B->>DB: SELECT item FOR UPDATE
    B->>DB: bom_header bom_line 조회
    B->>B: 상태 버전 라인 자기승인 검사
    B->>DB: 순환 검사 재귀 쿼리
    B->>V: validateApprove(BOM)
    V->>UNIT: 단위 환산 검사
    UNIT-->>V: violations
    V-->>B: 오류 경고 목록
    alt 오류 있음
        B-->>API: 오류 코드
    else 경고 미확인
        B-->>API: 409 warnings
    else 통과
        B->>DB: 이전 승인본 valid_to 수정
        B->>DB: status APPROVED
        B->>P: AuditService.record
        B->>P: OutboxService.append MasterDataChanged
        B-->>API: 200 APPROVED truncatedRevisions
    end
    API-->>U: 응답
```

---

## 4. FLOW-MD-03 라우팅 등록·검증

### 목적
품목·사이트의 공정 순서를 저장하고 승인한다. 수행 범위(AREA 필수, 라인·허용 설비 선택)·단위·생산입고 위치·공정검사 기준이 현장에서 문제없이 쓰이도록 저장·승인 시점에 검증한다.

### 트리거
W-MD-05 저장(`POST/PATCH /api/v1/md/routings`) → 승인(`POST /routings/{id}/approve`).

### 참여자
- 화면: W-MD-05 라우팅 관리
- 서비스: `RoutingService.save/approve`, `MasterDataValidatorRegistry`(UNIT·WO), PLT `AuditService`, `OutboxService`
- 테이블: `routing`, `routing_operation`, `routing_op_equipment`, `operation`, `work_center`, `equipment`, `warehouse`, `location`, `item_site`, `inspection_spec`, `bom_line`

### 흐름도

```mermaid
flowchart TD
    A["라우팅 저장 요청"] --> B{"DRAFT 또는 신규"}
    B -->|아니오| E1["MD-E005"]
    B -->|예| C{"품목 SF FG 이고 item_site 있음"}
    C -->|아니오| E2["MD-E022 또는 MD-E017"]
    C -->|예| D{"공정 순번 유일 양수"}
    D -->|아니오| E3["MD-E035"]
    D -->|예| F{"AREA 필수, 라인이 있으면 그 AREA 소속 LINE"}
    F -->|아니오| E4["MD-E036"]
    F -->|예| G{"허용 설비가 공정 범위 소속"}
    G -->|아니오| E5["MD-E037"]
    G -->|예| H["SPI 공정 단위 환산 검사"]
    H --> I{"환산 가능"}
    I -->|아니오| E6["UNIT-E005"]
    I -->|예| J["마지막 공정 생산입고 지점 자동 설정"]
    J --> K["DRAFT 저장"]
    K --> L["승인 요청"]
    L --> M{"공정 1개 이상 입고 위치 결정"}
    M -->|아니오| E7["MD-E039 또는 MD-E038"]
    M -->|예| N["경고 검사 검사기준 BOM 공정"]
    N --> O{"경고 확인됨"}
    O -->|아니오| W["409 MD-E041 MD-E033"]
    O -->|예| P["이전 승인본 유효기간 정리"]
    P --> Q["APPROVED 감사로그 이벤트"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 저장: 상태 확인(DRAFT·신규), `rev_no = max + 1`(신규) | `RoutingService` · `routing` | MD-E005 |
| 2 | 품목 분류·활성, 이 사이트 `item_site` 존재 | `item`, `item_site` | MD-E022 / MD-E017 |
| 3 | 공정 행 검증: 순번, 공정 활성, AREA(필수)·라인(선택, 그 AREA 소속 LINE), 허용 설비(선택, 범위 소속)·기본 설비 1개, 생산입고 창고·로케이션 | `operation`, `work_center`, `equipment`, `warehouse`, `location` | MD-E035 / E004 / E036 / E037 / E015 |
| 4 | SPI `validateSave(ROUTING)` — `op_unit_id` 환산 | UNIT 구현 | UNIT-E005 |
| 5 | 마지막 순번 공정 `is_receipt_point = true`, 나머지 false | `routing_operation` | – |
| 6 | 공정·허용 설비 전체 교체 저장(DRAFT는 기존 행 삭제 후 INSERT) | `routing_operation`, `routing_op_equipment` | 롤백 |
| 7 | 승인: `item_site` 행 `FOR UPDATE` | `item_site` | PLT-E014 |
| 8 | 저장 검증 재수행 + 공정 1개 이상, 생산입고 위치(공정 값 → `item_site.default_warehouse_id`) | `RoutingService` | MD-E039 / MD-E038 |
| 9 | 경고: `qc_required` 공정의 IN_PROCESS 검사기준 없음, 유효 BOM 라인 `op_seq` 불일치 | `inspection_spec`, `bom_line` | 409 MD-E041 / MD-E033 |
| 10 | 자기 승인 제한, 유효기간 겹침 | `routing` | MD-E029 / MD-E009 |
| 11 | 이전 승인본 `valid_to` 정리, APPROVED, 감사로그, `MasterDataChanged(ROUTING, APPROVED)` | `routing`, PLT | 롤백 |

### 트랜잭션·잠금
- 저장·승인 각각 한 트랜잭션. 승인은 `item_site`(품목·사이트) 1행 잠금으로 같은 품목·사이트 동시 승인을 직렬화한다.
- AREA·라인·설비 검증은 읽기만 한다. 승인 후 설비의 라인이 바뀌어 라우팅 공정 범위를 벗어나면 MD-F07이 차단한다(MD-E037).

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `routing` | 신규·수정, 승인 시 상태·승인자, 이전 승인본 `valid_to` |
| `routing_operation` | DRAFT 저장 시 전체 교체 |
| `routing_op_equipment` | DRAFT 저장 시 전체 교체 |
| `audit_log`, `outbox_event` | 저장·승인마다 |

### 이벤트
- `MasterDataChanged(ROUTING, CREATED|UPDATED|APPROVED)`.
- 승인된 라우팅은 WO-F03 확정 시 `wo_operation`으로 복사된다(이벤트가 아니라 WO가 `MdQuery.effectiveRouting` 호출).

---

## 5. FLOW-MD-04 엑셀 일괄 등록

### 목적
도입 초기에 대량의 기준정보를 엑셀로 등록한다. 파일 처리는 IF-F01, 행 검증·저장은 MD 서비스가 화면 등록과 같은 규칙으로 한다.

### 트리거
W-MD-12에서 템플릿 선택 후 업로드 → `POST /api/v1/if/excel-imports` (`entity`, `mode`, `dryRun`, `approve`, `confirmWarnings`).

### 참여자
- 화면: W-MD-12 (IF 업로드 공통 화면)
- 서비스: IF `ExcelImportService`(IF-F01), MD `MdImportService.importRows`, MD 각 기능 서비스, PLT `OutboxService`
- 테이블: `interface_job`, `interface_job_error`(IF), MD 대상 테이블

### 흐름도

```mermaid
flowchart TD
    A["템플릿 다운로드 작성"] --> B["파일 업로드"]
    B --> C["IF 작업 등록 QUEUED"]
    C --> D{"양식 시트 컬럼 일치"}
    D -->|아니오| E1["FAILED 양식 오류"]
    D -->|예| F{"행 수 한도 이내"}
    F -->|아니오| E2["MD-E059"]
    F -->|예| G["시트를 등록 순서로 정렬"]
    G --> H["행 또는 문서 단위 반복"]
    H --> I["코드를 id로 변환"]
    I --> J{"참조 코드 있음"}
    J -->|아니오| K["행 오류 MD-E060"]
    J -->|예| L["MD 기능 서비스 검증 저장"]
    L --> M{"성공"}
    M -->|아니오| K
    M -->|예| N{"dryRun"}
    N -->|예| O["롤백 성공 집계"]
    N -->|아니오| P["커밋 성공 집계"]
    K --> Q{"다음 행 있음"}
    O --> Q
    P --> Q
    Q -->|예| H
    Q -->|아니오| R["MasterDataChanged BULK"]
    R --> S["작업 상태 SUCCESS PARTIAL FAILED"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 파일 저장, 작업 등록(QUEUED → RUNNING) | IF-F01 · `interface_job` | IF 오류 코드 |
| 2 | 시트·헤더 검증(템플릿 버전 일치), 행 수 한도 | IF-F01 + `MdImportService` | FAILED / MD-E059 |
| 3 | 시트를 FLOW-MD-01 순서로 정렬(작업장 → … → 불량코드) | `MdImportService` | – |
| 4 | 행을 문서 단위로 묶음(BOM: 상위 품목+리비전, 라우팅: 품목+리비전, 검사기준: 품목+유형+공정) | `MdImportService` | – |
| 5 | 참조 코드 → id 변환(DB + 같은 업로드에서 먼저 만든 코드 캐시) | `MdImportService` | 행 오류 MD-E060 |
| 6 | 해당 기능 서비스 호출(`ItemService.create` 등). 모드 `INSERT_ONLY`는 기존 코드면 MD-E001, `UPSERT`는 수정(`version` 무시, 최신 행 기준) | MD-F01 ~ F12 | 행 오류(각 코드) |
| 7 | `approve = true`면 버전 문서 승인 시도(권한 확인) | `BomService.approve` 등 | DRAFT 유지 + 행 오류 |
| 8 | 커밋 단위: `ROW`(행·문서마다 SAVEPOINT 또는 개별 트랜잭션) / `ALL`(전체 한 트랜잭션, 오류 1건이면 전체 롤백). `dryRun`은 항상 롤백 | `MdImportService` | – |
| 9 | 오류 행 기록(행 번호, 컬럼, 코드, 메시지) | IF-F01 · `interface_job_error` | – |
| 10 | 업로드 1건당 `MasterDataChanged{changeType: BULK, entityType, count}` | PLT `OutboxService` | – |
| 11 | 결과 집계 → 작업 상태(SUCCESS / PARTIAL / FAILED), 오류 표시 엑셀 생성 | IF-F01 | – |

### 트랜잭션·잠금
- `ROW` 모드: 행(또는 문서)마다 독립 트랜잭션. 앞 행 실패가 뒤 행에 영향 없음. 단, 앞 행에서 실패한 코드를 참조하는 뒤 행은 MD-E060.
- `ALL` 모드: 한 트랜잭션. 대량이면 잠금 시간이 길어지므로 `md.import_max_rows` 이하에서만 사용 권장.
- IF 작업 이력(`interface_job`)은 MD 트랜잭션과 분리해 항상 남긴다.

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `interface_job`, `interface_job_error` (IF) | 작업·오류 행 |
| MD 대상 테이블 | 성공 행 INSERT/UPDATE (`source = 'EXCEL'`인 테이블은 표시) |
| `i18n_text` (PLT) | `name_en` 등 번역 열 |
| `audit_log` (PLT) | 행마다 |
| `outbox_event` (PLT) | 업로드당 1건 |

### 이벤트
- 발행: `MasterDataChanged(BULK)`. IF는 실패 시 `InterfaceJobFailed`를 발행(IF 문서).

### 순서도 (sequenceDiagram)

```mermaid
sequenceDiagram
    participant U as W-MD-12
    participant IF as IF ExcelImportService
    participant MI as MdImportService
    participant S as MD 기능 서비스
    participant DB as MariaDB
    U->>IF: 업로드 entity mode dryRun
    IF->>DB: interface_job QUEUED
    IF->>IF: 시트 해석 행 분리
    IF->>MI: importRows(entity, rows, mode, dryRun)
    MI->>MI: 시트 정렬 문서 묶음
    loop 행 또는 문서마다
        MI->>DB: 참조 코드 조회
        MI->>S: create 또는 update
        S->>DB: 검증 후 저장
        alt 실패
            S-->>MI: 오류 코드
            MI-->>IF: 행 오류
        else 성공
            S-->>MI: id
        end
    end
    MI->>DB: outbox MasterDataChanged BULK
    MI-->>IF: total success failed warnings
    IF->>DB: interface_job_error 기록 상태 갱신
    IF-->>U: 결과 오류 행 엑셀
```

---

## 6. FLOW-MD-05 품목 비활성화

### 목적
단종 품목을 새 업무에 쓰지 못하게 한다. 이미 있는 재고·진행 중 작업지시는 계속 처리할 수 있어야 하므로 삭제하지 않고 비활성으로 한다.

### 트리거
W-MD-01 "비활성" → `POST /api/v1/md/items/{id}/deactivate` (`version`, `reason`, `confirmWarnings`).

### 참여자
- 화면: W-MD-01 품목 관리
- 서비스: `ItemService.deactivate`, `MasterDataValidatorRegistry`(INV·WO 구현), PLT `ConfigService`, `AuditService`, `OutboxService`
- 테이블: `item`, `item_site`, `bom_line`, `bom_header` (조회: `inventory_balance`, `work_order` — 각 검증기가 조회)

### 흐름도

```mermaid
flowchart TD
    A["비활성 요청 사유 포함"] --> B{"권한 MD_ITEM_EDIT"}
    B -->|아니오| E1["PLT-E002"]
    B -->|예| C{"version 일치 활성 상태"}
    C -->|아니오| E2["PLT-E015"]
    C -->|예| D["INV 검증 재고 잔량"]
    D --> F["WO 검증 진행 중 작업지시"]
    F --> G["사용처 검사 승인 BOM 하위"]
    G --> H{"사용 중 있음"}
    H -->|아니오| L["item 비활성"]
    H -->|예| I{"deactivate_check BLOCK"}
    I -->|예| E3["MD-E020"]
    I -->|아니오| J{"confirmWarnings"}
    J -->|아니오| W["409 MD-E021 사용처 목록"]
    J -->|예| L
    L --> M["item_site 모두 비활성"]
    M --> N["감사로그 사유"]
    N --> O["MasterDataChanged DEACTIVATED"]
```

### 처리 단계

| No | 처리 | 담당 서비스·테이블 | 실패 시 |
|---|---|---|---|
| 1 | 권한, `version`, 현재 활성 확인 | `ItemService` · `item` | PLT-E002 / PLT-E015 |
| 2 | SPI `validateDeactivate(ITEM)` — INV: 사이트별 재고 잔량 합계 | INV 구현 · `inventory_balance` 조회 | WARN |
| 3 | SPI — WO: RELEASED·IN_PROGRESS·ON_HOLD 작업지시(생산 품목 또는 자재) | WO 구현 · `work_order`, `wo_material` 조회 | WARN |
| 4 | 사용처: 이 품목을 하위로 쓰는 APPROVED BOM(유효기간 진행 중) | `bom_line`, `bom_header` | WARN MD-E021 |
| 5 | `md.deactivate_check = BLOCK`이면 WARN을 ERROR로 | PLT `ConfigService.get` | MD-E020 |
| 6 | 경고가 있고 `confirmWarnings`가 아니면 409 + 사용처 목록 | – | 409 |
| 7 | `item.is_active = false`, 모든 `item_site.is_active = false` | `item`, `item_site` UPDATE | 롤백 |
| 8 | 감사로그(사유, 경고 목록 포함) | PLT `AuditService.record` | 롤백 |
| 9 | `MasterDataChanged(ITEM, DEACTIVATED)` | PLT `OutboxService.append` | 롤백 |

### 비활성 후 영향

| 업무 | 동작 |
|---|---|
| 새 작업지시 생성(WO-F01), 입고 등록(INV-F01), BOM 라인 추가, 라우팅 작성 | 차단 (MD-E004) |
| 이미 확정된 작업지시의 투입·실적 | 계속 가능 (스냅샷) |
| 남은 재고 LOT 이동·출하·조정·폐기 | 계속 가능 |
| 이 품목을 하위로 쓰는 승인 BOM | 상태 유지. 새 작업지시 확정 시 WO가 자재 비활성 경고·차단(WO 문서 규칙) |
| 다시 활성 | `POST /items/{id}/activate` — `item_site`는 자동으로 되살리지 않고 사이트별로 활성 |

### 트랜잭션·잠금
- 한 트랜잭션. `item` 행은 낙관적 잠금(`version`)으로 충분하다. 검증기는 조회만 한다.
- 비활성 직후에도 다른 트랜잭션이 이미 읽은 품목으로 문서를 만들 수 있다(경합 허용 범위). 문서 생성 서비스는 저장 직전에 활성 여부를 다시 확인한다.

### 생성·변경 데이터

| 테이블 | 변경 |
|---|---|
| `item` | `is_active = false`, `version + 1` |
| `item_site` | 해당 품목 전 사이트 `is_active = false` |
| `audit_log` | 1건(사유·경고) |
| `outbox_event` | 1건 |

### 이벤트
- `MasterDataChanged(ITEM, DEACTIVATED)` — UNIT·각 파트 캐시 무효화.

---

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v1.0 | 2026-12-03 | 통합본 최초 작성 |
| v1.0.1 | 2026-12-03 | PostgreSQL 전용 표현(ON CONFLICT, set_config, RLS 등)을 MariaDB 기준(INSERT IGNORE, ON DUPLICATE KEY UPDATE, 요청 컨텍스트)으로 정정 |
| v1.1 | 2026-12-07 | 라우팅 공정 수행 범위를 AREA 필수·라인·설비 선택으로 변경(D-MD-07) 반영(검증·스냅샷·작업 시작 흐름) |
| v1.2 | 2026-12-07 | 용어 변경: 단위 약어 uom을 unit으로 통일(테이블 unit·item_unit·unit_dimension·lot_unit_measure, 컬럼 *_unit_id·unit_code, UnitService, 파트 코드 UNIT, URL /api/v1/unit) |
