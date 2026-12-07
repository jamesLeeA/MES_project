-- MES Core 전체 스키마 (MariaDB 10.11, utf8mb4)
-- 자동 생성: docs/tools/build_schema.py — 직접 고치지 말고 각 SPEC 문서의 §14 DDL을 고친 뒤 다시 생성
-- 실행: mariadb --default-character-set=utf8mb4 <DB> < schema.sql  (트리거·프로시저가 DELIMITER 를 쓰므로 mariadb 클라이언트로 실행)
-- 사전 조건: 서버 문자 집합 utf8mb4, default_time_zone='+00:00' (docs/06_환경설정/mariadb-i18n.cnf)
SET NAMES utf8mb4;

-- ======================================================================
-- PLT  (SPEC-PLT_플랫폼공통.md)
-- ======================================================================
CREATE TABLE tenant (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    tenant_name        varchar(100) NOT NULL,
    default_lang       varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'ko',
    default_time_zone  varchar(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'Asia/Seoul',
    supported_langs    json NOT NULL DEFAULT '["ko","en"]',
    is_active          boolean NOT NULL DEFAULT true,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    ext                json NOT NULL DEFAULT '{}',
    CONSTRAINT uq_tenant_code UNIQUE (tenant_code),
    CONSTRAINT ck_tenant_code CHECK (tenant_code REGEXP '^[A-Z0-9_-]+$'),
    CONSTRAINT ck_tenant_lang CHECK (JSON_CONTAINS(supported_langs, JSON_QUOTE(default_lang)))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- tenant 는 tenant_id 가 없다: 자기 행(id)만 조회·수정, 생성·삭제는 시스템 컨텍스트만

-- 로그인 전(테넌트 미설정) 회사 코드 → 테넌트 ID 확인용. 소유자 권한으로 실행

CREATE TABLE site (
    id             uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id      uuid NOT NULL,
    site_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    site_name      varchar(100) NOT NULL,
    time_zone      varchar(50) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,              -- IANA 이름 (예: Asia/Seoul, Asia/Ho_Chi_Minh)
    default_lang   varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    country_code   char(2) CHARACTER SET ascii COLLATE ascii_bin,
    address        varchar(300),
    is_active      boolean NOT NULL DEFAULT true,
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    updated_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by     uuid NOT NULL,
    version        int NOT NULL DEFAULT 0,
    ext            json NOT NULL DEFAULT '{}',
    CONSTRAINT uq_site_code UNIQUE (tenant_id, site_code),
    CONSTRAINT ck_site_code CHECK (site_code REGEXP '^[A-Z0-9_-]+$'),
    CONSTRAINT fk_site_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE app_user (
    id                    uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id             uuid NOT NULL,
    login_id              varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_nopad_ci NOT NULL,
    user_name             varchar(100) NOT NULL,
    email                 varchar(200),
    password_hash         varchar(255) CHARACTER SET ascii COLLATE ascii_bin,                 -- argon2id 형식 문자열. API 전용 서비스 사용자는 NULL
    default_lang          varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                  -- NULL 이면 사이트 기본 언어
    default_site_id       uuid,
    worker_id             uuid,                         -- ref: worker(id)  (MD, 사원증 로그인 연결 · 선택)
    is_service_account    boolean NOT NULL DEFAULT false,  -- 외부 API(api_client)·공용 단말 계정
    is_active             boolean NOT NULL DEFAULT true,
    must_change_password  boolean NOT NULL DEFAULT true,
    failed_login_count    int NOT NULL DEFAULT 0,
    locked_until          datetime(6),
    password_changed_at   datetime(6),
    last_login_at         datetime(6),
    session_epoch         int NOT NULL DEFAULT 0,   -- 증가시키면 발급된 토큰 모두 무효
    created_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by            uuid NOT NULL,
    updated_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by            uuid NOT NULL,
    version               int NOT NULL DEFAULT 0,
    ext                   json NOT NULL DEFAULT '{}',
    CONSTRAINT ck_app_user_pw CHECK (is_service_account OR password_hash IS NOT NULL),
    CONSTRAINT fk_app_user_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_app_user_default_site_id FOREIGN KEY (default_site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE UNIQUE INDEX uq_app_user_login ON app_user (tenant_id, login_id);
CREATE INDEX ix_app_user_worker ON app_user (tenant_id, worker_id);

CREATE TABLE role (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id          uuid,     -- NULL = 시스템 기본 역할(템플릿)
    role_code          varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    role_name          varchar(100) NOT NULL,
    description        varchar(300),
    is_system          boolean NOT NULL DEFAULT false,    -- 기본 세트에서 복사된 역할 (코드 변경·삭제 금지)
    is_active          boolean NOT NULL DEFAULT true,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    uk_role_code varchar(78) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), role_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_role_code UNIQUE (uk_role_code),
    CONSTRAINT ck_role_code CHECK (role_code REGEXP '^[A-Z0-9_]+$'),
    CONSTRAINT fk_role_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE permission (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id          uuid,     -- NULL = 패키지 권한 (애플리케이션이 기동 시 등록)
    permission_code    varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- {PART}_{ACTION}
    part_code          varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- PLT, MD, UNIT, INV, LOT, WO, PRD, QC, IF, (확장 모듈)
    name_key           varchar(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- 화면 표시 메시지 키
    is_active          boolean NOT NULL DEFAULT true,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    uk_permission_code varchar(88) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), permission_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_permission_code UNIQUE (uk_permission_code),
    CONSTRAINT ck_permission_code CHECK (permission_code REGEXP '^[A-Z]+_[A-Z0-9_]+$'),
    CONSTRAINT fk_permission_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE role_permission (
    role_id        uuid NOT NULL,
    permission_id  uuid NOT NULL,
    tenant_id      uuid,          -- role.tenant_id 와 같은 값
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    PRIMARY KEY (role_id, permission_id),
    CONSTRAINT fk_role_permission_role_id FOREIGN KEY (role_id) REFERENCES role(id),
    CONSTRAINT fk_role_permission_permission_id FOREIGN KEY (permission_id) REFERENCES permission(id),
    CONSTRAINT fk_role_permission_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_role_permission_perm ON role_permission (permission_id);

CREATE TABLE user_role (
    tenant_id   uuid NOT NULL,
    user_id     uuid NOT NULL,
    role_id     uuid NOT NULL,
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by  uuid NOT NULL,
    PRIMARY KEY (user_id, role_id),
    CONSTRAINT fk_user_role_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_user_role_user_id FOREIGN KEY (user_id) REFERENCES app_user(id),
    CONSTRAINT fk_user_role_role_id FOREIGN KEY (role_id) REFERENCES role(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_user_role_role ON user_role (tenant_id, role_id);

CREATE TABLE user_site (
    tenant_id   uuid NOT NULL,
    user_id     uuid NOT NULL,
    site_id     uuid NOT NULL,
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by  uuid NOT NULL,
    PRIMARY KEY (user_id, site_id),
    CONSTRAINT fk_user_site_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_user_site_user_id FOREIGN KEY (user_id) REFERENCES app_user(id),
    CONSTRAINT fk_user_site_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_user_site_site ON user_site (tenant_id, site_id);

CREATE TABLE code_group (
    id                   uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id            uuid,   -- NULL = 시스템 공통 그룹
    group_code           varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    group_name           varchar(100) NOT NULL,
    description          varchar(300),
    allow_tenant_values  boolean NOT NULL DEFAULT true,   -- 시스템 그룹에 테넌트 값 추가 허용
    is_active            boolean NOT NULL DEFAULT true,
    created_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by           uuid NOT NULL,
    updated_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by           uuid NOT NULL,
    version              int NOT NULL DEFAULT 0,
    ext                  json NOT NULL DEFAULT '{}',
    uk_code_group varchar(78) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), group_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_code_group UNIQUE (uk_code_group),
    CONSTRAINT ck_code_group_code CHECK (group_code REGEXP '^[A-Z0-9_]+$'),
    CONSTRAINT fk_code_group_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE code_value (
    id             uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id      uuid,         -- NULL = 시스템 공통 값
    code_group_id  uuid NOT NULL,
    value_code     varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    value_name     varchar(100) NOT NULL,                      -- 기본 언어 이름. 번역은 i18n_text(entity_type='CODE_VALUE')
    sort_order     int NOT NULL DEFAULT 0,
    attrs          json NOT NULL DEFAULT '{}',  -- 예: {"requiresMemo": true}
    is_active      boolean NOT NULL DEFAULT true,
    created_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by     uuid NOT NULL,
    updated_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by     uuid NOT NULL,
    version        int NOT NULL DEFAULT 0,
    uk_code_value varchar(115) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), code_group_id, value_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_code_value UNIQUE (uk_code_value),
    CONSTRAINT ck_code_value_code CHECK (value_code REGEXP '^[A-Z0-9_-]+$'),
    CONSTRAINT fk_code_value_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_code_value_code_group_id FOREIGN KEY (code_group_id) REFERENCES code_group(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_code_value_group ON code_value (code_group_id, sort_order);

CREATE TABLE i18n_text (
    id           uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id    uuid,           -- NULL = 시스템 공통 데이터 번역 (표준 단위 등)
    entity_type  varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                        -- ITEM, UNIT, CODE_VALUE, DEFECT_CODE, OPERATION ...
    entity_id    uuid NOT NULL,
    field        varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                        -- name, symbol, description ...
    lang         varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    value        text         NOT NULL,
    created_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by   uuid NOT NULL,
    updated_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by   uuid NOT NULL,
    version      int NOT NULL DEFAULT 0,
    uk_i18n_text varchar(167) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), entity_type, entity_id, field, lang)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_i18n_text UNIQUE (uk_i18n_text),
    CONSTRAINT ck_i18n_text_lang CHECK (lang REGEXP '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
    CONSTRAINT fk_i18n_text_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_i18n_text_entity ON i18n_text (entity_type, entity_id, lang);

CREATE TABLE i18n_message_override (
    id           uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id    uuid NOT NULL,
    message_key  varchar(150) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                        -- 예: wo.status.released
    lang         varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    value        text         NOT NULL,
    created_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by   uuid NOT NULL,
    updated_at   datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by   uuid NOT NULL,
    version      int NOT NULL DEFAULT 0,
    CONSTRAINT uq_i18n_msg_override UNIQUE (tenant_id, message_key, lang),
    CONSTRAINT ck_i18n_msg_lang CHECK (lang REGEXP '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$'),
    CONSTRAINT fk_i18n_message_override_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE config_value (
    id          uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id   uuid,            -- SYSTEM 범위만 NULL
    scope       varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                         -- SYSTEM / TENANT / SITE / ITEM_SITE
    site_id     uuid,              -- SITE, ITEM_SITE
    item_id     uuid,                                          -- ref: item(id)  (MD) ITEM_SITE 만
    config_key  varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                         -- {part}.{snake_key}
    value       json NOT NULL,
    memo        varchar(300),
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by  uuid NOT NULL,
    updated_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by  uuid NOT NULL,
    version     int NOT NULL DEFAULT 0,
    uk_config_value varchar(233) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), scope, IFNULL(CAST(site_id AS CHAR),'~'), IFNULL(CAST(item_id AS CHAR),'~'), config_key)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_config_value UNIQUE (uk_config_value),
    CONSTRAINT ck_config_scope CHECK (scope IN ('SYSTEM','TENANT','SITE','ITEM_SITE')),
    CONSTRAINT ck_config_scope_cols CHECK (
        (scope = 'SYSTEM'    AND tenant_id IS NULL     AND site_id IS NULL     AND item_id IS NULL) OR
        (scope = 'TENANT'    AND tenant_id IS NOT NULL AND site_id IS NULL     AND item_id IS NULL) OR
        (scope = 'SITE'      AND tenant_id IS NOT NULL AND site_id IS NOT NULL AND item_id IS NULL) OR
        (scope = 'ITEM_SITE' AND tenant_id IS NOT NULL AND site_id IS NOT NULL AND item_id IS NOT NULL)),
    CONSTRAINT ck_config_key CHECK (config_key REGEXP '^[a-z]+\\.[a-z0-9_]+$'),
    CONSTRAINT fk_config_value_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_config_value_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_config_lookup ON config_value (tenant_id, config_key);

CREATE TABLE numbering_rule (
    id            uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id     uuid,          -- NULL = 시스템 기본 규칙
    site_id       uuid,            -- NULL = 테넌트 공통
    target        varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                       -- LOT_RM, LOT_SF, LOT_FG, LOT_SPLIT, RECEIPT, WORK_ORDER ...
    pattern       varchar(100) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                       -- 예: {PFX}{YY}{MM}{DD}-{SEQ:4}
    prefix        varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                                 -- {PFX} 값
    reset_policy  varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DAILY',
    seq_start     int NOT NULL DEFAULT 1,
    description   varchar(300),
    is_active     boolean NOT NULL DEFAULT true,
    created_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by    uuid NOT NULL,
    updated_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by    uuid NOT NULL,
    version       int NOT NULL DEFAULT 0,
    uk_numbering_rule varchar(105) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), IFNULL(CAST(site_id AS CHAR),'~'), target)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_numbering_rule UNIQUE (uk_numbering_rule),
    CONSTRAINT ck_numbering_reset CHECK (reset_policy IN ('NONE','DAILY','MONTHLY','YEARLY','PARENT')),
    CONSTRAINT ck_numbering_site CHECK (site_id IS NULL OR tenant_id IS NOT NULL),
    CONSTRAINT ck_numbering_seq CHECK (pattern REGEXP '\\{SEQ:[1-9][0-9]?\\}' AND seq_start >= 0),
    CONSTRAINT ck_numbering_target CHECK (target REGEXP '^[A-Z][A-Z0-9_]*$'),
    CONSTRAINT fk_numbering_rule_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_numbering_rule_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE numbering_sequence (
    tenant_id   uuid NOT NULL,
    target      varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    scope_key   varchar(200) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                         -- 예: 'D:20261201' , 'D:20261201|S:HS' , 'P:S261202-0001'
    last_value  bigint       NOT NULL,
    created_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    PRIMARY KEY (tenant_id, target, scope_key),
    CONSTRAINT fk_numbering_sequence_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE audit_log (
    id                 uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id          uuid,     -- NULL = 시스템 범위 작업 (테넌트 생성, SYSTEM 설정)
    site_id            uuid,                                   -- 사이트 소속 대상일 때 (FK 없음: 이력 보존)
    entity_type        varchar(40) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- 테이블 이름 대문자 (ITEM, APP_USER, CONFIG_VALUE ...)
    entity_id          uuid,
    entity_no          varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                           -- 코드·번호 (검색용)
    action             varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- CREATE, UPDATE, DEACTIVATE, STATUS_FORCE, CANCEL ...
    before_data        json,
    after_data         json,
    changed_fields     json,
    reason_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    reason             text,
    actor_type         varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'USER',
    user_id            uuid,                                   -- 사용자 또는 api_client 서비스 사용자
    worker_id          uuid,                                   -- 단말 작업자 (있을 때)
    client_request_id  varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    ip_address         varchar(45) CHARACTER SET ascii COLLATE ascii_bin,
    user_agent         varchar(300),
    occurred_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT ck_audit_action CHECK (action REGEXP '^[A-Z][A-Z0-9_]*$'),
    CONSTRAINT ck_audit_actor CHECK (actor_type IN ('USER','API_CLIENT','SYSTEM')),
    CONSTRAINT fk_audit_log_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_audit_entity ON audit_log (tenant_id, entity_type, entity_id, occurred_at DESC);
CREATE INDEX ix_audit_time ON audit_log (tenant_id, occurred_at DESC);
CREATE INDEX ix_audit_user ON audit_log (tenant_id, user_id, occurred_at DESC);
-- 테넌트 행은 그 테넌트만, 시스템 행(tenant_id NULL)은 시스템 컨텍스트만 조회
DELIMITER //
CREATE TRIGGER tg_audit_log_no_update BEFORE UPDATE ON audit_log FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLT audit_log is append-only';
END//
CREATE TRIGGER tg_audit_log_no_delete BEFORE DELETE ON audit_log FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLT audit_log is append-only';
END//
DELIMITER ;

CREATE TABLE client_request_log (
    tenant_id          uuid NOT NULL,
    client_request_id  varchar(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    operation          varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- 예: PRD.reportOperation
    request_hash       char(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- 요청 본문 SHA-256 (같은 ID 다른 요청 검출)
    user_id            uuid NOT NULL,
    site_id            uuid,
    response_status    smallint,
    response           json,                                  -- 처리 완료 시 저장. 재요청 시 그대로 반환
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    completed_at       datetime(6),
    PRIMARY KEY (tenant_id, client_request_id),
    CONSTRAINT ck_crl_id CHECK (client_request_id REGEXP '^[0-9A-Za-z-]{8,64}$'),
    CONSTRAINT fk_client_request_log_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_crl_created ON client_request_log (created_at);

CREATE TABLE outbox_event (
    id                 uuid PRIMARY KEY DEFAULT uuid(),   -- = eventId
    tenant_id          uuid NOT NULL,
    site_id            uuid,
    event_type         varchar(60) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- PascalCase 과거형
    event_version      int NOT NULL DEFAULT 1,
    aggregate_type     varchar(30) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,                  -- LOT, WORK_ORDER, SHIPMENT ...
    aggregate_id       uuid NOT NULL,
    aggregate_no       varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    user_id            uuid,
    client_request_id  varchar(64) CHARACTER SET ascii COLLATE ascii_bin,                            -- 원인 요청 추적
    payload            json NOT NULL,                  -- 공통 페이로드 전체 (§4.12)
    occurred_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT ck_outbox_type CHECK (event_type REGEXP '^[A-Z][A-Za-z0-9]+$'),
    CONSTRAINT fk_outbox_event_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_outbox_event_agg ON outbox_event (tenant_id, aggregate_type, aggregate_id, occurred_at);
CREATE INDEX ix_outbox_event_type ON outbox_event (tenant_id, event_type, occurred_at);
DELIMITER //
CREATE TRIGGER tg_outbox_event_no_update BEFORE UPDATE ON outbox_event FOR EACH ROW
BEGIN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLT outbox_event is append-only';
END//
DELIMITER ;

-- 구독자별 전달 상태 (이벤트 1건 × 구독자 1건). 기준 문서 §5 에 추가 제안하는 테이블
CREATE TABLE outbox_delivery (
    id               uuid PRIMARY KEY DEFAULT uuid(),
    tenant_id        uuid NOT NULL,
    event_id         uuid NOT NULL,
    subscriber       varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                    -- 예: QC.IncomingInspectionRequester, IF.ErpOutbound
    aggregate_id     uuid NOT NULL,                    -- 순서 보장용 (outbox_event 복사)
    occurred_at      datetime(6) NOT NULL,                    -- 순서 보장용 (outbox_event 복사)
    status           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PENDING',
    attempts         int NOT NULL DEFAULT 0,
    next_attempt_at  datetime(6) NOT NULL DEFAULT current_timestamp(6),
    last_error_code  varchar(20) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    last_error       text,
    done_at          datetime(6),
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    CONSTRAINT uq_outbox_delivery UNIQUE (event_id, subscriber),
    CONSTRAINT ck_outbox_delivery_status CHECK (status IN ('PENDING','DONE','FAILED')),
    CONSTRAINT fk_outbox_delivery_tenant_id FOREIGN KEY (tenant_id) REFERENCES tenant(id),
    CONSTRAINT fk_outbox_delivery_event_id FOREIGN KEY (event_id) REFERENCES outbox_event(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_outbox_delivery_due ON outbox_delivery (next_attempt_at);
CREATE INDEX ix_outbox_delivery_order ON outbox_delivery (subscriber, aggregate_id, occurred_at);
CREATE INDEX ix_outbox_delivery_fail ON outbox_delivery (tenant_id, updated_at DESC);

-- =====================================================================
-- 14.7 시드 데이터 (시스템 공통 행만, tenant_id NULL)
--   created_by 의 00000000-0000-0000-0000-000000000000 = 시스템 사용자
-- =====================================================================
-- 기본 역할 템플릿 (테넌트 생성 시 테넌트 역할로 복사)
INSERT INTO role (tenant_id, role_code, role_name, description, is_system, created_by, updated_by)
SELECT NULL, v.code, v.name, v.descr, true,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'SYS_ADMIN' AS code, '시스템 관리자' AS name, '테넌트 생성, 시스템 설정 (패키지 공급사)' AS descr
  UNION ALL SELECT 'TENANT_ADMIN', '고객사 관리자', '사용자·권한·설정·기준정보 전체'
  UNION ALL SELECT 'MASTER_MGR', '기준정보 담당', '품목·BOM·라우팅·검사기준'
  UNION ALL SELECT 'PLANNER', '생산관리', '작업지시 생성·확정·마감'
  UNION ALL SELECT 'WAREHOUSE', '자재·창고', '입고, 이동, 불출, 출하, 조정 요청'
  UNION ALL SELECT 'OPERATOR', '작업자', '작업 시작, 투입, 실적'
  UNION ALL SELECT 'LEADER', '반장·조장', '작업자 업무 + 실적 취소, 작업지시 보류'
  UNION ALL SELECT 'QC', '품질', '검사, 판정, 보류·해제, 특채 요청'
  UNION ALL SELECT 'QC_MGR', '품질 관리자', '특채 승인, 불합격 처리 확정'
  UNION ALL SELECT 'VIEWER', '조회', '조회·리포트') AS v;

-- 시스템 기본 채번 규칙 (기준 문서 §4.16)
INSERT INTO numbering_rule (tenant_id, site_id, target, pattern, prefix, reset_policy, description, created_by, updated_by)
SELECT NULL, NULL, v.target, v.pattern, v.pfx, v.reset, v.descr,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'LOT_RM' AS target, '{PFX}{YY}{MM}{DD}-{SEQ:4}' AS pattern, 'R' AS pfx, 'DAILY' AS reset, '자재 LOT' AS descr
  UNION ALL SELECT 'LOT_SF', '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'S', 'DAILY', '반제품 LOT'
  UNION ALL SELECT 'LOT_FG', '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'P', 'DAILY', '완제품 LOT'
  UNION ALL SELECT 'LOT_SPLIT', '{PARENT}-{SEQ:2}', NULL, 'PARENT', '분할 LOT'
  UNION ALL SELECT 'RECEIPT', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'RC', 'DAILY', '입고'
  UNION ALL SELECT 'WORK_ORDER', '{PFX}-{YY}{MM}{DD}-{SEQ:3}', 'WO', 'DAILY', '작업지시'
  UNION ALL SELECT 'MAT_REQUEST', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'MR', 'DAILY', '자재 요청'
  UNION ALL SELECT 'INSP_REQUEST', '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'IR', 'DAILY', '검사 의뢰'
  UNION ALL SELECT 'SHIP_ORDER', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'SO', 'DAILY', '출하 지시'
  UNION ALL SELECT 'SHIPMENT', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'SH', 'DAILY', '출하'
  UNION ALL SELECT 'ADJUSTMENT', '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'AJ', 'DAILY', '재고 조정') AS v;

-- 시스템 공통코드 그룹 (값은 테넌트가 추가 가능)
INSERT INTO code_group (tenant_id, group_code, group_name, description, allow_tenant_values, created_by, updated_by)
SELECT NULL, v.code, v.name, v.descr, true,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'HOLD_REASON' AS code, '보류 사유' AS name, 'LOT·작업지시 보류' AS descr
  UNION ALL SELECT 'RELEASE_REASON', '보류 해제 사유', 'LOT·작업지시 보류 해제'
  UNION ALL SELECT 'CANCEL_REASON', '취소 사유', '실적·문서 취소'
  UNION ALL SELECT 'ADJUST_REASON', '재고 조정 사유', '재고 조정'
  UNION ALL SELECT 'SCRAP_REASON', '폐기 사유', '재고 폐기'
  UNION ALL SELECT 'REPRINT_REASON', '라벨 재발행 사유', 'LOT 라벨 재발행'
  UNION ALL SELECT 'DOWNTIME_REASON', '비가동 사유', '설비 비가동 (2차 OEE)') AS v;

INSERT INTO code_value (tenant_id, code_group_id, value_code, value_name, sort_order, created_by, updated_by)
SELECT NULL, g.id, v.code, v.name, v.ord,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT 'HOLD_REASON' AS grp, 'QUALITY_SUSPECT' AS code, '품질 의심' AS name, 10 AS ord
  UNION ALL SELECT 'HOLD_REASON', 'CUSTOMER_CLAIM', '고객 클레임', 20
  UNION ALL SELECT 'HOLD_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'RELEASE_REASON', 'INSPECTED_OK', '재검사 이상 없음', 10
  UNION ALL SELECT 'RELEASE_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'CANCEL_REASON', 'INPUT_ERROR', '입력 오류', 10
  UNION ALL SELECT 'CANCEL_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'ADJUST_REASON', 'COUNT_DIFF', '실사 차이', 10
  UNION ALL SELECT 'ADJUST_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'SCRAP_REASON', 'DAMAGED', '파손', 10
  UNION ALL SELECT 'SCRAP_REASON', 'EXPIRED', '유효기간 경과', 20
  UNION ALL SELECT 'SCRAP_REASON', 'OTHER', '기타', 99
  UNION ALL SELECT 'REPRINT_REASON', 'DAMAGED', '라벨 훼손', 10
  UNION ALL SELECT 'REPRINT_REASON', 'LOST', '라벨 분실', 20
  UNION ALL SELECT 'REPRINT_REASON', 'PRINT_FAILED', '출력 실패', 30
  UNION ALL SELECT 'REPRINT_REASON', 'OTHER', '기타', 99) AS v
JOIN code_group g ON g.group_code = v.grp AND g.tenant_id IS NULL;

-- ======================================================================
-- MD  (SPEC-MD_기준정보.md)
-- ======================================================================
-- ===== 공정 마스터 (테넌트 공통) =====
CREATE TABLE operation (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    op_code             varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    op_name             varchar(200) NOT NULL,              -- 기본 언어. 번역은 i18n_text(entity_type='OPERATION')
    op_category         varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                        -- 공통코드 OP_CATEGORY (PRESS, WELD, PAINT, ASSY, INJECTION ...)
    default_lot_policy  varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'KEEP',
    default_qc_required boolean NOT NULL DEFAULT false,
    description         text,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_operation_code UNIQUE (tenant_id, op_code),
    CONSTRAINT ck_operation_lot_policy CHECK (default_lot_policy IN ('KEEP','NEW_LOT'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 작업장·라인 (사이트 소속, 계층) =====
CREATE TABLE work_center (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    work_center_code    varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    work_center_name    varchar(200) NOT NULL,
    work_center_type    varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- AREA 작업장 / LINE 라인
    parent_id           uuid,
    sort_order          int NOT NULL DEFAULT 0,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_work_center_code UNIQUE (tenant_id, site_id, work_center_code),
    CONSTRAINT ck_work_center_type CHECK (work_center_type IN ('AREA','LINE')),
    CONSTRAINT ck_work_center_parent CHECK (parent_id IS NULL OR parent_id <> id),
    CONSTRAINT ck_work_center_level CHECK ((work_center_type = 'AREA' AND parent_id IS NULL) OR (work_center_type = 'LINE' AND parent_id IS NOT NULL)),   -- AREA 최상위, LINE은 AREA 소속 필수 (부모가 AREA 유형인지는 MD-E042)
    CONSTRAINT fk_work_center_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_work_center_parent_id FOREIGN KEY (parent_id) REFERENCES work_center(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_work_center_parent ON work_center (tenant_id, site_id, parent_id);

-- ===== 설비 =====
CREATE TABLE equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    work_center_id      uuid NOT NULL,   -- 소속 라인 (type = LINE)
    equipment_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,               -- 설비 라벨 바코드 값
    equipment_name      varchar(200) NOT NULL,
    equipment_type      varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                        -- 공통코드 EQUIPMENT_TYPE
    maker               varchar(100),
    model_no            varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    serial_no           varchar(100) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    install_date        date,
    is_active           boolean NOT NULL DEFAULT true,  -- ACTIVE / INACTIVE 는 is_active 로 표현
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_equipment_code UNIQUE (tenant_id, site_id, equipment_code),
    CONSTRAINT fk_equipment_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_equipment_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_equipment_wc ON equipment (tenant_id, work_center_id);

CREATE TABLE warehouse (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    warehouse_code      varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    warehouse_name      varchar(200) NOT NULL,
    warehouse_type      varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_warehouse_code UNIQUE (tenant_id, site_id, warehouse_code),
    CONSTRAINT ck_warehouse_type CHECK (warehouse_type IN
        ('RAW','WIP','FG','DEFECT','QUARANTINE','SUPPLIER_RETURN')),
    CONSTRAINT fk_warehouse_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE location (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,        -- warehouse.site_id 복사 (스캔 조회용)
    warehouse_id        uuid NOT NULL,
    location_code       varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,               -- 로케이션 라벨 바코드 값 (사이트 내 유일)
    location_name       varchar(200),
    is_line_side        boolean NOT NULL DEFAULT false, -- 라인 사이드(현장) 로케이션
    work_center_id      uuid,          -- 라인 사이드면 해당 라인
    is_default          boolean NOT NULL DEFAULT false, -- 창고 기본 로케이션 (창고 생성 시 자동)
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_location_code UNIQUE (tenant_id, site_id, location_code),
    CONSTRAINT ck_location_line_side CHECK (NOT is_line_side OR work_center_id IS NOT NULL),
    CONSTRAINT fk_location_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_location_warehouse_id FOREIGN KEY (warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_location_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_location_wh ON location (tenant_id, warehouse_id);
ALTER TABLE location
    ADD COLUMN uk_location_wh_default varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_default, warehouse_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_location_wh_default (uk_location_wh_default);
ALTER TABLE location
    ADD COLUMN uk_location_line_side varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_line_side AND is_active, work_center_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_location_line_side (uk_location_line_side);  -- BR-MD-15

CREATE TABLE shift (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    shift_code          varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    shift_name          varchar(100) NOT NULL,
    start_time          time        NOT NULL,               -- 사이트 현지 시각
    end_time            time        NOT NULL,
    crosses_midnight    boolean NOT NULL,               -- end_time <= start_time 이면 true. 업무 일자 = 시작일
    break_minutes       int NOT NULL DEFAULT 0,     -- 2차 OEE 계획 시간용
    sort_order          int NOT NULL DEFAULT 0,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_shift_code UNIQUE (tenant_id, site_id, shift_code),
    CONSTRAINT ck_shift_midnight CHECK (crosses_midnight = (end_time <= start_time)),
    CONSTRAINT ck_shift_break CHECK (break_minutes >= 0),
    CONSTRAINT fk_shift_site_id FOREIGN KEY (site_id) REFERENCES site(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE worker (
    id                     uuid        PRIMARY KEY,
    tenant_id              uuid NOT NULL,
    site_id                uuid NOT NULL,     -- 소속 공장
    worker_code            varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    worker_name            varchar(100) NOT NULL,
    badge_no               varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,            -- 사원증 바코드 값
    user_id                uuid,          -- 로그인 계정 (선택)
    default_lang           varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                     -- ko, en, vi ... NULL = 사이트 기본 언어
    default_work_center_id uuid,
    default_shift_id       uuid,
    is_active              boolean NOT NULL DEFAULT true,
    ext                    json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_worker_code  UNIQUE (tenant_id, worker_code),
    CONSTRAINT uq_worker_badge UNIQUE (tenant_id, badge_no),
    CONSTRAINT fk_worker_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_worker_user_id FOREIGN KEY (user_id) REFERENCES app_user(id),
    CONSTRAINT fk_worker_default_work_center_id FOREIGN KEY (default_work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_worker_default_shift_id FOREIGN KEY (default_shift_id) REFERENCES shift(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE worker
    ADD COLUMN uk_worker_user varchar(74) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(user_id IS NOT NULL, CONCAT_WS('|', tenant_id, user_id), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_worker_user (uk_worker_user);

CREATE TABLE partner (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    partner_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    partner_name        varchar(200) NOT NULL,
    partner_type        varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- SUPPLIER / CUSTOMER / BOTH
    erp_code            varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    biz_reg_no          varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    country_code        varchar(2) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    contact_name        varchar(100),
    phone               varchar(50),
    email               varchar(200),
    source              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_partner_code UNIQUE (tenant_id, partner_code),
    CONSTRAINT ck_partner_type CHECK (partner_type IN ('SUPPLIER','CUSTOMER','BOTH')),
    CONSTRAINT ck_partner_source CHECK (source IN ('MANUAL','EXCEL','ERP'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE partner
    ADD COLUMN uk_partner_erp varchar(74) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(erp_code IS NOT NULL, CONCAT_WS('|', tenant_id, erp_code), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_partner_erp (uk_partner_erp);

CREATE TABLE defect_code (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    defect_code         varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    defect_name         varchar(200) NOT NULL,
    defect_category     varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                        -- 공통코드 DEFECT_CATEGORY
    severity            varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                        -- MINOR / MAJOR / CRITICAL
    operation_id        uuid,            -- NULL = 모든 공정
    sort_order          int NOT NULL DEFAULT 0,
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_defect_code UNIQUE (tenant_id, defect_code),
    CONSTRAINT ck_defect_severity CHECK (severity IS NULL OR severity IN ('MINOR','MAJOR','CRITICAL')),
    CONSTRAINT fk_defect_code_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_defect_code_op ON defect_code (tenant_id, operation_id);

CREATE TABLE item (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    item_code           varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    item_name           varchar(200) NOT NULL,              -- 기본 언어. 번역은 i18n_text(entity_type='ITEM')
    item_type           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- 공통코드 ITEM_TYPE: RM / SF / FG + 고객사 추가
    item_class          varchar(2) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- LOT·재고 분류 RM / SF / FG (lot.lot_class 의 원천)
    spec                varchar(200),
    base_unit_id         uuid NOT NULL,               -- ref: unit(id)
    secondary_unit_id    uuid,                               -- ref: unit(id)
    catch_weight        boolean NOT NULL DEFAULT false,
    cw_expected_factor  decimal(38,18) CHECK (cw_expected_factor > 0),                           -- 1 기준 단위당 보조 단위 기대값
    cw_tolerance_pct    decimal(7,4),                             -- 3.0000 = ±3%
    lot_controlled      boolean NOT NULL DEFAULT true,  -- false 면 품목·사이트별 기본 LOT 사용
    shelf_life_days     int,
    customer_part_no    varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    drawing_no          varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    source              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    is_active           boolean NOT NULL DEFAULT true,
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_code UNIQUE (tenant_id, item_code),
    CONSTRAINT ck_item_class CHECK (item_class IN ('RM','SF','FG')),
    CONSTRAINT ck_item_std_type CHECK (item_type NOT IN ('RM','SF','FG') OR item_type = item_class),
    CONSTRAINT ck_item_cw CHECK (NOT catch_weight OR
        (secondary_unit_id IS NOT NULL AND cw_expected_factor IS NOT NULL AND cw_tolerance_pct IS NOT NULL)),
    CONSTRAINT ck_item_cw_pct CHECK (cw_tolerance_pct IS NULL OR cw_tolerance_pct >= 0),
    CONSTRAINT ck_item_shelf_life CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
    CONSTRAINT ck_item_source CHECK (source IN ('MANUAL','EXCEL','ERP'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_item_type ON item (tenant_id, item_type);
CREATE INDEX ix_item_customer_part ON item (tenant_id, customer_part_no);

CREATE TABLE bom_header (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    item_id             uuid NOT NULL,         -- 상위 품목
    rev_no              int NOT NULL,                             -- 품목별 1, 2, 3 ...
    status              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,                                             -- NULL = 무기한
    base_qty            decimal(18,6) NOT NULL DEFAULT 1,
    base_unit_id         uuid NOT NULL,                             -- ref: unit(id). 상위 품목 기준 단위
    description         text,
    change_reason       text,
    source              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    copied_from_id      uuid,
    approved_by         uuid,
    approved_at         datetime(6),
    obsoleted_by        uuid,
    obsoleted_at        datetime(6),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_bom_rev UNIQUE (tenant_id, item_id, rev_no),
    CONSTRAINT ck_bom_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_bom_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_bom_base_qty CHECK (base_qty > 0),
    CONSTRAINT ck_bom_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT ck_bom_source CHECK (source IN ('MANUAL','EXCEL','ERP')),
    CONSTRAINT fk_bom_header_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_bom_header_copied_from_id FOREIGN KEY (copied_from_id) REFERENCES bom_header(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_bom_item_status ON bom_header (tenant_id, item_id, status, valid_from);

CREATE TABLE bom_line (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    bom_id              uuid NOT NULL,
    line_no             int NOT NULL,               -- 10, 20, 30 ...
    child_item_id       uuid NOT NULL,               -- 하위 품목: 이 BOM의 상위 품목을 만들 때 투입하는 구성품 (설비·생산 라인과 무관)
    qty_per             decimal(18,6) NOT NULL,               -- base_qty 당 소요량 (unit_id 단위)
    unit_id              uuid NOT NULL,               -- ref: unit(id). 라인 소요량 단위
    loss_rate           decimal(7,4) NOT NULL DEFAULT 0,     -- 0.0300 = 3%
    op_seq              int,                            -- 투입 공정 (라우팅 op_seq). NULL = 첫 공정
    consumption_method  varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                        -- NULL = item_site 설정 따름. SCAN / BACKFLUSH
    memo                varchar(200),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_bom_line_no UNIQUE (bom_id, line_no),
    CONSTRAINT ck_bom_line_qty CHECK (qty_per > 0),
    CONSTRAINT ck_bom_line_loss CHECK (loss_rate >= 0 AND loss_rate < 1),
    CONSTRAINT ck_bom_line_op_seq CHECK (op_seq IS NULL OR op_seq > 0),
    CONSTRAINT ck_bom_line_method CHECK (consumption_method IS NULL OR consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT fk_bom_line_bom_id FOREIGN KEY (bom_id) REFERENCES bom_header(id),
    CONSTRAINT fk_bom_line_child_item_id FOREIGN KEY (child_item_id) REFERENCES item(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_bom_line_child ON bom_line (tenant_id, child_item_id);   -- 역전개(where-used)·순환 검사

CREATE TABLE routing (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    item_id             uuid NOT NULL,
    rev_no              int NOT NULL,
    status              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,
    description         text,
    change_reason       text,
    copied_from_id      uuid,
    approved_by         uuid,
    approved_at         datetime(6),
    obsoleted_by        uuid,
    obsoleted_at        datetime(6),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_rev UNIQUE (tenant_id, site_id, item_id, rev_no),
    CONSTRAINT ck_routing_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_routing_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_routing_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT fk_routing_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_routing_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_routing_copied_from_id FOREIGN KEY (copied_from_id) REFERENCES routing(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_routing_item_status ON routing (tenant_id, site_id, item_id, status, valid_from);

CREATE TABLE routing_operation (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    routing_id            uuid NOT NULL,
    op_seq                int NOT NULL,             -- 10, 20, 30 ...
    operation_id          uuid NOT NULL,
    area_id               uuid NOT NULL,   -- type = AREA. 수행 범위 (필수)
    work_center_id        uuid,            -- type = LINE, 그 AREA 소속. 선택 (NULL = AREA 안 어느 라인이든)
    lot_policy            varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'KEEP',
    allow_split           boolean NOT NULL DEFAULT true,
    allow_merge           boolean NOT NULL DEFAULT false,
    is_receipt_point      boolean NOT NULL DEFAULT false, -- 1차: 마지막 공정만 true (BR-MD-11, 서버 자동)
    qc_required           boolean NOT NULL DEFAULT false, -- 공정검사 의뢰 자동 생성
    op_unit_id             uuid,                             -- ref: unit(id). NULL = 품목 기준 단위
    std_cycle_sec         decimal(12,3),                    -- 2차 OEE: op_unit 1단위당 표준 시간(초)
    receipt_warehouse_id  uuid,
    receipt_location_id   uuid,
    description           text,
    ext                   json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_op_seq UNIQUE (routing_id, op_seq),
    CONSTRAINT ck_routing_op_seq CHECK (op_seq > 0),
    CONSTRAINT ck_routing_op_lot_policy CHECK (lot_policy IN ('KEEP','NEW_LOT')),
    CONSTRAINT ck_routing_op_cycle CHECK (std_cycle_sec IS NULL OR std_cycle_sec > 0),
    CONSTRAINT ck_routing_op_receipt CHECK (receipt_location_id IS NULL OR receipt_warehouse_id IS NOT NULL),
    CONSTRAINT fk_routing_operation_routing_id FOREIGN KEY (routing_id) REFERENCES routing(id),
    CONSTRAINT fk_routing_operation_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id),
    CONSTRAINT fk_routing_operation_area_id FOREIGN KEY (area_id) REFERENCES work_center(id),
    CONSTRAINT fk_routing_operation_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_routing_operation_receipt_warehouse_id FOREIGN KEY (receipt_warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_routing_operation_receipt_location_id FOREIGN KEY (receipt_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_routing_op_operation ON routing_operation (tenant_id, operation_id);
CREATE INDEX ix_routing_op_area ON routing_operation (tenant_id, area_id);
CREATE INDEX ix_routing_op_wc ON routing_operation (tenant_id, work_center_id);

-- 라우팅 공정별 허용 설비 (v1.0 추가 테이블, MD 소유). 행이 없으면 범위(라인, 없으면 AREA) 안의 모든 활성 설비 허용
CREATE TABLE routing_op_equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    routing_op_id       uuid NOT NULL,
    equipment_id        uuid NOT NULL,
    is_default          boolean NOT NULL DEFAULT false,
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_op_equipment UNIQUE (routing_op_id, equipment_id),
    CONSTRAINT fk_routing_op_equipment_routing_op_id FOREIGN KEY (routing_op_id) REFERENCES routing_operation(id) ON DELETE CASCADE,
    CONSTRAINT fk_routing_op_equipment_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE routing_op_equipment
    ADD COLUMN uk_routing_op_equipment_default varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(is_default, routing_op_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_routing_op_equipment_default (uk_routing_op_equipment_default);
CREATE INDEX ix_routing_op_equipment_eq ON routing_op_equipment (tenant_id, equipment_id);

-- 정책 컬럼이 NULL 이면 "상속": 설정 md.default_* (SITE > TENANT > SYSTEM) 값을 쓴다 (§4.4, BR-MD-04)
CREATE TABLE item_site (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    site_id               uuid NOT NULL,
    item_id               uuid NOT NULL,
    default_warehouse_id  uuid,   -- 입고·생산입고 기본 창고
    default_location_id   uuid,
    lot_gen_rule          varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                -- PER_RECEIPT_LINE / PER_SUPPLIER_LOT / PER_PACKAGE / PER_WO / PER_QTY / PER_SHIFT / PER_DAY / MANUAL
    lot_size              decimal(18,6),                      -- PER_QTY 일 때 필수 (기준 단위)
    qc_on_receipt         boolean,                    -- 수입검사 대상
    qc_on_final           boolean,                    -- 최종(생산입고) 검사 대상
    qc_on_shipping        boolean,                    -- 출하검사 대상 (2차 확장 지점)
    expiry_required       boolean,                    -- 입고 시 유효기간 필수
    issue_rule            varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                -- FIFO / FEFO / NONE
    issue_rule_enforce    varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                -- OFF / WARN / BLOCK
    consumption_method    varchar(10) CHARACTER SET ascii COLLATE ascii_bin,                -- SCAN / BACKFLUSH
    defect_handling       varchar(15) CHARACTER SET ascii COLLATE ascii_bin,                -- SPLIT_HOLD / RECORD_ONLY
    over_production_rate  decimal(7,4),                     -- 0.0500 = 5%
    safety_stock          decimal(18,6),                      -- 2차 (재고 알림)
    default_routing_id    uuid,
    default_bom_id        uuid,
    is_active             boolean NOT NULL DEFAULT true,
    ext                   json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_site UNIQUE (tenant_id, site_id, item_id),
    CONSTRAINT ck_item_site_lot_gen CHECK (lot_gen_rule IS NULL OR lot_gen_rule IN
        ('PER_RECEIPT_LINE','PER_SUPPLIER_LOT','PER_PACKAGE','PER_WO','PER_QTY','PER_SHIFT','PER_DAY','MANUAL')),
    CONSTRAINT ck_item_site_lot_size CHECK (lot_size IS NULL OR lot_size > 0),
    CONSTRAINT ck_item_site_per_qty CHECK (NOT (lot_gen_rule <=> 'PER_QTY') OR lot_size IS NOT NULL),
    CONSTRAINT ck_item_site_issue CHECK (issue_rule IS NULL OR issue_rule IN ('FIFO','FEFO','NONE')),
    CONSTRAINT ck_item_site_enforce CHECK (issue_rule_enforce IS NULL OR issue_rule_enforce IN ('OFF','WARN','BLOCK')),
    CONSTRAINT ck_item_site_consume CHECK (consumption_method IS NULL OR consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_item_site_defect CHECK (defect_handling IS NULL OR defect_handling IN ('SPLIT_HOLD','RECORD_ONLY')),
    CONSTRAINT ck_item_site_over CHECK (over_production_rate IS NULL OR over_production_rate >= 0),
    CONSTRAINT ck_item_site_safety CHECK (safety_stock IS NULL OR safety_stock >= 0),
    CONSTRAINT ck_item_site_loc CHECK (default_location_id IS NULL OR default_warehouse_id IS NOT NULL),
    CONSTRAINT fk_item_site_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_item_site_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_item_site_default_warehouse_id FOREIGN KEY (default_warehouse_id) REFERENCES warehouse(id),
    CONSTRAINT fk_item_site_default_location_id FOREIGN KEY (default_location_id) REFERENCES location(id),
    CONSTRAINT fk_item_site_default_routing_id FOREIGN KEY (default_routing_id) REFERENCES routing(id),
    CONSTRAINT fk_item_site_default_bom_id FOREIGN KEY (default_bom_id) REFERENCES bom_header(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_item_site_item ON item_site (tenant_id, item_id);

CREATE TABLE inspection_spec (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    item_id             uuid NOT NULL,
    insp_type           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- 공통코드 INSP_TYPE: RECEIVING / IN_PROCESS / FINAL / SHIPPING + 고객사 추가
    operation_id        uuid,            -- IN_PROCESS 일 때 필수
    rev_no              int NOT NULL,
    status              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,
    sample_method       varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'FIXED', -- FULL 전수 / FIXED 고정 n개 / PERCENT 비율 (AQL 은 2차)
    sample_size         int,                            -- FIXED 일 때 시료 수
    sample_pct          decimal(7,4),                             -- PERCENT 일 때 0.1000 = 10%
    description         text,
    change_reason       text,
    copied_from_id      uuid,
    approved_by         uuid,
    approved_at         datetime(6),
    obsoleted_by        uuid,
    obsoleted_at        datetime(6),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    uk_insp_spec_rev varchar(157) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', tenant_id, item_id, insp_type, IFNULL(CAST(operation_id AS CHAR),'~'), rev_no)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_insp_spec_rev UNIQUE (uk_insp_spec_rev),
    CONSTRAINT ck_insp_spec_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_insp_spec_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_insp_spec_op CHECK (insp_type <> 'IN_PROCESS' OR operation_id IS NOT NULL),
    CONSTRAINT ck_insp_spec_sample CHECK (
        (sample_method = 'FULL') OR
        (sample_method = 'FIXED'   AND sample_size IS NOT NULL AND sample_size > 0) OR
        (sample_method = 'PERCENT' AND sample_pct IS NOT NULL AND sample_pct > 0 AND sample_pct <= 1)),
    CONSTRAINT ck_insp_spec_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT fk_inspection_spec_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_inspection_spec_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id),
    CONSTRAINT fk_inspection_spec_copied_from_id FOREIGN KEY (copied_from_id) REFERENCES inspection_spec(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_insp_spec_lookup ON inspection_spec (tenant_id, item_id, insp_type, status);

CREATE TABLE inspection_spec_item (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    spec_id             uuid NOT NULL,
    seq                 int NOT NULL,
    check_name          varchar(200) NOT NULL,              -- 검사 항목 이름. 번역은 i18n_text(entity_type='INSP_SPEC_ITEM')
    method              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,               -- MEASURE 측정 / PASS_FAIL 합부 / COUNT 개수
    target_value        decimal(18,6),
    lsl                 decimal(18,6),                      -- 하한 규격
    usl                 decimal(18,6),                      -- 상한 규격
    unit_id              uuid,                               -- ref: unit(id). 측정 단위 (BR-UNIT-12)
    decimals            smallint,
    is_critical         boolean NOT NULL DEFAULT false, -- 불합격 시 전체 불합격 제안
    instrument          varchar(100),                       -- 측정기
    sample_size         int,                            -- 항목별 시료 수 (NULL = 헤더 따름)
    memo                varchar(200),
    ext                 json NOT NULL DEFAULT '{}',
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_spec_item_seq UNIQUE (spec_id, seq),
    CONSTRAINT ck_insp_spec_item_method CHECK (method IN ('MEASURE','PASS_FAIL','COUNT')),
    CONSTRAINT ck_insp_spec_item_limits CHECK (lsl IS NULL OR usl IS NULL OR lsl <= usl),
    CONSTRAINT ck_insp_spec_item_measure CHECK (method <> 'MEASURE' OR lsl IS NOT NULL OR usl IS NOT NULL),
    CONSTRAINT ck_insp_spec_item_decimals CHECK (decimals IS NULL OR decimals BETWEEN 0 AND 6),
    CONSTRAINT ck_insp_spec_item_sample CHECK (sample_size IS NULL OR sample_size > 0),
    CONSTRAINT fk_inspection_spec_item_spec_id FOREIGN KEY (spec_id) REFERENCES inspection_spec(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ======================================================================
-- UNIT  (SPEC-UNIT_단위.md)
-- ======================================================================
-- =====================================================================
-- UNIT 단위 (실행 순서: PLT → MD → UNIT → LOT → ...)
-- 사용: PLT 공통 규칙(§14.1) — DECIMAL(18,6)·DECIMAL(38,18), 코드 컬럼 정렬 규칙
-- 참조: MD item(id)
-- =====================================================================

-- ===== 차원 (시스템 공통, tenant_id 항상 NULL) =====
CREATE TABLE unit_dimension (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid,                                   -- 항상 NULL (시스템 공통 행)
    dimension_code  varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,                  -- COUNT / MASS / LENGTH / AREA / VOLUME / TIME / ENERGY / RATIO / PACKAGE
    dimension_name  varchar(100) NOT NULL,
    ref_unit_code    varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                                 -- 차원 기준 단위 코드 (PACKAGE 는 NULL)
    sort_order      int NOT NULL DEFAULT 0,
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    CONSTRAINT uq_unit_dimension_code UNIQUE (dimension_code),
    CONSTRAINT ck_unit_dimension_system CHECK (tenant_id IS NULL),
    CONSTRAINT ck_unit_dimension_code CHECK (dimension_code IN
        ('COUNT','MASS','LENGTH','AREA','VOLUME','TIME','ENERGY','RATIO','PACKAGE')),
    CONSTRAINT ck_unit_dimension_ref CHECK ((dimension_code = 'PACKAGE') = (ref_unit_code IS NULL))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 단위 (시스템 표준: tenant_id NULL, 고객사 단위: tenant_id 값) =====
CREATE TABLE unit (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid,                                   -- NULL = 시스템 표준 단위
    unit_code        varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    unit_name        varchar(100) NOT NULL,                  -- 기본 언어 이름. 번역은 i18n_text(entity_type='UNIT')
    dimension_code  varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    dim_factor      decimal(38,18) CHECK (dim_factor > 0),                               -- 1 단위 = dim_factor × 차원 기준 단위. PACKAGE 는 NULL
    decimals        smallint     NOT NULL DEFAULT 3,
    rounding_mode   varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'HALF_UP',
    std_code        varchar(10) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,                            -- UN/ECE Rec 20
    is_system       boolean AS (tenant_id IS NULL) PERSISTENT,
    is_active       boolean NOT NULL DEFAULT true,
    ext             json NOT NULL DEFAULT '{}',
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    uk_unit_code varchar(78) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (CONCAT_WS('|', IFNULL(CAST(tenant_id AS CHAR),'~'), unit_code)) PERSISTENT INVISIBLE,
    CONSTRAINT uq_unit_code UNIQUE (uk_unit_code),
    CONSTRAINT ck_unit_code_format CHECK (unit_code REGEXP '^[A-Z0-9_-]{1,20}$'),
    CONSTRAINT ck_unit_decimals CHECK (decimals BETWEEN 0 AND 6),
    CONSTRAINT ck_unit_rounding CHECK (rounding_mode IN ('HALF_UP','UP','DOWN')),
    CONSTRAINT ck_unit_factor CHECK (
        (dimension_code = 'PACKAGE' AND dim_factor IS NULL) OR
        (dimension_code <> 'PACKAGE' AND dim_factor IS NOT NULL)),
    CONSTRAINT fk_unit_dimension_code FOREIGN KEY (dimension_code) REFERENCES unit_dimension(dimension_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_unit_dimension ON unit (dimension_code);
CREATE INDEX ix_unit_tenant ON unit (tenant_id);

-- BR-UNIT-13: 고객사 단위 코드는 시스템 단위 코드와 같을 수 없다
DELIMITER //
CREATE TRIGGER trg_unit_code_not_system_ins BEFORE INSERT ON unit FOR EACH ROW
BEGIN
    IF NEW.tenant_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM unit s WHERE s.tenant_id IS NULL AND s.unit_code = NEW.unit_code
    ) THEN
        SIGNAL SQLSTATE '23000' SET MESSAGE_TEXT = 'UNIT-E012 unit code duplicates system unit';
    END IF;
END//
CREATE TRIGGER trg_unit_code_not_system_upd BEFORE UPDATE ON unit FOR EACH ROW
BEGIN
    IF NEW.tenant_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM unit s WHERE s.tenant_id IS NULL AND s.unit_code = NEW.unit_code
    ) THEN
        SIGNAL SQLSTATE '23000' SET MESSAGE_TEXT = 'UNIT-E012 unit code duplicates system unit';
    END IF;
END//
DELIMITER ;


-- ===== 품목별 환산과 용도 =====
CREATE TABLE item_unit (
    id                   uuid        PRIMARY KEY,
    tenant_id            uuid NOT NULL,
    item_id              uuid NOT NULL,
    unit_id               uuid NOT NULL,
    factor_to_base       decimal(38,18) CHECK (factor_to_base > 0),                                  -- 1 unit = factor × 품목 기준 단위. 가변·공통 환산 단위는 NULL
    is_variable          boolean NOT NULL DEFAULT false,        -- ROLL, COIL 처럼 LOT마다 다름 → lot_unit_measure 필수
    pack_parent_unit_id   uuid,            -- 포장 계층 표시용 (PLT 의 부모 = BOX)
    use_purchase         boolean NOT NULL DEFAULT false,
    use_receipt          boolean NOT NULL DEFAULT false,
    use_issue            boolean NOT NULL DEFAULT false,        -- 투입·불출·BOM
    use_production       boolean NOT NULL DEFAULT false,
    use_sales            boolean NOT NULL DEFAULT false,
    use_shipping_pack    boolean NOT NULL DEFAULT false,
    is_default_purchase  boolean NOT NULL DEFAULT false,
    is_default_sales     boolean NOT NULL DEFAULT false,
    valid_from           date        NOT NULL DEFAULT DATE '1900-01-01',
    valid_to             date,                                      -- NULL = 계속 유효 (포함 날짜)
    is_active            boolean NOT NULL DEFAULT true,
    ext                  json NOT NULL DEFAULT '{}',
    created_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by           uuid NOT NULL,
    updated_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by           uuid NOT NULL,
    version              int NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_unit UNIQUE (tenant_id, item_id, unit_id, valid_from),
    CONSTRAINT ck_item_unit_variable CHECK (NOT (is_variable AND factor_to_base IS NOT NULL)),
    CONSTRAINT ck_item_unit_period CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_item_unit_parent CHECK (pack_parent_unit_id IS NULL OR pack_parent_unit_id <> unit_id),
    CONSTRAINT fk_item_unit_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_item_unit_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id),
    CONSTRAINT fk_item_unit_pack_parent_unit_id FOREIGN KEY (pack_parent_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
-- 고정 계수 필수 여부(PACKAGE 차원 단위는 is_variable 또는 factor 필수)는 unit 차원 조회가 필요하므로 서비스(UNIT-F02)에서 검증
CREATE INDEX ix_item_unit_item ON item_unit (tenant_id, item_id);

-- ===== LOT별 실측 환산 =====
CREATE TABLE lot_unit_measure (
    id              uuid        PRIMARY KEY,
    tenant_id       uuid NOT NULL,
    site_id         uuid NOT NULL,
    lot_id          uuid NOT NULL,                  -- ref: lot(id)  (LOT 파트가 UNIT 뒤에 생성되어 FK 없음)
    item_id         uuid NOT NULL,
    unit_id          uuid NOT NULL,
    factor_to_base  decimal(38,18) NOT NULL CHECK (factor_to_base > 0),                  -- 예: 1 ROLL = 98.5 M
    source          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    measured_at     datetime(6) NOT NULL DEFAULT current_timestamp(6),
    measured_by     uuid NOT NULL,
    ref_doc_type    varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                           -- RECEIPT / PROD_REPORT / MANUAL_FIX
    ref_doc_id      uuid,
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    CONSTRAINT uq_lot_unit_measure UNIQUE (tenant_id, lot_id, unit_id),
    CONSTRAINT ck_lot_unit_measure_source CHECK (source IN ('MANUAL','SCALE','METER','SUPPLIER')),
    CONSTRAINT fk_lot_unit_measure_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_lot_unit_measure_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_lot_unit_measure_item ON lot_unit_measure (tenant_id, item_id);

-- ===== 시드: 차원 (시스템 공통) =====
INSERT INTO unit_dimension (id, tenant_id, dimension_code, dimension_name, ref_unit_code, sort_order, created_by, updated_by) VALUES
 ('00000000-0000-7000-8000-00000000d001', NULL, 'COUNT',   '개수',   'EA',   1, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d002', NULL, 'MASS',    '질량',   'KG',   2, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d003', NULL, 'LENGTH',  '길이',   'M',    3, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d004', NULL, 'AREA',    '면적',   'M2',   4, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d005', NULL, 'VOLUME',  '부피',   'L',    5, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d006', NULL, 'TIME',    '시간',   'SEC',  6, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d007', NULL, 'ENERGY',  '에너지', 'KWH',  7, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d008', NULL, 'RATIO',   '비율',   'PCT',  8, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'),
 ('00000000-0000-7000-8000-00000000d009', NULL, 'PACKAGE', '포장',   NULL,   9, '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000');

-- ===== 시드: 시스템 표준 단위 (tenant_id NULL) =====
INSERT INTO unit (id, tenant_id, unit_code, unit_name, dimension_code, dim_factor, decimals, std_code, created_by, updated_by)
SELECT v.id, NULL, v.code, v.name, v.dim, v.factor, v.dec_, v.std,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (SELECT '00000000-0000-7000-8000-000000000101' AS id, 'EA' AS code, '개' AS name, 'COUNT' AS dim, '1' AS factor, 0 AS dec_, 'C62' AS std
  UNION ALL SELECT '00000000-0000-7000-8000-000000000102', 'PR', '쌍', 'COUNT', '2', 0, 'PR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000103', 'DZ', '다스', 'COUNT', '12', 0, 'DZN'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000111', 'MG', '밀리그램', 'MASS', '0.000001', 0, 'MGM'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000112', 'G', '그램', 'MASS', '0.001', 1, 'GRM'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000113', 'KG', '킬로그램', 'MASS', '1', 3, 'KGM'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000114', 'TON', '톤(미터톤)', 'MASS', '1000', 3, 'TNE'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000115', 'LB', '파운드', 'MASS', '0.45359237', 3, 'LBR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000121', 'MM', '밀리미터', 'LENGTH', '0.001', 1, 'MMT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000122', 'CM', '센티미터', 'LENGTH', '0.01', 1, 'CMT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000123', 'M', '미터', 'LENGTH', '1', 2, 'MTR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000124', 'IN', '인치', 'LENGTH', '0.0254', 2, 'INH'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000125', 'FT', '피트', 'LENGTH', '0.3048', 2, 'FOT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000126', 'YD', '야드', 'LENGTH', '0.9144', 2, 'YRD'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000131', 'M2', '제곱미터', 'AREA', '1', 3, 'MTK'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000132', 'FT2', '제곱피트', 'AREA', '0.09290304', 2, 'FTK'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000133', 'YD2', '제곱야드', 'AREA', '0.83612736', 2, 'YDK'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000141', 'ML', '밀리리터', 'VOLUME', '0.001', 0, 'MLT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000142', 'L', '리터', 'VOLUME', '1', 3, 'LTR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000143', 'KL', '킬로리터', 'VOLUME', '1000', 3, 'KLT'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000144', 'M3', '세제곱미터', 'VOLUME', '1000', 3, 'MTQ'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000145', 'GAL', '갤런(US)', 'VOLUME', '3.785411784', 3, 'GLL'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000146', 'BBL', '배럴(US, 석유)', 'VOLUME', '158.987294928', 3, 'BLL'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000151', 'SEC', '초', 'TIME', '1', 0, 'SEC'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000152', 'MIN', '분', 'TIME', '60', 2, 'MIN'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000153', 'HR', '시간', 'TIME', '3600', 2, 'HUR'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000161', 'KWH', '킬로와트시', 'ENERGY', '1', 3, 'KWH'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000171', 'PCT', '퍼센트', 'RATIO', '1', 3, 'P1'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000172', 'PPM', 'ppm', 'RATIO', '0.0001', 1, '59'
  UNION ALL SELECT '00000000-0000-7000-8000-000000000181', 'BOX', '박스', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000182', 'PLT', '팔레트', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000183', 'ROLL', '롤', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000184', 'COIL', '코일', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000185', 'DRUM', '드럼', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000186', 'BAG', '포대', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000187', 'REEL', '릴', 'PACKAGE', NULL, 0, NULL
  UNION ALL SELECT '00000000-0000-7000-8000-000000000188', 'SET', '세트', 'PACKAGE', NULL, 0, 'SET') AS v;

-- ======================================================================
-- LOT  (SPEC-LOT_LOT추적.md)
-- ======================================================================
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

-- ======================================================================
-- INV  (SPEC-INV_재고출하.md)
-- ======================================================================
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

-- ======================================================================
-- WO  (SPEC-WO_작업지시.md)
-- ======================================================================
-- =====================================================================
-- WO 작업지시 (실행 순서: PLT → MD → UNIT → LOT → INV → WO)
-- 참조: item, item_site, bom_header, bom_line, routing, routing_operation,
--       operation, work_center, equipment, location (MD), unit (UNIT), lot (LOT)
-- PRD·QC 테이블은 FK 없이 uuid + 주석
-- =====================================================================

-- ===== 작업지시 =====
CREATE TABLE work_order (
    id                     uuid        PRIMARY KEY,
    tenant_id              uuid NOT NULL,
    site_id                uuid NOT NULL,
    wo_no                  varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    item_id                uuid NOT NULL,
    base_unit_id            uuid NOT NULL,     -- 생성 시점 품목 기준 단위 스냅샷
    plan_qty               decimal(18,6) NOT NULL,                        -- 기준 단위
    input_unit_id           uuid,              -- 입력 원본 단위
    input_qty              decimal(18,6),                                       -- 입력 원본 수량
    plan_start_date        date        NOT NULL,                        -- 사이트 현지 날짜
    plan_end_date          date        NOT NULL,
    due_date               date,
    priority               smallint    NOT NULL DEFAULT 5,
    work_center_id         uuid,           -- 라인 (선택)
    equipment_id           uuid,           -- 설비 (선택)
    source                 varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'MANUAL',
    erp_order_no           varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    parent_wo_id           uuid,       -- 재작업 원지시
    rework_lot_id          uuid,              -- 재작업 대상 LOT
    rework_disposition_id  uuid,                                        -- ref: qc_disposition(id)
    bom_header_id          uuid,       -- 사용 BOM 버전
    routing_id             uuid,          -- 사용 라우팅 버전
    status                 varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'PLANNED',
    hold_from_status       varchar(20) CHARACTER SET ascii COLLATE ascii_bin,                                 -- 보류 전 상태
    over_production_rate   decimal(7,4) NOT NULL DEFAULT 0,              -- 확정 시 고정 (0.0500 = 5%)
    good_qty               decimal(18,6) NOT NULL DEFAULT 0,              -- 입고점 양품 누적
    defect_qty             decimal(18,6) NOT NULL DEFAULT 0,              -- 전 공정 불량 누적
    released_at            datetime(6),
    released_by            uuid,
    completed_at           datetime(6),
    completed_by           uuid,
    closed_at              datetime(6),
    closed_by              uuid,
    cancelled_at           datetime(6),
    cancelled_by           uuid,
    memo                   text,
    ext                    json NOT NULL DEFAULT '{}',
    created_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by             uuid NOT NULL,
    updated_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by             uuid NOT NULL,
    version                int NOT NULL DEFAULT 0,
    CONSTRAINT uq_work_order_no UNIQUE (tenant_id, site_id, wo_no),
    CONSTRAINT uq_work_order_rework_disp UNIQUE (tenant_id, rework_disposition_id),
    CONSTRAINT ck_work_order_status CHECK (status IN
        ('PLANNED','RELEASED','IN_PROGRESS','COMPLETED','CLOSED','ON_HOLD','CANCELLED')),
    CONSTRAINT ck_work_order_hold CHECK (
        (status = 'ON_HOLD' AND hold_from_status IN ('RELEASED','IN_PROGRESS')) OR
        (status <> 'ON_HOLD' AND hold_from_status IS NULL)),
    CONSTRAINT ck_work_order_source CHECK (source IN ('MANUAL','EXCEL','ERP','REWORK','PLAN')),
    CONSTRAINT ck_work_order_erp CHECK (source <> 'ERP' OR erp_order_no IS NOT NULL),
    CONSTRAINT ck_work_order_rework CHECK (source <> 'REWORK' OR rework_lot_id IS NOT NULL),
    CONSTRAINT ck_work_order_qty CHECK (plan_qty > 0 AND good_qty >= 0 AND defect_qty >= 0),
    CONSTRAINT ck_work_order_rate CHECK (over_production_rate >= 0),
    CONSTRAINT ck_work_order_dates CHECK (plan_start_date <= plan_end_date),
    CONSTRAINT ck_work_order_priority CHECK (priority BETWEEN 1 AND 9),
    CONSTRAINT ck_work_order_released CHECK (
        status IN ('PLANNED','CANCELLED') OR released_at IS NOT NULL),
    CONSTRAINT fk_work_order_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_work_order_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_work_order_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_work_order_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_work_order_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id),
    CONSTRAINT fk_work_order_parent_wo_id FOREIGN KEY (parent_wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_work_order_rework_lot_id FOREIGN KEY (rework_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_work_order_bom_header_id FOREIGN KEY (bom_header_id) REFERENCES bom_header(id),
    CONSTRAINT fk_work_order_routing_id FOREIGN KEY (routing_id) REFERENCES routing(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE work_order
    ADD COLUMN uk_work_order_erp varchar(111) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(erp_order_no IS NOT NULL AND status <> 'CANCELLED', CONCAT_WS('|', tenant_id, site_id, erp_order_no), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_work_order_erp (uk_work_order_erp);
CREATE INDEX ix_wo_status_date ON work_order (tenant_id, site_id, status, plan_start_date);
CREATE INDEX ix_wo_field ON work_order (tenant_id, site_id, work_center_id, priority, plan_start_date);
CREATE INDEX ix_wo_item ON work_order (tenant_id, item_id, plan_start_date);
CREATE INDEX ix_wo_parent ON work_order (parent_wo_id);

-- ===== 작업지시 공정 (라우팅 스냅샷) =====
CREATE TABLE wo_operation (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    site_id               uuid NOT NULL,
    wo_id                 uuid NOT NULL,
    routing_operation_id  uuid,  -- 복사 원본
    op_seq                int NOT NULL,
    operation_id          uuid NOT NULL,
    area_id               uuid NOT NULL,                  -- 수행 범위 AREA (라우팅 복사)
    work_center_id        uuid,                           -- 라인 (라우팅 복사 또는 배정). NULL = AREA 안 어느 라인이든
    equipment_id          uuid,          -- 배정 설비 (계획). NULL = 허용 설비 스냅샷 또는 범위 안 어느 설비든
    assigned_worker_ids   json NOT NULL DEFAULT '[]',             -- 배정 작업자 (계획, worker.id)
    lot_policy            varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'KEEP',
    allow_split           boolean NOT NULL DEFAULT true,
    allow_merge           boolean NOT NULL DEFAULT false,
    is_receipt_point      boolean NOT NULL DEFAULT false,
    qc_required           boolean NOT NULL DEFAULT false,
    op_unit_id             uuid,                -- NULL = 품목 기준 단위
    receipt_location_id   uuid,           -- 입고점 공정의 생산입고 위치
    status                varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'WAITING',
    in_qty                decimal(18,6) NOT NULL DEFAULT 0,
    good_qty              decimal(18,6) NOT NULL DEFAULT 0,
    defect_qty            decimal(18,6) NOT NULL DEFAULT 0,
    started_at            datetime(6),
    completed_at          datetime(6),
    ext                   json NOT NULL DEFAULT '{}',
    created_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by            uuid NOT NULL,
    updated_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by            uuid NOT NULL,
    version               int NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_operation_seq UNIQUE (wo_id, op_seq),
    CONSTRAINT ck_wo_operation_status CHECK (status IN ('WAITING','IN_PROGRESS','COMPLETED')),
    CONSTRAINT ck_wo_operation_policy CHECK (lot_policy IN ('KEEP','NEW_LOT')),
    CONSTRAINT ck_wo_operation_qty CHECK (in_qty >= 0 AND good_qty >= 0 AND defect_qty >= 0),
    CONSTRAINT fk_wo_operation_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_wo_operation_routing_operation_id FOREIGN KEY (routing_operation_id) REFERENCES routing_operation(id),
    CONSTRAINT fk_wo_operation_operation_id FOREIGN KEY (operation_id) REFERENCES operation(id),
    CONSTRAINT fk_wo_operation_area_id FOREIGN KEY (area_id) REFERENCES work_center(id),
    CONSTRAINT fk_wo_operation_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_wo_operation_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id),
    CONSTRAINT fk_wo_operation_op_unit_id FOREIGN KEY (op_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_wo_operation_receipt_location_id FOREIGN KEY (receipt_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_operation_area ON wo_operation (tenant_id, site_id, area_id, status);
CREATE INDEX ix_wo_operation_wc ON wo_operation (tenant_id, site_id, work_center_id, status);

-- ===== 작업지시 공정 허용 설비 (라우팅 허용 설비 스냅샷) =====
-- 행이 없으면 공정 범위(라인, 없으면 AREA) 안의 모든 활성 설비 허용. 확정 시 routing_op_equipment 복사
CREATE TABLE wo_op_equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    wo_op_id            uuid NOT NULL,
    equipment_id        uuid NOT NULL,
    is_default          boolean NOT NULL DEFAULT false,   -- 추천(기본) 설비. 배정 화면의 제안값
    created_at datetime(6) NOT NULL DEFAULT current_timestamp(6), created_by uuid NOT NULL,
    updated_at datetime(6) NOT NULL DEFAULT current_timestamp(6), updated_by uuid NOT NULL,
    version    int NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_op_equipment UNIQUE (wo_op_id, equipment_id),
    CONSTRAINT fk_wo_op_equipment_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id) ON DELETE CASCADE,
    CONSTRAINT fk_wo_op_equipment_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_op_equipment_eq ON wo_op_equipment (tenant_id, site_id, equipment_id);

-- ===== 작업지시 자재 (BOM 스냅샷 + 소요량) =====
CREATE TABLE wo_material (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    wo_id               uuid NOT NULL,
    line_no             int NOT NULL,
    bom_line_id         uuid,            -- 복사 원본 (재작업 줄은 NULL)
    item_id             uuid NOT NULL,
    bom_base_qty        decimal(18,6) NOT NULL DEFAULT 1,                 -- BOM 헤더 기준 수량
    qty_per             decimal(18,6) NOT NULL,                           -- 기준 수량당 소요량 (unit_id 단위)
    unit_id              uuid NOT NULL,        -- BOM 라인 단위
    loss_rate           decimal(7,4) NOT NULL DEFAULT 0,
    op_seq              int NOT NULL,                           -- 투입 공정 (BOM 지정 없으면 첫 공정)
    consumption_method  varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'SCAN',
    base_unit_id         uuid NOT NULL,        -- 자재 기준 단위 스냅샷
    required_qty        decimal(18,6) NOT NULL,                           -- 소요량 (자재 기준 단위)
    requested_qty       decimal(18,6) NOT NULL DEFAULT 0,
    issued_qty          decimal(18,6) NOT NULL DEFAULT 0,
    consumed_qty        decimal(18,6) NOT NULL DEFAULT 0,
    ext                 json NOT NULL DEFAULT '{}',       -- 2차 대체 자재 등
    created_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by          uuid NOT NULL,
    updated_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by          uuid NOT NULL,
    version             int NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_material_line UNIQUE (wo_id, line_no),
    CONSTRAINT ck_wo_material_method CHECK (consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_wo_material_qty CHECK (qty_per > 0 AND bom_base_qty > 0 AND required_qty >= 0
        AND requested_qty >= 0 AND loss_rate >= 0),
    CONSTRAINT fk_wo_material_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_wo_material_bom_line_id FOREIGN KEY (bom_line_id) REFERENCES bom_line(id),
    CONSTRAINT fk_wo_material_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_wo_material_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id),
    CONSTRAINT fk_wo_material_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_material_item ON wo_material (tenant_id, site_id, item_id);
CREATE INDEX ix_wo_material_wo_op ON wo_material (wo_id, op_seq);

-- ===== 작업지시 상태 이력 (불변) =====
CREATE TABLE wo_status_history (
    id            uuid        PRIMARY KEY,
    tenant_id     uuid NOT NULL,
    site_id       uuid NOT NULL,
    wo_id         uuid NOT NULL,
    from_status   varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    to_status     varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    reason_code   varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    memo          text,
    ref_doc_type  varchar(30) CHARACTER SET ascii COLLATE ascii_bin,            -- WIP_OP_RECORD / QC_DISPOSITION / ERP_JOB ...
    ref_doc_id    uuid,
    changed_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    changed_by    uuid NOT NULL,
    CONSTRAINT ck_wo_status_history_to CHECK (to_status IN
        ('PLANNED','RELEASED','IN_PROGRESS','COMPLETED','CLOSED','ON_HOLD','CANCELLED')),
    CONSTRAINT fk_wo_status_history_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_wo_status_history_wo ON wo_status_history (wo_id, changed_at);

-- ===== 자재 요청 =====
CREATE TABLE material_request (
    id              uuid        PRIMARY KEY,
    tenant_id       uuid NOT NULL,
    site_id         uuid NOT NULL,
    mr_no           varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    wo_id           uuid NOT NULL,
    to_location_id  uuid NOT NULL,
    need_by_at      datetime(6),
    status          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    requested_at    datetime(6) NOT NULL DEFAULT current_timestamp(6),
    requested_by    uuid NOT NULL,
    cancelled_at    datetime(6),
    cancelled_by    uuid,
    cancel_reason   varchar(30),
    memo            text,
    ext             json NOT NULL DEFAULT '{}',
    created_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by      uuid NOT NULL,
    updated_at      datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by      uuid NOT NULL,
    version         int NOT NULL DEFAULT 0,
    CONSTRAINT uq_material_request_no UNIQUE (tenant_id, site_id, mr_no),
    CONSTRAINT ck_material_request_status CHECK (status IN ('REQUESTED','PARTIAL','FULFILLED','CANCELLED')),
    CONSTRAINT fk_material_request_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_material_request_to_location_id FOREIGN KEY (to_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_material_request_wo ON material_request (wo_id);
CREATE INDEX ix_material_request_open ON material_request (tenant_id, site_id, to_location_id, need_by_at);

-- ===== 자재 요청 행 =====
CREATE TABLE material_request_line (
    id               uuid        PRIMARY KEY,
    tenant_id        uuid NOT NULL,
    site_id          uuid NOT NULL,
    mr_id            uuid NOT NULL,
    line_no          int NOT NULL,
    wo_material_id   uuid NOT NULL,
    item_id          uuid NOT NULL,
    base_unit_id      uuid NOT NULL,
    requested_qty    decimal(18,6) NOT NULL,          -- 자재 기준 단위
    fulfilled_qty    decimal(18,6) NOT NULL DEFAULT 0, -- StockMoved 누적 (초과 불출 허용)
    cancelled_qty    decimal(18,6) NOT NULL DEFAULT 0,
    input_unit_id     uuid,
    input_qty        decimal(18,6),
    created_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by       uuid NOT NULL,
    updated_at       datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by       uuid NOT NULL,
    version          int NOT NULL DEFAULT 0,
    CONSTRAINT uq_material_request_line UNIQUE (mr_id, line_no),
    CONSTRAINT ck_material_request_line_qty CHECK (requested_qty > 0 AND fulfilled_qty >= 0
        AND cancelled_qty >= 0 AND cancelled_qty <= requested_qty),
    CONSTRAINT fk_material_request_line_mr_id FOREIGN KEY (mr_id) REFERENCES material_request(id),
    CONSTRAINT fk_material_request_line_wo_material_id FOREIGN KEY (wo_material_id) REFERENCES wo_material(id),
    CONSTRAINT fk_material_request_line_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_material_request_line_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_material_request_line_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_material_request_line_wm ON material_request_line (wo_material_id);

-- ======================================================================
-- PRD  (SPEC-PRD_생산실적.md)
-- ======================================================================
-- =====================================================================
-- PRD 생산실적 (실행 순서: PLT → MD → UNIT → LOT → INV → WO → PRD)
-- 앞 파트 테이블 FK 허용: lot, lot_genealogy, inventory_txn, work_order, wo_operation,
--   wo_material, equipment, location, unit, item, defect_code, shift
-- =====================================================================

-- ===== 공정 실적 (공정 LOT의 공정별 작업 기록) =====
CREATE TABLE wip_op_record (
    id                   uuid        PRIMARY KEY,
    tenant_id            uuid NOT NULL,
    site_id              uuid NOT NULL,
    lot_id               uuid NOT NULL,
    wo_id                uuid NOT NULL,
    wo_op_id             uuid NOT NULL,
    op_seq               int NOT NULL,
    area_id              uuid NOT NULL,                       -- 시작 시 확정된 AREA
    work_center_id       uuid,                                -- 시작 시 확정된 라인 (설비의 소속 라인)
    equipment_id         uuid,                                -- 시작 시 확정된 설비
    worker_ids           json NOT NULL DEFAULT '[]',          -- worker.id (사원증), §4.3 결정
    shift_id             uuid,
    work_date            date        NOT NULL,                       -- 업무 일자 (근무조 시작일)
    status               varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'RUNNING',
    started_at           datetime(6) NOT NULL,
    ended_at             datetime(6),
    in_qty               decimal(18,6) NOT NULL,                       -- 시작 시 투입 가능 수량 (기준 단위)
    good_qty             decimal(18,6) NOT NULL DEFAULT 0,
    defect_qty           decimal(18,6) NOT NULL DEFAULT 0,
    op_unit_id            uuid,             -- 공정 입력 단위
    op_good_qty          decimal(18,6),                                      -- 공정 단위 양품 입력 원본 누적
    good_qty2            decimal(18,6),                                      -- 이중 단위 실측 (입고점)
    report_count         int NOT NULL DEFAULT 0,             -- 보고 회차 (부분 실적)
    output_lot_id        uuid,             -- NEW_LOT 정책으로 생성된 LOT
    receipt_txn_id       uuid,   -- 생산입고 PRD 트랜잭션
    receipt_location_id  uuid,
    paused_at            datetime(6),                                -- 현재 일시정지 시작 (정지 중일 때만)
    pause_minutes        decimal(10,2) NOT NULL DEFAULT 0,
    pause_log            json NOT NULL DEFAULT '[]',   -- [{from, to, reasonCode, by}]
    cancelled_at         datetime(6),
    cancelled_by         uuid,
    cancel_reason_code   varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    cancel_memo          text,
    client_request_id    varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    ext                  json NOT NULL DEFAULT '{}',
    created_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by           uuid NOT NULL,
    updated_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by           uuid NOT NULL,
    version              int NOT NULL DEFAULT 0,
    CONSTRAINT ck_wip_op_record_status CHECK (status IN ('RUNNING','DONE','CANCELLED')),
    CONSTRAINT ck_wip_op_record_qty CHECK (in_qty >= 0 AND good_qty >= 0 AND defect_qty >= 0),
    CONSTRAINT ck_wip_op_record_done CHECK (status <> 'DONE' OR ended_at IS NOT NULL),
    CONSTRAINT ck_wip_op_record_cancel CHECK (status <> 'CANCELLED' OR cancelled_at IS NOT NULL),
    CONSTRAINT ck_wip_op_record_time CHECK (ended_at IS NULL OR ended_at >= started_at),
    CONSTRAINT ck_wip_op_record_pause CHECK (paused_at IS NULL OR status = 'RUNNING'),
    CONSTRAINT fk_wip_op_record_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_wip_op_record_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_wip_op_record_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id),
    CONSTRAINT fk_wip_op_record_area_id FOREIGN KEY (area_id) REFERENCES work_center(id),
    CONSTRAINT fk_wip_op_record_work_center_id FOREIGN KEY (work_center_id) REFERENCES work_center(id),
    CONSTRAINT fk_wip_op_record_equipment_id FOREIGN KEY (equipment_id) REFERENCES equipment(id),
    CONSTRAINT fk_wip_op_record_shift_id FOREIGN KEY (shift_id) REFERENCES shift(id),
    CONSTRAINT fk_wip_op_record_op_unit_id FOREIGN KEY (op_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_wip_op_record_output_lot_id FOREIGN KEY (output_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_wip_op_record_receipt_txn_id FOREIGN KEY (receipt_txn_id) REFERENCES inventory_txn(id),
    CONSTRAINT fk_wip_op_record_receipt_location_id FOREIGN KEY (receipt_location_id) REFERENCES location(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE wip_op_record
    ADD COLUMN uk_wip_op_running varchar(37) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(status = 'RUNNING', lot_id, NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_wip_op_running (uk_wip_op_running);   -- BR-PRD-02
CREATE INDEX ix_wip_op_record_lot ON wip_op_record (lot_id, op_seq);
CREATE INDEX ix_wip_op_record_wo ON wip_op_record (tenant_id, wo_id, wo_op_id);
CREATE INDEX ix_wip_op_record_date ON wip_op_record (tenant_id, site_id, work_date, equipment_id);
CREATE INDEX ix_wip_op_record_area ON wip_op_record (tenant_id, site_id, work_date, area_id, work_center_id);
CREATE INDEX ix_wip_op_record_output ON wip_op_record (output_lot_id);
-- (제외) ix_wip_op_record_workers: MariaDB에는 JSON 배열용 GIN 인덱스가 없다. 배열 안의 값으로 찾는 조회는 JSON_CONTAINS (전체 검사)

-- ===== 자재 투입 (스캔·백플러시) =====
CREATE TABLE material_consumption (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid NOT NULL,
    site_id             uuid NOT NULL,
    op_record_id        uuid NOT NULL,
    wo_id               uuid NOT NULL,
    wo_material_id      uuid NOT NULL,
    target_lot_id       uuid NOT NULL,        -- 생산 중인 공정 LOT
    material_lot_id     uuid NOT NULL,        -- 투입된 자재 LOT
    item_id             uuid NOT NULL,
    qty                 decimal(18,6) NOT NULL,                           -- 자재 기준 단위
    base_unit_id         uuid NOT NULL,
    input_unit_id        uuid,
    input_qty           decimal(18,6),
    from_location_id    uuid,
    method              varchar(10) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    report_seq          int,                                        -- 백플러시: 실적 보고 회차
    inventory_txn_id    uuid NOT NULL,
    genealogy_id        uuid,
    confirmed_warnings  json NOT NULL DEFAULT '[]',       -- 확인한 경고 코드 목록
    reversed            boolean NOT NULL DEFAULT false,
    reversal_txn_id     uuid,
    reversed_at         datetime(6),
    reversed_by         uuid,
    client_request_id   varchar(64) CHARACTER SET ascii COLLATE ascii_bin,
    created_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by          uuid NOT NULL,
    CONSTRAINT ck_material_consumption_method CHECK (method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_material_consumption_qty CHECK (qty > 0),
    CONSTRAINT ck_material_consumption_self CHECK (target_lot_id <> material_lot_id),
    CONSTRAINT ck_material_consumption_rev CHECK (
        (reversed AND reversal_txn_id IS NOT NULL AND reversed_at IS NOT NULL) OR
        (NOT reversed AND reversal_txn_id IS NULL)),
    CONSTRAINT fk_material_consumption_op_record_id FOREIGN KEY (op_record_id) REFERENCES wip_op_record(id),
    CONSTRAINT fk_material_consumption_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_material_consumption_wo_material_id FOREIGN KEY (wo_material_id) REFERENCES wo_material(id),
    CONSTRAINT fk_material_consumption_target_lot_id FOREIGN KEY (target_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_material_consumption_material_lot_id FOREIGN KEY (material_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_material_consumption_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_material_consumption_base_unit_id FOREIGN KEY (base_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_material_consumption_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_material_consumption_from_location_id FOREIGN KEY (from_location_id) REFERENCES location(id),
    CONSTRAINT fk_material_consumption_inventory_txn_id FOREIGN KEY (inventory_txn_id) REFERENCES inventory_txn(id),
    CONSTRAINT fk_material_consumption_genealogy_id FOREIGN KEY (genealogy_id) REFERENCES lot_genealogy(id),
    CONSTRAINT fk_material_consumption_reversal_txn_id FOREIGN KEY (reversal_txn_id) REFERENCES inventory_txn(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_material_consumption_op ON material_consumption (op_record_id);
CREATE INDEX ix_material_consumption_mat ON material_consumption (material_lot_id);
CREATE INDEX ix_material_consumption_wm ON material_consumption (wo_material_id);
CREATE INDEX ix_material_consumption_wo ON material_consumption (tenant_id, wo_id, created_at);

-- ===== 불량 기록 =====
CREATE TABLE defect_record (
    id                uuid        PRIMARY KEY,
    tenant_id         uuid NOT NULL,
    site_id           uuid NOT NULL,
    op_record_id      uuid NOT NULL,
    wo_id             uuid NOT NULL,
    wo_op_id          uuid NOT NULL,
    lot_id            uuid NOT NULL,        -- 불량이 난 공정 LOT
    defect_code_id    uuid NOT NULL,
    qty               decimal(18,6) NOT NULL,                           -- 기준 단위
    input_unit_id      uuid,
    input_qty         decimal(18,6),
    handling          varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    child_lot_id      uuid,                 -- SPLIT_HOLD 시 분할된 불량 LOT
    report_seq        int NOT NULL,
    reversed          boolean NOT NULL DEFAULT false,
    reversed_at       datetime(6),
    reversed_by       uuid,
    created_at        datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by        uuid NOT NULL,
    CONSTRAINT ck_defect_record_handling CHECK (handling IN ('SPLIT_HOLD','RECORD_ONLY')),
    CONSTRAINT ck_defect_record_child CHECK (
        (handling = 'SPLIT_HOLD' AND child_lot_id IS NOT NULL) OR
        (handling = 'RECORD_ONLY' AND child_lot_id IS NULL)),
    CONSTRAINT ck_defect_record_qty CHECK (qty > 0),
    CONSTRAINT fk_defect_record_op_record_id FOREIGN KEY (op_record_id) REFERENCES wip_op_record(id),
    CONSTRAINT fk_defect_record_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_defect_record_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id),
    CONSTRAINT fk_defect_record_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_defect_record_defect_code_id FOREIGN KEY (defect_code_id) REFERENCES defect_code(id),
    CONSTRAINT fk_defect_record_input_unit_id FOREIGN KEY (input_unit_id) REFERENCES unit(id),
    CONSTRAINT fk_defect_record_child_lot_id FOREIGN KEY (child_lot_id) REFERENCES lot(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_defect_record_op ON defect_record (op_record_id);
CREATE INDEX ix_defect_record_code ON defect_record (tenant_id, site_id, defect_code_id, created_at);
CREATE INDEX ix_defect_record_wo ON defect_record (tenant_id, wo_id);
CREATE INDEX ix_defect_record_child ON defect_record (child_lot_id);

-- ======================================================================
-- QC  (SPEC-QC_품질검사.md)
-- ======================================================================
-- =====================================================================
-- QC 파트 DDL (MariaDB 10.11)
-- 선행: PLT(site, 공통 규칙 §14.1), MD(item, partner, location, defect_code,
--       inspection_spec, inspection_spec_item), UNIT(unit), LOT(lot),
--       INV(receipt_line, ship_order, inventory_adjustment), WO(work_order, wo_operation), PRD(wip_op_record)
-- =====================================================================

CREATE TABLE inspection_request (
    id                     uuid         PRIMARY KEY,
    tenant_id              uuid NOT NULL,
    site_id                uuid NOT NULL,
    insp_no                varchar(50) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    insp_type              varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    lot_id                 uuid NOT NULL,
    item_id                uuid NOT NULL,
    lot_qty                decimal(18,6) NOT NULL,
    source_type            varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    source_event_id        uuid,
    receipt_line_id        uuid,
    wo_id                  uuid,
    wo_op_id               uuid,
    wip_op_record_id       uuid,
    ship_order_id          uuid,
    supplier_id            uuid,
    prev_request_id        uuid,
    spec_id                uuid,
    spec_version           varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    spec_snapshot          json NOT NULL DEFAULT '[]',
    sample_size            int NOT NULL DEFAULT 1,
    accept_count           int NOT NULL DEFAULT 0,
    status                 varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    proposed_judgement     varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    judgement              varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    judgement_reason_code  varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin,
    judgement_memo         text,
    disposition_state      varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'NOT_REQUIRED',
    inspector_id           uuid,
    requested_at           datetime(6) NOT NULL DEFAULT current_timestamp(6),
    due_at                 datetime(6),
    started_at             datetime(6),
    judged_at              datetime(6),
    judged_by              uuid,
    cancelled_at           datetime(6),
    cancelled_by           uuid,
    cancel_reason          varchar(200),
    ext                    json NOT NULL DEFAULT '{}',
    created_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by             uuid NOT NULL,
    updated_at             datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by             uuid NOT NULL,
    version                int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_no UNIQUE (tenant_id, site_id, insp_no),
    -- FIRST/MID/LAST_PIECE는 2차 초·중·종물 검사용 예약 값
    CONSTRAINT ck_insp_type CHECK (insp_type IN ('RECEIVING','IN_PROCESS','FINAL','SHIPPING','FIRST_PIECE','MID_PIECE','LAST_PIECE')),
    CONSTRAINT ck_insp_source CHECK (source_type IN ('RECEIPT','WIP_OP','PRODUCTION','SHIPMENT','MANUAL','REINSPECT')),
    CONSTRAINT ck_insp_status CHECK (status IN ('REQUESTED','IN_PROGRESS','JUDGED','CANCELLED')),
    CONSTRAINT ck_insp_judgement CHECK (judgement IS NULL OR judgement IN ('PASS','FAIL','CONDITIONAL')),
    CONSTRAINT ck_insp_proposed CHECK (proposed_judgement IS NULL OR proposed_judgement IN ('PASS','FAIL')),
    CONSTRAINT ck_insp_judged CHECK (
        (status = 'JUDGED' AND judgement IS NOT NULL AND judged_at IS NOT NULL AND judged_by IS NOT NULL)
     OR (status <> 'JUDGED' AND judgement IS NULL)
    ),
    CONSTRAINT ck_insp_cancelled CHECK ((status = 'CANCELLED') = (cancelled_at IS NOT NULL)),
    CONSTRAINT ck_insp_started CHECK (status = 'REQUESTED' OR status = 'CANCELLED' OR started_at IS NOT NULL),
    CONSTRAINT ck_insp_disp_state CHECK (disposition_state IN ('NOT_REQUIRED','PENDING','PARTIAL','DONE')),
    CONSTRAINT ck_insp_sample CHECK (sample_size >= 0 AND accept_count >= 0),
    CONSTRAINT ck_insp_qty CHECK (lot_qty >= 0),
    CONSTRAINT ck_insp_reinspect CHECK (source_type <> 'REINSPECT' OR prev_request_id IS NOT NULL),
    CONSTRAINT fk_inspection_request_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_inspection_request_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_inspection_request_item_id FOREIGN KEY (item_id) REFERENCES item(id),
    CONSTRAINT fk_inspection_request_receipt_line_id FOREIGN KEY (receipt_line_id) REFERENCES receipt_line(id),
    CONSTRAINT fk_inspection_request_wo_id FOREIGN KEY (wo_id) REFERENCES work_order(id),
    CONSTRAINT fk_inspection_request_wo_op_id FOREIGN KEY (wo_op_id) REFERENCES wo_operation(id),
    CONSTRAINT fk_inspection_request_wip_op_record_id FOREIGN KEY (wip_op_record_id) REFERENCES wip_op_record(id),
    CONSTRAINT fk_inspection_request_ship_order_id FOREIGN KEY (ship_order_id) REFERENCES ship_order(id),
    CONSTRAINT fk_inspection_request_supplier_id FOREIGN KEY (supplier_id) REFERENCES partner(id),
    CONSTRAINT fk_inspection_request_prev_request_id FOREIGN KEY (prev_request_id) REFERENCES inspection_request(id),
    CONSTRAINT fk_inspection_request_spec_id FOREIGN KEY (spec_id) REFERENCES inspection_spec(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
ALTER TABLE inspection_request
    ADD COLUMN uk_insp_open varchar(148) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(status IN ('REQUESTED','IN_PROGRESS'), CONCAT_WS('|', tenant_id, lot_id, insp_type, COALESCE(wo_op_id, '00000000-0000-0000-0000-000000000000')), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_insp_open (uk_insp_open);
ALTER TABLE inspection_request
    ADD COLUMN uk_insp_source_event varchar(111) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin AS (IF(source_event_id IS NOT NULL, CONCAT_WS('|', tenant_id, source_event_id, lot_id), NULL)) PERSISTENT INVISIBLE,
    ADD UNIQUE INDEX uq_insp_source_event (uk_insp_source_event);
CREATE INDEX ix_insp_status ON inspection_request (tenant_id, site_id, status, insp_type, requested_at);
CREATE INDEX ix_insp_lot ON inspection_request (lot_id, requested_at);
CREATE INDEX ix_insp_item ON inspection_request (tenant_id, item_id, judged_at);
CREATE INDEX ix_insp_supplier ON inspection_request (tenant_id, supplier_id, judged_at);
CREATE INDEX ix_insp_disp ON inspection_request (tenant_id, site_id, disposition_state);

CREATE TABLE inspection_result (
    id                 uuid         PRIMARY KEY,
    tenant_id          uuid NOT NULL,
    site_id            uuid NOT NULL,
    insp_request_id    uuid NOT NULL,
    sample_no          int NOT NULL,           -- 0 = 의뢰 전체 한 번에 판정
    inspected_qty      decimal(18,6),
    defect_qty         decimal(18,6) NOT NULL DEFAULT 0,
    result_judgement   varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    inspector_id       uuid,
    inspected_at       datetime(6),
    memo               text,
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_result_sample UNIQUE (insp_request_id, sample_no),
    CONSTRAINT ck_insp_result_sample CHECK (sample_no >= 0),
    CONSTRAINT ck_insp_result_judgement CHECK (result_judgement IS NULL OR result_judgement IN ('PASS','FAIL')),
    CONSTRAINT ck_insp_result_qty CHECK (defect_qty >= 0 AND (inspected_qty IS NULL OR inspected_qty >= 0)),
    CONSTRAINT fk_inspection_result_insp_request_id FOREIGN KEY (insp_request_id) REFERENCES inspection_request(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_insp_result_req ON inspection_result (insp_request_id);

CREATE TABLE inspection_result_item (
    id                 uuid           PRIMARY KEY,
    tenant_id          uuid NOT NULL,
    site_id            uuid NOT NULL,
    insp_result_id     uuid NOT NULL,
    insp_request_id    uuid NOT NULL,
    spec_item_id       uuid,
    item_seq           int NOT NULL,
    char_name          varchar(100)   NOT NULL,          -- 스냅샷: 검사 항목 이름
    measure_type       varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,          -- NUMERIC 계량 / ATTRIBUTE 계수(OK/NG)
    is_required        boolean NOT NULL DEFAULT true,
    lsl                decimal(18,6),                    -- 스냅샷: 하한
    usl                decimal(18,6),                    -- 스냅샷: 상한
    target_value       decimal(18,6),
    unit_id             uuid,
    max_defect_count   int NOT NULL DEFAULT 0,
    measured_value     decimal(18,6),
    text_value         varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    defect_code_id     uuid,
    defect_count       int NOT NULL DEFAULT 0,
    auto_result        varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    item_judgement     varchar(20) CHARACTER SET ascii COLLATE ascii_bin,
    is_overridden      boolean NOT NULL DEFAULT false,
    measured_at        datetime(6),
    created_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by         uuid NOT NULL,
    updated_at         datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by         uuid NOT NULL,
    version            int NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_item_seq UNIQUE (insp_result_id, item_seq),
    CONSTRAINT ck_iri_measure_type CHECK (measure_type IN ('NUMERIC','ATTRIBUTE')),
    CONSTRAINT ck_iri_value_kind CHECK (
        (measure_type = 'NUMERIC' AND text_value IS NULL)
     OR (measure_type = 'ATTRIBUTE' AND measured_value IS NULL AND (text_value IS NULL OR text_value IN ('OK','NG')))
    ),
    CONSTRAINT ck_iri_limits CHECK (lsl IS NULL OR usl IS NULL OR lsl <= usl),
    CONSTRAINT ck_iri_result CHECK (auto_result IS NULL OR auto_result IN ('PASS','FAIL')),
    CONSTRAINT ck_iri_judgement CHECK (item_judgement IS NULL OR item_judgement IN ('PASS','FAIL')),
    CONSTRAINT ck_iri_defect CHECK (defect_count >= 0 AND max_defect_count >= 0),
    CONSTRAINT ck_iri_override CHECK (NOT is_overridden OR item_judgement IS NOT NULL),
    CONSTRAINT fk_inspection_result_item_insp_result_id FOREIGN KEY (insp_result_id) REFERENCES inspection_result(id),
    CONSTRAINT fk_inspection_result_item_insp_request_id FOREIGN KEY (insp_request_id) REFERENCES inspection_request(id),
    CONSTRAINT fk_inspection_result_item_spec_item_id FOREIGN KEY (spec_item_id) REFERENCES inspection_spec_item(id),
    CONSTRAINT fk_inspection_result_item_unit_id FOREIGN KEY (unit_id) REFERENCES unit(id),
    CONSTRAINT fk_inspection_result_item_defect_code_id FOREIGN KEY (defect_code_id) REFERENCES defect_code(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_iri_request ON inspection_result_item (insp_request_id);
CREATE INDEX ix_iri_spec_item ON inspection_result_item (tenant_id, spec_item_id, measured_at);  -- 2차 SPC
CREATE INDEX ix_iri_defect ON inspection_result_item (tenant_id, defect_code_id);

CREATE TABLE qc_disposition (
    id                    uuid         PRIMARY KEY,
    tenant_id             uuid NOT NULL,
    site_id               uuid NOT NULL,
    insp_request_id       uuid NOT NULL,
    disp_seq              int NOT NULL,
    disp_no               varchar(60) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,             -- {insp_no}-D{seq}
    disposition           varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status                varchar(20) CHARACTER SET ascii COLLATE ascii_bin NOT NULL DEFAULT 'REQUESTED',
    source_lot_id         uuid NOT NULL,   -- 판정받은 LOT
    lot_id                uuid NOT NULL,   -- 처리 대상 LOT (부분 처리면 분할 자식)
    location_id           uuid,
    qty                   decimal(18,6) NOT NULL,
    supplier_id           uuid,
    reason_code           varchar(30) CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
    memo                  text,
    concession_condition  text,
    requested_at          datetime(6) NOT NULL DEFAULT current_timestamp(6),
    requested_by          uuid NOT NULL,
    approved_at           datetime(6),
    approved_by           uuid,
    rejected_reason       varchar(200),
    completed_at          datetime(6),
    inv_adjustment_id     uuid,
    rework_wo_id          uuid,
    ext                   json NOT NULL DEFAULT '{}',
    created_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    created_by            uuid NOT NULL,
    updated_at            datetime(6) NOT NULL DEFAULT current_timestamp(6),
    updated_by            uuid NOT NULL,
    version               int NOT NULL DEFAULT 0,
    CONSTRAINT uq_qc_disp_seq UNIQUE (insp_request_id, disp_seq),
    CONSTRAINT uq_qc_disp_no UNIQUE (tenant_id, site_id, disp_no),
    CONSTRAINT ck_qc_disp_type CHECK (disposition IN ('RETURN','CONCESSION','SCRAP','REWORK')),
    CONSTRAINT ck_qc_disp_status CHECK (status IN ('REQUESTED','APPROVED','COMPLETED','REJECTED','CANCELLED')),
    CONSTRAINT ck_qc_disp_qty CHECK (qty > 0),
    CONSTRAINT ck_qc_disp_return CHECK (disposition <> 'RETURN' OR supplier_id IS NOT NULL),
    CONSTRAINT ck_qc_disp_approved CHECK (status NOT IN ('APPROVED','COMPLETED') OR (approved_at IS NOT NULL AND approved_by IS NOT NULL)),
    CONSTRAINT ck_qc_disp_completed CHECK ((status = 'COMPLETED') = (completed_at IS NOT NULL)),
    CONSTRAINT ck_qc_disp_inv CHECK (status <> 'COMPLETED' OR disposition NOT IN ('RETURN','SCRAP') OR inv_adjustment_id IS NOT NULL),
    CONSTRAINT ck_qc_disp_rework CHECK (status <> 'COMPLETED' OR disposition <> 'REWORK' OR rework_wo_id IS NOT NULL),
    CONSTRAINT ck_qc_disp_concession CHECK (status <> 'COMPLETED' OR disposition <> 'CONCESSION' OR concession_condition IS NOT NULL),
    CONSTRAINT ck_qc_disp_approved_only_rework CHECK (status <> 'APPROVED' OR disposition = 'REWORK'),
    CONSTRAINT ck_qc_disp_rejected CHECK (status <> 'REJECTED' OR rejected_reason IS NOT NULL),
    CONSTRAINT fk_qc_disposition_site_id FOREIGN KEY (site_id) REFERENCES site(id),
    CONSTRAINT fk_qc_disposition_insp_request_id FOREIGN KEY (insp_request_id) REFERENCES inspection_request(id),
    CONSTRAINT fk_qc_disposition_source_lot_id FOREIGN KEY (source_lot_id) REFERENCES lot(id),
    CONSTRAINT fk_qc_disposition_lot_id FOREIGN KEY (lot_id) REFERENCES lot(id),
    CONSTRAINT fk_qc_disposition_location_id FOREIGN KEY (location_id) REFERENCES location(id),
    CONSTRAINT fk_qc_disposition_supplier_id FOREIGN KEY (supplier_id) REFERENCES partner(id),
    CONSTRAINT fk_qc_disposition_inv_adjustment_id FOREIGN KEY (inv_adjustment_id) REFERENCES inventory_adjustment(id),
    CONSTRAINT fk_qc_disposition_rework_wo_id FOREIGN KEY (rework_wo_id) REFERENCES work_order(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
CREATE INDEX ix_qc_disp_req ON qc_disposition (insp_request_id);
CREATE INDEX ix_qc_disp_status ON qc_disposition (tenant_id, site_id, status, disposition);
CREATE INDEX ix_qc_disp_lot ON qc_disposition (lot_id);
CREATE INDEX ix_qc_disp_rework ON qc_disposition (rework_wo_id);

-- ======================================================================
-- IF  (SPEC-IF_연동출력.md)
-- ======================================================================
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
