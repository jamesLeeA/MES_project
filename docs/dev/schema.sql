-- MES Core v1.0 전체 스키마 (PostgreSQL 16)
-- 자동 생성: docs/tools/build_schema.py — 직접 고치지 말고 각 SPEC 문서의 §14 DDL을 고친 뒤 다시 생성

-- ======================================================================
-- PLT  (SPEC-PLT_플랫폼공통.md)
-- ======================================================================
CREATE DOMAIN qty_t    AS numeric(18,6);
CREATE DOMAIN factor_t AS numeric(38,18) CHECK (VALUE > 0);
CREATE DOMAIN rate_t   AS numeric(7,4);
CREATE DOMAIN code_t   AS varchar(30);

-- 현재 요청의 테넌트 (설정이 없거나 빈 문자열이면 NULL = 시스템 컨텍스트)
CREATE OR REPLACE FUNCTION app_current_tenant() RETURNS uuid
LANGUAGE sql STABLE AS $$
    SELECT NULLIF(current_setting('app.tenant_id', true), '')::uuid
$$;

-- 테넌트 전용 테이블: tenant_id = 현재 테넌트인 행만 읽기·쓰기
-- app.tenant_id 가 없으면 비교 결과가 NULL 이 되어 0행 조회, 쓰기 거부 (오류 없이 차단)
CREATE OR REPLACE FUNCTION enable_tenant_rls(tbl text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    pol text := 'p_' || tbl || '_tenant';
BEGIN
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    IF EXISTS (SELECT 1 FROM pg_policies WHERE tablename = tbl AND policyname = pol) THEN
        EXECUTE format('DROP POLICY %I ON %I', pol, tbl);
    END IF;
    EXECUTE format(
        'CREATE POLICY %I ON %I '
        'USING (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid) '
        'WITH CHECK (tenant_id = NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid)',
        pol, tbl);
END
$$;

-- 시스템 공통 + 테넌트 테이블 (tenant_id NULL = 시스템 공통 행)
--  읽기: 시스템 공통 행 + 자기 테넌트 행
--  쓰기: 테넌트 컨텍스트 → 자기 테넌트 행만 / 시스템 컨텍스트(app.tenant_id 없음) → 시스템 공통 행만
CREATE OR REPLACE FUNCTION enable_shared_rls(tbl text) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    pol_r text := 'p_' || tbl || '_shared_read';
    pol_w text := 'p_' || tbl || '_shared_write';
    cur   text := 'NULLIF(current_setting(''app.tenant_id'', true), '''')::uuid';
    p     name;
BEGIN
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    FOR p IN SELECT policyname FROM pg_policies
             WHERE tablename = tbl
               AND policyname IN ('p_' || tbl || '_tenant', pol_r, pol_w) LOOP
        EXECUTE format('DROP POLICY %I ON %I', p, tbl);
    END LOOP;
    EXECUTE format(
        'CREATE POLICY %I ON %I FOR SELECT USING (tenant_id IS NULL OR tenant_id = %s)',
        pol_r, tbl, cur);
    EXECUTE format(
        'CREATE POLICY %I ON %I FOR ALL '
        'USING ((tenant_id IS NULL AND %s IS NULL) OR tenant_id = %s) '
        'WITH CHECK ((tenant_id IS NULL AND %s IS NULL) OR tenant_id = %s)',
        pol_w, tbl, cur, cur, cur, cur);
END
$$;

-- 불변 테이블 보호 (UPDATE·DELETE 금지)
CREATE OR REPLACE FUNCTION plt_block_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'table % is append-only', TG_TABLE_NAME
        USING ERRCODE = 'restrict_violation';
END
$$;

CREATE TABLE tenant (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_code        code_t       NOT NULL,
    tenant_name        varchar(100) NOT NULL,
    default_lang       varchar(10)  NOT NULL DEFAULT 'ko',
    default_time_zone  varchar(50)  NOT NULL DEFAULT 'Asia/Seoul',
    supported_langs    varchar(10)[] NOT NULL DEFAULT ARRAY['ko','en']::varchar(10)[],
    is_active          boolean      NOT NULL DEFAULT true,
    created_at         timestamptz  NOT NULL DEFAULT now(),
    created_by         uuid         NOT NULL,
    updated_at         timestamptz  NOT NULL DEFAULT now(),
    updated_by         uuid         NOT NULL,
    version            integer      NOT NULL DEFAULT 0,
    ext                jsonb        NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT uq_tenant_code UNIQUE (tenant_code),
    CONSTRAINT ck_tenant_code CHECK (tenant_code ~ '^[A-Z0-9_-]+$'),
    CONSTRAINT ck_tenant_lang CHECK (default_lang = ANY (supported_langs))
);
-- tenant 는 tenant_id 가 없다: 자기 행(id)만 조회·수정, 생성·삭제는 시스템 컨텍스트만
ALTER TABLE tenant ENABLE ROW LEVEL SECURITY;
CREATE POLICY p_tenant_read ON tenant FOR SELECT
    USING (id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
           OR NULLIF(current_setting('app.tenant_id', true), '') IS NULL);
CREATE POLICY p_tenant_update ON tenant FOR UPDATE
    USING (id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
           OR NULLIF(current_setting('app.tenant_id', true), '') IS NULL)
    WITH CHECK (id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
           OR NULLIF(current_setting('app.tenant_id', true), '') IS NULL);
CREATE POLICY p_tenant_insert ON tenant FOR INSERT
    WITH CHECK (NULLIF(current_setting('app.tenant_id', true), '') IS NULL);
CREATE POLICY p_tenant_delete ON tenant FOR DELETE
    USING (NULLIF(current_setting('app.tenant_id', true), '') IS NULL);

-- 로그인 전(테넌트 미설정) 회사 코드 → 테넌트 ID 확인용. 소유자 권한으로 실행
CREATE OR REPLACE FUNCTION plt_resolve_tenant(p_tenant_code text) RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
    SELECT id FROM tenant WHERE tenant_code = upper(p_tenant_code) AND is_active
$$;

CREATE TABLE site (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      uuid         NOT NULL REFERENCES tenant(id),
    site_code      code_t       NOT NULL,
    site_name      varchar(100) NOT NULL,
    time_zone      varchar(50)  NOT NULL,              -- IANA 이름 (예: Asia/Seoul, Asia/Ho_Chi_Minh)
    default_lang   varchar(10)  NOT NULL,
    country_code   char(2),
    address        varchar(300),
    is_active      boolean      NOT NULL DEFAULT true,
    created_at     timestamptz  NOT NULL DEFAULT now(),
    created_by     uuid         NOT NULL,
    updated_at     timestamptz  NOT NULL DEFAULT now(),
    updated_by     uuid         NOT NULL,
    version        integer      NOT NULL DEFAULT 0,
    ext            jsonb        NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT uq_site_code UNIQUE (tenant_id, site_code),
    CONSTRAINT ck_site_code CHECK (site_code ~ '^[A-Z0-9_-]+$')
);
SELECT enable_tenant_rls('site');

CREATE TABLE app_user (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id             uuid         NOT NULL REFERENCES tenant(id),
    login_id              varchar(50)  NOT NULL,
    user_name             varchar(100) NOT NULL,
    email                 varchar(200),
    password_hash         varchar(255),                 -- argon2id 형식 문자열. API 전용 서비스 사용자는 NULL
    default_lang          varchar(10),                  -- NULL 이면 사이트 기본 언어
    default_site_id       uuid         REFERENCES site(id),
    worker_id             uuid,                         -- ref: worker(id)  (MD, 사원증 로그인 연결 · 선택)
    is_service_account    boolean      NOT NULL DEFAULT false,  -- 외부 API(api_client)·공용 단말 계정
    is_active             boolean      NOT NULL DEFAULT true,
    must_change_password  boolean      NOT NULL DEFAULT true,
    failed_login_count    integer      NOT NULL DEFAULT 0,
    locked_until          timestamptz,
    password_changed_at   timestamptz,
    last_login_at         timestamptz,
    session_epoch         integer      NOT NULL DEFAULT 0,   -- 증가시키면 발급된 토큰 모두 무효
    created_at            timestamptz  NOT NULL DEFAULT now(),
    created_by            uuid         NOT NULL,
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    updated_by            uuid         NOT NULL,
    version               integer      NOT NULL DEFAULT 0,
    ext                   jsonb        NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT ck_app_user_pw CHECK (is_service_account OR password_hash IS NOT NULL)
);
CREATE UNIQUE INDEX uq_app_user_login ON app_user (tenant_id, lower(login_id));
CREATE INDEX ix_app_user_worker ON app_user (tenant_id, worker_id) WHERE worker_id IS NOT NULL;
SELECT enable_tenant_rls('app_user');

CREATE TABLE role (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          uuid         REFERENCES tenant(id),     -- NULL = 시스템 기본 역할(템플릿)
    role_code          code_t       NOT NULL,
    role_name          varchar(100) NOT NULL,
    description        varchar(300),
    is_system          boolean      NOT NULL DEFAULT false,    -- 기본 세트에서 복사된 역할 (코드 변경·삭제 금지)
    is_active          boolean      NOT NULL DEFAULT true,
    created_at         timestamptz  NOT NULL DEFAULT now(),
    created_by         uuid         NOT NULL,
    updated_at         timestamptz  NOT NULL DEFAULT now(),
    updated_by         uuid         NOT NULL,
    version            integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_role_code UNIQUE NULLS NOT DISTINCT (tenant_id, role_code),
    CONSTRAINT ck_role_code CHECK (role_code ~ '^[A-Z0-9_]+$')
);
SELECT enable_shared_rls('role');

CREATE TABLE permission (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          uuid         REFERENCES tenant(id),     -- NULL = 패키지 권한 (애플리케이션이 기동 시 등록)
    permission_code    varchar(50)  NOT NULL,                  -- {PART}_{ACTION}
    part_code          varchar(10)  NOT NULL,                  -- PLT, MD, UOM, INV, LOT, WO, PRD, QC, IF, (확장 모듈)
    name_key           varchar(150) NOT NULL,                  -- 화면 표시 메시지 키
    is_active          boolean      NOT NULL DEFAULT true,
    created_at         timestamptz  NOT NULL DEFAULT now(),
    created_by         uuid         NOT NULL,
    updated_at         timestamptz  NOT NULL DEFAULT now(),
    updated_by         uuid         NOT NULL,
    version            integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_permission_code UNIQUE NULLS NOT DISTINCT (tenant_id, permission_code),
    CONSTRAINT ck_permission_code CHECK (permission_code ~ '^[A-Z]+_[A-Z0-9_]+$')
);
SELECT enable_shared_rls('permission');

CREATE TABLE role_permission (
    role_id        uuid        NOT NULL REFERENCES role(id),
    permission_id  uuid        NOT NULL REFERENCES permission(id),
    tenant_id      uuid        REFERENCES tenant(id),          -- role.tenant_id 와 같은 값
    created_at     timestamptz NOT NULL DEFAULT now(),
    created_by     uuid        NOT NULL,
    PRIMARY KEY (role_id, permission_id)
);
CREATE INDEX ix_role_permission_perm ON role_permission (permission_id);
SELECT enable_shared_rls('role_permission');

CREATE TABLE user_role (
    tenant_id   uuid        NOT NULL REFERENCES tenant(id),
    user_id     uuid        NOT NULL REFERENCES app_user(id),
    role_id     uuid        NOT NULL REFERENCES role(id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    created_by  uuid        NOT NULL,
    PRIMARY KEY (user_id, role_id)
);
CREATE INDEX ix_user_role_role ON user_role (tenant_id, role_id);
SELECT enable_tenant_rls('user_role');

CREATE TABLE user_site (
    tenant_id   uuid        NOT NULL REFERENCES tenant(id),
    user_id     uuid        NOT NULL REFERENCES app_user(id),
    site_id     uuid        NOT NULL REFERENCES site(id),
    created_at  timestamptz NOT NULL DEFAULT now(),
    created_by  uuid        NOT NULL,
    PRIMARY KEY (user_id, site_id)
);
CREATE INDEX ix_user_site_site ON user_site (tenant_id, site_id);
SELECT enable_tenant_rls('user_site');

CREATE TABLE code_group (
    id                   uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id            uuid         REFERENCES tenant(id),   -- NULL = 시스템 공통 그룹
    group_code           code_t       NOT NULL,
    group_name           varchar(100) NOT NULL,
    description          varchar(300),
    allow_tenant_values  boolean      NOT NULL DEFAULT true,   -- 시스템 그룹에 테넌트 값 추가 허용
    is_active            boolean      NOT NULL DEFAULT true,
    created_at           timestamptz  NOT NULL DEFAULT now(),
    created_by           uuid         NOT NULL,
    updated_at           timestamptz  NOT NULL DEFAULT now(),
    updated_by           uuid         NOT NULL,
    version              integer      NOT NULL DEFAULT 0,
    ext                  jsonb        NOT NULL DEFAULT '{}'::jsonb,
    CONSTRAINT uq_code_group UNIQUE NULLS NOT DISTINCT (tenant_id, group_code),
    CONSTRAINT ck_code_group_code CHECK (group_code ~ '^[A-Z0-9_]+$')
);
SELECT enable_shared_rls('code_group');

CREATE TABLE code_value (
    id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id      uuid         REFERENCES tenant(id),         -- NULL = 시스템 공통 값
    code_group_id  uuid         NOT NULL REFERENCES code_group(id),
    value_code     code_t       NOT NULL,
    value_name     varchar(100) NOT NULL,                      -- 기본 언어 이름. 번역은 i18n_text(entity_type='CODE_VALUE')
    sort_order     integer      NOT NULL DEFAULT 0,
    attrs          jsonb        NOT NULL DEFAULT '{}'::jsonb,  -- 예: {"requiresMemo": true}
    is_active      boolean      NOT NULL DEFAULT true,
    created_at     timestamptz  NOT NULL DEFAULT now(),
    created_by     uuid         NOT NULL,
    updated_at     timestamptz  NOT NULL DEFAULT now(),
    updated_by     uuid         NOT NULL,
    version        integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_code_value UNIQUE NULLS NOT DISTINCT (tenant_id, code_group_id, value_code),
    CONSTRAINT ck_code_value_code CHECK (value_code ~ '^[A-Z0-9_-]+$')
);
CREATE INDEX ix_code_value_group ON code_value (code_group_id, sort_order);
SELECT enable_shared_rls('code_value');

CREATE TABLE i18n_text (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    uuid         REFERENCES tenant(id),           -- NULL = 시스템 공통 데이터 번역 (표준 단위 등)
    entity_type  varchar(40)  NOT NULL,                        -- ITEM, UOM, CODE_VALUE, DEFECT_CODE, OPERATION ...
    entity_id    uuid         NOT NULL,
    field        varchar(40)  NOT NULL,                        -- name, symbol, description ...
    lang         varchar(10)  NOT NULL,
    value        text         NOT NULL,
    created_at   timestamptz  NOT NULL DEFAULT now(),
    created_by   uuid         NOT NULL,
    updated_at   timestamptz  NOT NULL DEFAULT now(),
    updated_by   uuid         NOT NULL,
    version      integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_i18n_text UNIQUE NULLS NOT DISTINCT (tenant_id, entity_type, entity_id, field, lang),
    CONSTRAINT ck_i18n_text_lang CHECK (lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
);
CREATE INDEX ix_i18n_text_entity ON i18n_text (entity_type, entity_id, lang);
SELECT enable_shared_rls('i18n_text');

CREATE TABLE i18n_message_override (
    id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id    uuid         NOT NULL REFERENCES tenant(id),
    message_key  varchar(150) NOT NULL,                        -- 예: wo.status.released
    lang         varchar(10)  NOT NULL,
    value        text         NOT NULL,
    created_at   timestamptz  NOT NULL DEFAULT now(),
    created_by   uuid         NOT NULL,
    updated_at   timestamptz  NOT NULL DEFAULT now(),
    updated_by   uuid         NOT NULL,
    version      integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_i18n_msg_override UNIQUE (tenant_id, message_key, lang),
    CONSTRAINT ck_i18n_msg_lang CHECK (lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$')
);
SELECT enable_tenant_rls('i18n_message_override');

CREATE TABLE config_value (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id   uuid         REFERENCES tenant(id),            -- SYSTEM 범위만 NULL
    scope       varchar(20)  NOT NULL,                         -- SYSTEM / TENANT / SITE / ITEM_SITE
    site_id     uuid         REFERENCES site(id),              -- SITE, ITEM_SITE
    item_id     uuid,                                          -- ref: item(id)  (MD) ITEM_SITE 만
    config_key  varchar(100) NOT NULL,                         -- {part}.{snake_key}
    value       jsonb        NOT NULL,
    memo        varchar(300),
    created_at  timestamptz  NOT NULL DEFAULT now(),
    created_by  uuid         NOT NULL,
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    updated_by  uuid         NOT NULL,
    version     integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_config_value UNIQUE NULLS NOT DISTINCT (tenant_id, scope, site_id, item_id, config_key),
    CONSTRAINT ck_config_scope CHECK (scope IN ('SYSTEM','TENANT','SITE','ITEM_SITE')),
    CONSTRAINT ck_config_scope_cols CHECK (
        (scope = 'SYSTEM'    AND tenant_id IS NULL     AND site_id IS NULL     AND item_id IS NULL) OR
        (scope = 'TENANT'    AND tenant_id IS NOT NULL AND site_id IS NULL     AND item_id IS NULL) OR
        (scope = 'SITE'      AND tenant_id IS NOT NULL AND site_id IS NOT NULL AND item_id IS NULL) OR
        (scope = 'ITEM_SITE' AND tenant_id IS NOT NULL AND site_id IS NOT NULL AND item_id IS NOT NULL)),
    CONSTRAINT ck_config_key CHECK (config_key ~ '^[a-z]+\.[a-z0-9_]+$')
);
CREATE INDEX ix_config_lookup ON config_value (tenant_id, config_key);
SELECT enable_shared_rls('config_value');

CREATE TABLE numbering_rule (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id     uuid         REFERENCES tenant(id),          -- NULL = 시스템 기본 규칙
    site_id       uuid         REFERENCES site(id),            -- NULL = 테넌트 공통
    target        varchar(30)  NOT NULL,                       -- LOT_RM, LOT_SF, LOT_FG, LOT_SPLIT, RECEIPT, WORK_ORDER ...
    pattern       varchar(100) NOT NULL,                       -- 예: {PFX}{YY}{MM}{DD}-{SEQ:4}
    prefix        varchar(10),                                 -- {PFX} 값
    reset_policy  varchar(10)  NOT NULL DEFAULT 'DAILY',
    seq_start     integer      NOT NULL DEFAULT 1,
    description   varchar(300),
    is_active     boolean      NOT NULL DEFAULT true,
    created_at    timestamptz  NOT NULL DEFAULT now(),
    created_by    uuid         NOT NULL,
    updated_at    timestamptz  NOT NULL DEFAULT now(),
    updated_by    uuid         NOT NULL,
    version       integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_numbering_rule UNIQUE NULLS NOT DISTINCT (tenant_id, site_id, target),
    CONSTRAINT ck_numbering_reset CHECK (reset_policy IN ('NONE','DAILY','MONTHLY','YEARLY','PARENT')),
    CONSTRAINT ck_numbering_site CHECK (site_id IS NULL OR tenant_id IS NOT NULL),
    CONSTRAINT ck_numbering_seq CHECK (pattern ~ '\{SEQ:[1-9][0-9]?\}' AND seq_start >= 0),
    CONSTRAINT ck_numbering_target CHECK (target ~ '^[A-Z][A-Z0-9_]*$')
);
SELECT enable_shared_rls('numbering_rule');

CREATE TABLE numbering_sequence (
    tenant_id   uuid         NOT NULL REFERENCES tenant(id),
    target      varchar(30)  NOT NULL,
    scope_key   varchar(200) NOT NULL,                         -- 예: 'D:20261201' , 'D:20261201|S:HS' , 'P:S261202-0001'
    last_value  bigint       NOT NULL,
    created_at  timestamptz  NOT NULL DEFAULT now(),
    updated_at  timestamptz  NOT NULL DEFAULT now(),
    PRIMARY KEY (tenant_id, target, scope_key)
);
SELECT enable_tenant_rls('numbering_sequence');

CREATE TABLE audit_log (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id          uuid         REFERENCES tenant(id),     -- NULL = 시스템 범위 작업 (테넌트 생성, SYSTEM 설정)
    site_id            uuid,                                   -- 사이트 소속 대상일 때 (FK 없음: 이력 보존)
    entity_type        varchar(40)  NOT NULL,                  -- 테이블 이름 대문자 (ITEM, APP_USER, CONFIG_VALUE ...)
    entity_id          uuid,
    entity_no          varchar(100),                           -- 코드·번호 (검색용)
    action             varchar(30)  NOT NULL,                  -- CREATE, UPDATE, DEACTIVATE, STATUS_FORCE, CANCEL ...
    before_data        jsonb,
    after_data         jsonb,
    changed_fields     text[],
    reason_code        code_t,
    reason             text,
    actor_type         varchar(20)  NOT NULL DEFAULT 'USER',
    user_id            uuid,                                   -- 사용자 또는 api_client 서비스 사용자
    worker_id          uuid,                                   -- 단말 작업자 (있을 때)
    client_request_id  varchar(64),
    ip_address         inet,
    user_agent         varchar(300),
    occurred_at        timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_audit_action CHECK (action ~ '^[A-Z][A-Z0-9_]*$'),
    CONSTRAINT ck_audit_actor CHECK (actor_type IN ('USER','API_CLIENT','SYSTEM'))
);
CREATE INDEX ix_audit_entity ON audit_log (tenant_id, entity_type, entity_id, occurred_at DESC);
CREATE INDEX ix_audit_time   ON audit_log (tenant_id, occurred_at DESC);
CREATE INDEX ix_audit_user   ON audit_log (tenant_id, user_id, occurred_at DESC);
-- 테넌트 행은 그 테넌트만, 시스템 행(tenant_id NULL)은 시스템 컨텍스트만 조회
ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY p_audit_log_tenant ON audit_log
    USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
           OR (tenant_id IS NULL AND NULLIF(current_setting('app.tenant_id', true), '') IS NULL))
    WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
           OR (tenant_id IS NULL AND NULLIF(current_setting('app.tenant_id', true), '') IS NULL));
CREATE TRIGGER tg_audit_log_immutable BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION plt_block_mutation();

CREATE TABLE client_request_log (
    tenant_id          uuid         NOT NULL REFERENCES tenant(id),
    client_request_id  varchar(64)  NOT NULL,
    operation          varchar(60)  NOT NULL,                  -- 예: PRD.reportOperation
    request_hash       char(64)     NOT NULL,                  -- 요청 본문 SHA-256 (같은 ID 다른 요청 검출)
    user_id            uuid         NOT NULL,
    site_id            uuid,
    response_status    smallint,
    response           jsonb,                                  -- 처리 완료 시 저장. 재요청 시 그대로 반환
    created_at         timestamptz  NOT NULL DEFAULT now(),
    completed_at       timestamptz,
    PRIMARY KEY (tenant_id, client_request_id),
    CONSTRAINT ck_crl_id CHECK (client_request_id ~ '^[0-9A-Za-z-]{8,64}$')
);
CREATE INDEX ix_crl_created ON client_request_log (created_at);
SELECT enable_tenant_rls('client_request_log');

CREATE TABLE outbox_event (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),   -- = eventId
    tenant_id          uuid         NOT NULL REFERENCES tenant(id),
    site_id            uuid,
    event_type         varchar(60)  NOT NULL,                  -- PascalCase 과거형
    event_version      integer      NOT NULL DEFAULT 1,
    aggregate_type     varchar(30)  NOT NULL,                  -- LOT, WORK_ORDER, SHIPMENT ...
    aggregate_id       uuid         NOT NULL,
    aggregate_no       varchar(50),
    user_id            uuid,
    client_request_id  varchar(64),                            -- 원인 요청 추적
    payload            jsonb        NOT NULL,                  -- 공통 페이로드 전체 (§4.12)
    occurred_at        timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT ck_outbox_type CHECK (event_type ~ '^[A-Z][A-Za-z0-9]+$')
);
CREATE INDEX ix_outbox_event_agg  ON outbox_event (tenant_id, aggregate_type, aggregate_id, occurred_at);
CREATE INDEX ix_outbox_event_type ON outbox_event (tenant_id, event_type, occurred_at);
SELECT enable_tenant_rls('outbox_event');
CREATE TRIGGER tg_outbox_event_immutable BEFORE UPDATE ON outbox_event
    FOR EACH ROW EXECUTE FUNCTION plt_block_mutation();

-- 구독자별 전달 상태 (이벤트 1건 × 구독자 1건). 기준 문서 §5 에 추가 제안하는 테이블
CREATE TABLE outbox_delivery (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id        uuid         NOT NULL REFERENCES tenant(id),
    event_id         uuid         NOT NULL REFERENCES outbox_event(id),
    subscriber       varchar(100) NOT NULL,                    -- 예: QC.IncomingInspectionRequester, IF.ErpOutbound
    aggregate_id     uuid         NOT NULL,                    -- 순서 보장용 (outbox_event 복사)
    occurred_at      timestamptz  NOT NULL,                    -- 순서 보장용 (outbox_event 복사)
    status           varchar(20)  NOT NULL DEFAULT 'PENDING',
    attempts         integer      NOT NULL DEFAULT 0,
    next_attempt_at  timestamptz  NOT NULL DEFAULT now(),
    last_error_code  varchar(20),
    last_error       text,
    done_at          timestamptz,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    updated_at       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_outbox_delivery UNIQUE (event_id, subscriber),
    CONSTRAINT ck_outbox_delivery_status CHECK (status IN ('PENDING','DONE','FAILED'))
);
CREATE INDEX ix_outbox_delivery_due   ON outbox_delivery (next_attempt_at) WHERE status = 'PENDING';
CREATE INDEX ix_outbox_delivery_order ON outbox_delivery (subscriber, aggregate_id, occurred_at) WHERE status <> 'DONE';
CREATE INDEX ix_outbox_delivery_fail  ON outbox_delivery (tenant_id, updated_at DESC) WHERE status = 'FAILED';
SELECT enable_tenant_rls('outbox_delivery');

-- =====================================================================
-- 14.7 시드 데이터 (시스템 공통 행만, tenant_id NULL)
--   created_by 의 00000000-0000-0000-0000-000000000000 = 시스템 사용자
-- =====================================================================
-- 기본 역할 템플릿 (테넌트 생성 시 테넌트 역할로 복사)
INSERT INTO role (tenant_id, role_code, role_name, description, is_system, created_by, updated_by)
SELECT NULL, v.code, v.name, v.descr, true,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (VALUES
  ('SYS_ADMIN',    '시스템 관리자', '테넌트 생성, 시스템 설정 (패키지 공급사)'),
  ('TENANT_ADMIN', '고객사 관리자', '사용자·권한·설정·기준정보 전체'),
  ('MASTER_MGR',   '기준정보 담당', '품목·BOM·라우팅·검사기준'),
  ('PLANNER',      '생산관리',     '작업지시 생성·확정·마감'),
  ('WAREHOUSE',    '자재·창고',    '입고, 이동, 불출, 출하, 조정 요청'),
  ('OPERATOR',     '작업자',       '작업 시작, 투입, 실적'),
  ('LEADER',       '반장·조장',    '작업자 업무 + 실적 취소, 작업지시 보류'),
  ('QC',           '품질',         '검사, 판정, 보류·해제, 특채 요청'),
  ('QC_MGR',       '품질 관리자',  '특채 승인, 불합격 처리 확정'),
  ('VIEWER',       '조회',         '조회·리포트')
) AS v(code, name, descr);

-- 시스템 기본 채번 규칙 (기준 문서 §4.16)
INSERT INTO numbering_rule (tenant_id, site_id, target, pattern, prefix, reset_policy, description, created_by, updated_by)
SELECT NULL, NULL, v.target, v.pattern, v.pfx, v.reset, v.descr,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (VALUES
  ('LOT_RM',       '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'R',   'DAILY',  '자재 LOT'),
  ('LOT_SF',       '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'S',   'DAILY',  '반제품 LOT'),
  ('LOT_FG',       '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'P',   'DAILY',  '완제품 LOT'),
  ('LOT_SPLIT',    '{PARENT}-{SEQ:2}',          NULL,  'PARENT', '분할 LOT'),
  ('RECEIPT',      '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'RC',  'DAILY',  '입고'),
  ('WORK_ORDER',   '{PFX}-{YY}{MM}{DD}-{SEQ:3}','WO',  'DAILY',  '작업지시'),
  ('MAT_REQUEST',  '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'MR',  'DAILY',  '자재 요청'),
  ('INSP_REQUEST', '{PFX}{YY}{MM}{DD}-{SEQ:4}', 'IR',  'DAILY',  '검사 의뢰'),
  ('SHIP_ORDER',   '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'SO',  'DAILY',  '출하 지시'),
  ('SHIPMENT',     '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'SH',  'DAILY',  '출하'),
  ('ADJUSTMENT',   '{PFX}{YY}{MM}{DD}-{SEQ:3}', 'AJ',  'DAILY',  '재고 조정')
) AS v(target, pattern, pfx, reset, descr);

-- 시스템 공통코드 그룹 (값은 테넌트가 추가 가능)
INSERT INTO code_group (tenant_id, group_code, group_name, description, allow_tenant_values, created_by, updated_by)
SELECT NULL, v.code, v.name, v.descr, true,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (VALUES
  ('HOLD_REASON',     '보류 사유',       'LOT·작업지시 보류'),
  ('RELEASE_REASON',  '보류 해제 사유',  'LOT·작업지시 보류 해제'),
  ('CANCEL_REASON',   '취소 사유',       '실적·문서 취소'),
  ('ADJUST_REASON',   '재고 조정 사유',  '재고 조정'),
  ('SCRAP_REASON',    '폐기 사유',       '재고 폐기'),
  ('REPRINT_REASON',  '라벨 재발행 사유','LOT 라벨 재발행'),
  ('DOWNTIME_REASON', '비가동 사유',     '설비 비가동 (2차 OEE)')
) AS v(code, name, descr);

INSERT INTO code_value (tenant_id, code_group_id, value_code, value_name, sort_order, created_by, updated_by)
SELECT NULL, g.id, v.code, v.name, v.ord,
       '00000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-000000000000'
FROM (VALUES
  ('HOLD_REASON',    'QUALITY_SUSPECT', '품질 의심',    10),
  ('HOLD_REASON',    'CUSTOMER_CLAIM',  '고객 클레임',  20),
  ('HOLD_REASON',    'OTHER',           '기타',         99),
  ('RELEASE_REASON', 'INSPECTED_OK',    '재검사 이상 없음', 10),
  ('RELEASE_REASON', 'OTHER',           '기타',         99),
  ('CANCEL_REASON',  'INPUT_ERROR',     '입력 오류',    10),
  ('CANCEL_REASON',  'OTHER',           '기타',         99),
  ('ADJUST_REASON',  'COUNT_DIFF',      '실사 차이',    10),
  ('ADJUST_REASON',  'OTHER',           '기타',         99),
  ('SCRAP_REASON',   'DAMAGED',         '파손',         10),
  ('SCRAP_REASON',   'EXPIRED',         '유효기간 경과',20),
  ('SCRAP_REASON',   'OTHER',           '기타',         99),
  ('REPRINT_REASON', 'DAMAGED',         '라벨 훼손',    10),
  ('REPRINT_REASON', 'LOST',            '라벨 분실',    20),
  ('REPRINT_REASON', 'PRINT_FAILED',    '출력 실패',    30),
  ('REPRINT_REASON', 'OTHER',           '기타',         99)
) AS v(grp, code, name, ord)
JOIN code_group g ON g.group_code = v.grp AND g.tenant_id IS NULL;

-- ======================================================================
-- MD  (SPEC-MD_기준정보.md)
-- ======================================================================
-- ===== 공정 마스터 (테넌트 공통) =====
CREATE TABLE operation (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    op_code             code_t      NOT NULL,
    op_name             varchar(200) NOT NULL,              -- 기본 언어. 번역은 i18n_text(entity_type='OPERATION')
    op_category         varchar(20),                        -- 공통코드 OP_CATEGORY (PRESS, WELD, PAINT, ASSY, INJECTION ...)
    default_lot_policy  varchar(10) NOT NULL DEFAULT 'KEEP',
    default_qc_required boolean     NOT NULL DEFAULT false,
    description         text,
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_operation_code UNIQUE (tenant_id, op_code),
    CONSTRAINT ck_operation_lot_policy CHECK (default_lot_policy IN ('KEEP','NEW_LOT'))
);
SELECT enable_tenant_rls('operation');

-- ===== 작업장·라인 (사이트 소속, 계층) =====
CREATE TABLE work_center (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL REFERENCES site(id),
    work_center_code    code_t      NOT NULL,
    work_center_name    varchar(200) NOT NULL,
    work_center_type    varchar(10) NOT NULL,               -- AREA 작업장 / LINE 라인
    parent_id           uuid        REFERENCES work_center(id),
    sort_order          integer     NOT NULL DEFAULT 0,
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_work_center_code UNIQUE (tenant_id, site_id, work_center_code),
    CONSTRAINT ck_work_center_type CHECK (work_center_type IN ('AREA','LINE')),
    CONSTRAINT ck_work_center_parent CHECK (parent_id IS NULL OR parent_id <> id)
);
CREATE INDEX ix_work_center_parent ON work_center (tenant_id, site_id, parent_id);
SELECT enable_tenant_rls('work_center');

-- ===== 설비 =====
CREATE TABLE equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL REFERENCES site(id),
    work_center_id      uuid        NOT NULL REFERENCES work_center(id),   -- 소속 라인 (type = LINE)
    equipment_code      code_t      NOT NULL,               -- 설비 라벨 바코드 값
    equipment_name      varchar(200) NOT NULL,
    equipment_type      varchar(20),                        -- 공통코드 EQUIPMENT_TYPE
    maker               varchar(100),
    model_no            varchar(100),
    serial_no           varchar(100),
    install_date        date,
    is_active           boolean     NOT NULL DEFAULT true,  -- ACTIVE / INACTIVE 는 is_active 로 표현
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_equipment_code UNIQUE (tenant_id, site_id, equipment_code)
);
CREATE INDEX ix_equipment_wc ON equipment (tenant_id, work_center_id) WHERE is_active;
SELECT enable_tenant_rls('equipment');

CREATE TABLE warehouse (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL REFERENCES site(id),
    warehouse_code      code_t      NOT NULL,
    warehouse_name      varchar(200) NOT NULL,
    warehouse_type      varchar(20) NOT NULL,
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_warehouse_code UNIQUE (tenant_id, site_id, warehouse_code),
    CONSTRAINT ck_warehouse_type CHECK (warehouse_type IN
        ('RAW','WIP','FG','DEFECT','QUARANTINE','SUPPLIER_RETURN'))
);
SELECT enable_tenant_rls('warehouse');

CREATE TABLE location (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL REFERENCES site(id),        -- warehouse.site_id 복사 (스캔 조회용)
    warehouse_id        uuid        NOT NULL REFERENCES warehouse(id),
    location_code       code_t      NOT NULL,               -- 로케이션 라벨 바코드 값 (사이트 내 유일)
    location_name       varchar(200),
    is_line_side        boolean     NOT NULL DEFAULT false, -- 라인 사이드(현장) 로케이션
    work_center_id      uuid        REFERENCES work_center(id),          -- 라인 사이드면 해당 라인
    is_default          boolean     NOT NULL DEFAULT false, -- 창고 기본 로케이션 (창고 생성 시 자동)
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_location_code UNIQUE (tenant_id, site_id, location_code),
    CONSTRAINT ck_location_line_side CHECK (NOT is_line_side OR work_center_id IS NOT NULL)
);
CREATE INDEX ix_location_wh ON location (tenant_id, warehouse_id);
CREATE UNIQUE INDEX uq_location_wh_default ON location (warehouse_id) WHERE is_default;
CREATE UNIQUE INDEX uq_location_line_side ON location (work_center_id) WHERE is_line_side AND is_active;  -- BR-MD-15
SELECT enable_tenant_rls('location');

CREATE TABLE shift (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL REFERENCES site(id),
    shift_code          code_t      NOT NULL,
    shift_name          varchar(100) NOT NULL,
    start_time          time        NOT NULL,               -- 사이트 현지 시각
    end_time            time        NOT NULL,
    crosses_midnight    boolean     NOT NULL,               -- end_time <= start_time 이면 true. 업무 일자 = 시작일
    break_minutes       integer     NOT NULL DEFAULT 0,     -- 2차 OEE 계획 시간용
    sort_order          integer     NOT NULL DEFAULT 0,
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_shift_code UNIQUE (tenant_id, site_id, shift_code),
    CONSTRAINT ck_shift_midnight CHECK (crosses_midnight = (end_time <= start_time)),
    CONSTRAINT ck_shift_break CHECK (break_minutes >= 0)
);
SELECT enable_tenant_rls('shift');

CREATE TABLE worker (
    id                     uuid        PRIMARY KEY,
    tenant_id              uuid        NOT NULL,
    site_id                uuid        NOT NULL REFERENCES site(id),     -- 소속 공장
    worker_code            code_t      NOT NULL,
    worker_name            varchar(100) NOT NULL,
    badge_no               varchar(50) NOT NULL,            -- 사원증 바코드 값
    user_id                uuid        REFERENCES app_user(id),          -- 로그인 계정 (선택)
    default_lang           varchar(10),                     -- ko, en, vi ... NULL = 사이트 기본 언어
    default_work_center_id uuid        REFERENCES work_center(id),
    default_shift_id       uuid        REFERENCES shift(id),
    is_active              boolean     NOT NULL DEFAULT true,
    ext                    jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_worker_code  UNIQUE (tenant_id, worker_code),
    CONSTRAINT uq_worker_badge UNIQUE (tenant_id, badge_no)
);
CREATE UNIQUE INDEX uq_worker_user ON worker (tenant_id, user_id) WHERE user_id IS NOT NULL;
SELECT enable_tenant_rls('worker');

CREATE TABLE partner (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    partner_code        code_t      NOT NULL,
    partner_name        varchar(200) NOT NULL,
    partner_type        varchar(10) NOT NULL,               -- SUPPLIER / CUSTOMER / BOTH
    erp_code            varchar(50),
    biz_reg_no          varchar(30),
    country_code        varchar(2),
    contact_name        varchar(100),
    phone               varchar(50),
    email               varchar(200),
    source              varchar(10) NOT NULL DEFAULT 'MANUAL',
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_partner_code UNIQUE (tenant_id, partner_code),
    CONSTRAINT ck_partner_type CHECK (partner_type IN ('SUPPLIER','CUSTOMER','BOTH')),
    CONSTRAINT ck_partner_source CHECK (source IN ('MANUAL','EXCEL','ERP'))
);
CREATE UNIQUE INDEX uq_partner_erp ON partner (tenant_id, erp_code) WHERE erp_code IS NOT NULL;
SELECT enable_tenant_rls('partner');

CREATE TABLE defect_code (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    defect_code         code_t      NOT NULL,
    defect_name         varchar(200) NOT NULL,
    defect_category     varchar(20),                        -- 공통코드 DEFECT_CATEGORY
    severity            varchar(10),                        -- MINOR / MAJOR / CRITICAL
    operation_id        uuid        REFERENCES operation(id),            -- NULL = 모든 공정
    sort_order          integer     NOT NULL DEFAULT 0,
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_defect_code UNIQUE (tenant_id, defect_code),
    CONSTRAINT ck_defect_severity CHECK (severity IS NULL OR severity IN ('MINOR','MAJOR','CRITICAL'))
);
CREATE INDEX ix_defect_code_op ON defect_code (tenant_id, operation_id);
SELECT enable_tenant_rls('defect_code');

CREATE TABLE item (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    item_code           code_t      NOT NULL,
    item_name           varchar(200) NOT NULL,              -- 기본 언어. 번역은 i18n_text(entity_type='ITEM')
    item_type           varchar(20) NOT NULL,               -- 공통코드 ITEM_TYPE: RM / SF / FG + 고객사 추가
    item_class          varchar(2)  NOT NULL,               -- LOT·재고 분류 RM / SF / FG (lot.lot_class 의 원천)
    spec                varchar(200),
    base_uom_id         uuid        NOT NULL,               -- ref: uom(id)
    secondary_uom_id    uuid,                               -- ref: uom(id)
    catch_weight        boolean     NOT NULL DEFAULT false,
    cw_expected_factor  factor_t,                           -- 1 기준 단위당 보조 단위 기대값
    cw_tolerance_pct    rate_t,                             -- 3.0000 = ±3%
    lot_controlled      boolean     NOT NULL DEFAULT true,  -- false 면 품목·사이트별 기본 LOT 사용
    shelf_life_days     integer,
    customer_part_no    varchar(50),
    drawing_no          varchar(50),
    source              varchar(10) NOT NULL DEFAULT 'MANUAL',
    is_active           boolean     NOT NULL DEFAULT true,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_code UNIQUE (tenant_id, item_code),
    CONSTRAINT ck_item_class CHECK (item_class IN ('RM','SF','FG')),
    CONSTRAINT ck_item_std_type CHECK (item_type NOT IN ('RM','SF','FG') OR item_type = item_class),
    CONSTRAINT ck_item_cw CHECK (NOT catch_weight OR
        (secondary_uom_id IS NOT NULL AND cw_expected_factor IS NOT NULL AND cw_tolerance_pct IS NOT NULL)),
    CONSTRAINT ck_item_cw_pct CHECK (cw_tolerance_pct IS NULL OR cw_tolerance_pct >= 0),
    CONSTRAINT ck_item_shelf_life CHECK (shelf_life_days IS NULL OR shelf_life_days > 0),
    CONSTRAINT ck_item_source CHECK (source IN ('MANUAL','EXCEL','ERP'))
);
CREATE INDEX ix_item_type ON item (tenant_id, item_type) WHERE is_active;
CREATE INDEX ix_item_customer_part ON item (tenant_id, customer_part_no) WHERE customer_part_no IS NOT NULL;
SELECT enable_tenant_rls('item');

CREATE TABLE bom_header (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    item_id             uuid        NOT NULL REFERENCES item(id),         -- 상위 품목
    rev_no              integer     NOT NULL,                             -- 품목별 1, 2, 3 ...
    status              varchar(10) NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,                                             -- NULL = 무기한
    base_qty            qty_t       NOT NULL DEFAULT 1,
    base_uom_id         uuid        NOT NULL,                             -- ref: uom(id). 상위 품목 기준 단위
    description         text,
    change_reason       text,
    source              varchar(10) NOT NULL DEFAULT 'MANUAL',
    copied_from_id      uuid        REFERENCES bom_header(id),
    approved_by         uuid,
    approved_at         timestamptz,
    obsoleted_by        uuid,
    obsoleted_at        timestamptz,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_bom_rev UNIQUE (tenant_id, item_id, rev_no),
    CONSTRAINT ck_bom_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_bom_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_bom_base_qty CHECK (base_qty > 0),
    CONSTRAINT ck_bom_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
    CONSTRAINT ck_bom_source CHECK (source IN ('MANUAL','EXCEL','ERP'))
);
CREATE INDEX ix_bom_item_status ON bom_header (tenant_id, item_id, status, valid_from);
SELECT enable_tenant_rls('bom_header');

CREATE TABLE bom_line (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    bom_id              uuid        NOT NULL REFERENCES bom_header(id),
    line_no             integer     NOT NULL,               -- 10, 20, 30 ...
    child_item_id       uuid        NOT NULL REFERENCES item(id),
    qty_per             qty_t       NOT NULL,               -- base_qty 당 소요량 (uom_id 단위)
    uom_id              uuid        NOT NULL,               -- ref: uom(id). 라인 소요량 단위
    loss_rate           rate_t      NOT NULL DEFAULT 0,     -- 0.0300 = 3%
    op_seq              integer,                            -- 투입 공정 (라우팅 op_seq). NULL = 첫 공정
    consumption_method  varchar(10),                        -- NULL = item_site 설정 따름. SCAN / BACKFLUSH
    memo                varchar(200),
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_bom_line_no UNIQUE (bom_id, line_no),
    CONSTRAINT ck_bom_line_qty CHECK (qty_per > 0),
    CONSTRAINT ck_bom_line_loss CHECK (loss_rate >= 0 AND loss_rate < 1),
    CONSTRAINT ck_bom_line_op_seq CHECK (op_seq IS NULL OR op_seq > 0),
    CONSTRAINT ck_bom_line_method CHECK (consumption_method IS NULL OR consumption_method IN ('SCAN','BACKFLUSH'))
);
CREATE INDEX ix_bom_line_child ON bom_line (tenant_id, child_item_id);   -- 역전개(where-used)·순환 검사
SELECT enable_tenant_rls('bom_line');

CREATE TABLE routing (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL REFERENCES site(id),
    item_id             uuid        NOT NULL REFERENCES item(id),
    rev_no              integer     NOT NULL,
    status              varchar(10) NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,
    description         text,
    change_reason       text,
    copied_from_id      uuid        REFERENCES routing(id),
    approved_by         uuid,
    approved_at         timestamptz,
    obsoleted_by        uuid,
    obsoleted_at        timestamptz,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_rev UNIQUE (tenant_id, site_id, item_id, rev_no),
    CONSTRAINT ck_routing_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_routing_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_routing_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE INDEX ix_routing_item_status ON routing (tenant_id, site_id, item_id, status, valid_from);
SELECT enable_tenant_rls('routing');

CREATE TABLE routing_operation (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid        NOT NULL,
    routing_id            uuid        NOT NULL REFERENCES routing(id),
    op_seq                integer     NOT NULL,             -- 10, 20, 30 ...
    operation_id          uuid        NOT NULL REFERENCES operation(id),
    work_center_id        uuid        NOT NULL REFERENCES work_center(id),   -- type = LINE
    lot_policy            varchar(10) NOT NULL DEFAULT 'KEEP',
    allow_split           boolean     NOT NULL DEFAULT true,
    allow_merge           boolean     NOT NULL DEFAULT false,
    is_receipt_point      boolean     NOT NULL DEFAULT false, -- 1차: 마지막 공정만 true (BR-MD-11, 서버 자동)
    qc_required           boolean     NOT NULL DEFAULT false, -- 공정검사 의뢰 자동 생성
    op_uom_id             uuid,                             -- ref: uom(id). NULL = 품목 기준 단위
    std_cycle_sec         numeric(12,3),                    -- 2차 OEE: op_uom 1단위당 표준 시간(초)
    receipt_warehouse_id  uuid        REFERENCES warehouse(id),
    receipt_location_id   uuid        REFERENCES location(id),
    description           text,
    ext                   jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_op_seq UNIQUE (routing_id, op_seq),
    CONSTRAINT ck_routing_op_seq CHECK (op_seq > 0),
    CONSTRAINT ck_routing_op_lot_policy CHECK (lot_policy IN ('KEEP','NEW_LOT')),
    CONSTRAINT ck_routing_op_cycle CHECK (std_cycle_sec IS NULL OR std_cycle_sec > 0),
    CONSTRAINT ck_routing_op_receipt CHECK (receipt_location_id IS NULL OR receipt_warehouse_id IS NOT NULL)
);
CREATE INDEX ix_routing_op_operation ON routing_operation (tenant_id, operation_id);
CREATE INDEX ix_routing_op_wc ON routing_operation (tenant_id, work_center_id);
SELECT enable_tenant_rls('routing_operation');

-- 라우팅 공정별 허용 설비 (v1.0 추가 테이블, MD 소유). 행이 없으면 라인의 모든 활성 설비 허용
CREATE TABLE routing_op_equipment (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    routing_op_id       uuid        NOT NULL REFERENCES routing_operation(id) ON DELETE CASCADE,
    equipment_id        uuid        NOT NULL REFERENCES equipment(id),
    is_default          boolean     NOT NULL DEFAULT false,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_routing_op_equipment UNIQUE (routing_op_id, equipment_id)
);
CREATE UNIQUE INDEX uq_routing_op_equipment_default ON routing_op_equipment (routing_op_id) WHERE is_default;
CREATE INDEX ix_routing_op_equipment_eq ON routing_op_equipment (tenant_id, equipment_id);
SELECT enable_tenant_rls('routing_op_equipment');

-- 정책 컬럼이 NULL 이면 "상속": 설정 md.default_* (SITE > TENANT > SYSTEM) 값을 쓴다 (§4.4, BR-MD-04)
CREATE TABLE item_site (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid        NOT NULL,
    site_id               uuid        NOT NULL REFERENCES site(id),
    item_id               uuid        NOT NULL REFERENCES item(id),
    default_warehouse_id  uuid        REFERENCES warehouse(id),   -- 입고·생산입고 기본 창고
    default_location_id   uuid        REFERENCES location(id),
    lot_gen_rule          varchar(20),                -- PER_RECEIPT_LINE / PER_SUPPLIER_LOT / PER_PACKAGE / PER_WO / PER_QTY / PER_SHIFT / PER_DAY / MANUAL
    lot_size              qty_t,                      -- PER_QTY 일 때 필수 (기준 단위)
    qc_on_receipt         boolean,                    -- 수입검사 대상
    qc_on_final           boolean,                    -- 최종(생산입고) 검사 대상
    qc_on_shipping        boolean,                    -- 출하검사 대상 (2차 확장 지점)
    expiry_required       boolean,                    -- 입고 시 유효기간 필수
    issue_rule            varchar(10),                -- FIFO / FEFO / NONE
    issue_rule_enforce    varchar(10),                -- OFF / WARN / BLOCK
    consumption_method    varchar(10),                -- SCAN / BACKFLUSH
    defect_handling       varchar(15),                -- SPLIT_HOLD / RECORD_ONLY
    over_production_rate  rate_t,                     -- 0.0500 = 5%
    safety_stock          qty_t,                      -- 2차 (재고 알림)
    default_routing_id    uuid        REFERENCES routing(id),
    default_bom_id        uuid        REFERENCES bom_header(id),
    is_active             boolean     NOT NULL DEFAULT true,
    ext                   jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_site UNIQUE (tenant_id, site_id, item_id),
    CONSTRAINT ck_item_site_lot_gen CHECK (lot_gen_rule IS NULL OR lot_gen_rule IN
        ('PER_RECEIPT_LINE','PER_SUPPLIER_LOT','PER_PACKAGE','PER_WO','PER_QTY','PER_SHIFT','PER_DAY','MANUAL')),
    CONSTRAINT ck_item_site_lot_size CHECK (lot_size IS NULL OR lot_size > 0),
    CONSTRAINT ck_item_site_per_qty CHECK (lot_gen_rule IS DISTINCT FROM 'PER_QTY' OR lot_size IS NOT NULL),
    CONSTRAINT ck_item_site_issue CHECK (issue_rule IS NULL OR issue_rule IN ('FIFO','FEFO','NONE')),
    CONSTRAINT ck_item_site_enforce CHECK (issue_rule_enforce IS NULL OR issue_rule_enforce IN ('OFF','WARN','BLOCK')),
    CONSTRAINT ck_item_site_consume CHECK (consumption_method IS NULL OR consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_item_site_defect CHECK (defect_handling IS NULL OR defect_handling IN ('SPLIT_HOLD','RECORD_ONLY')),
    CONSTRAINT ck_item_site_over CHECK (over_production_rate IS NULL OR over_production_rate >= 0),
    CONSTRAINT ck_item_site_safety CHECK (safety_stock IS NULL OR safety_stock >= 0),
    CONSTRAINT ck_item_site_loc CHECK (default_location_id IS NULL OR default_warehouse_id IS NOT NULL)
);
CREATE INDEX ix_item_site_item ON item_site (tenant_id, item_id);
SELECT enable_tenant_rls('item_site');

CREATE TABLE inspection_spec (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    item_id             uuid        NOT NULL REFERENCES item(id),
    insp_type           varchar(20) NOT NULL,               -- 공통코드 INSP_TYPE: RECEIVING / IN_PROCESS / FINAL / SHIPPING + 고객사 추가
    operation_id        uuid        REFERENCES operation(id),            -- IN_PROCESS 일 때 필수
    rev_no              integer     NOT NULL,
    status              varchar(10) NOT NULL DEFAULT 'DRAFT',
    valid_from          date        NOT NULL,
    valid_to            date,
    sample_method       varchar(10) NOT NULL DEFAULT 'FIXED', -- FULL 전수 / FIXED 고정 n개 / PERCENT 비율 (AQL 은 2차)
    sample_size         integer,                            -- FIXED 일 때 시료 수
    sample_pct          rate_t,                             -- PERCENT 일 때 0.1000 = 10%
    description         text,
    change_reason       text,
    copied_from_id      uuid        REFERENCES inspection_spec(id),
    approved_by         uuid,
    approved_at         timestamptz,
    obsoleted_by        uuid,
    obsoleted_at        timestamptz,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_spec_rev UNIQUE NULLS NOT DISTINCT (tenant_id, item_id, insp_type, operation_id, rev_no),
    CONSTRAINT ck_insp_spec_status CHECK (status IN ('DRAFT','APPROVED','OBSOLETE')),
    CONSTRAINT ck_insp_spec_valid CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_insp_spec_op CHECK (insp_type <> 'IN_PROCESS' OR operation_id IS NOT NULL),
    CONSTRAINT ck_insp_spec_sample CHECK (
        (sample_method = 'FULL') OR
        (sample_method = 'FIXED'   AND sample_size IS NOT NULL AND sample_size > 0) OR
        (sample_method = 'PERCENT' AND sample_pct IS NOT NULL AND sample_pct > 0 AND sample_pct <= 1)),
    CONSTRAINT ck_insp_spec_approved CHECK (status = 'DRAFT' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE INDEX ix_insp_spec_lookup ON inspection_spec (tenant_id, item_id, insp_type, status);
SELECT enable_tenant_rls('inspection_spec');

CREATE TABLE inspection_spec_item (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    spec_id             uuid        NOT NULL REFERENCES inspection_spec(id),
    seq                 integer     NOT NULL,
    check_name          varchar(200) NOT NULL,              -- 검사 항목 이름. 번역은 i18n_text(entity_type='INSP_SPEC_ITEM')
    method              varchar(10) NOT NULL,               -- MEASURE 측정 / PASS_FAIL 합부 / COUNT 개수
    target_value        numeric(18,6),
    lsl                 numeric(18,6),                      -- 하한 규격
    usl                 numeric(18,6),                      -- 상한 규격
    uom_id              uuid,                               -- ref: uom(id). 측정 단위 (BR-UOM-12)
    decimals            smallint,
    is_critical         boolean     NOT NULL DEFAULT false, -- 불합격 시 전체 불합격 제안
    instrument          varchar(100),                       -- 측정기
    sample_size         integer,                            -- 항목별 시료 수 (NULL = 헤더 따름)
    memo                varchar(200),
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_spec_item_seq UNIQUE (spec_id, seq),
    CONSTRAINT ck_insp_spec_item_method CHECK (method IN ('MEASURE','PASS_FAIL','COUNT')),
    CONSTRAINT ck_insp_spec_item_limits CHECK (lsl IS NULL OR usl IS NULL OR lsl <= usl),
    CONSTRAINT ck_insp_spec_item_measure CHECK (method <> 'MEASURE' OR lsl IS NOT NULL OR usl IS NOT NULL),
    CONSTRAINT ck_insp_spec_item_decimals CHECK (decimals IS NULL OR decimals BETWEEN 0 AND 6),
    CONSTRAINT ck_insp_spec_item_sample CHECK (sample_size IS NULL OR sample_size > 0)
);
SELECT enable_tenant_rls('inspection_spec_item');

-- ======================================================================
-- UOM  (SPEC-UOM_단위.md)
-- ======================================================================
-- =====================================================================
-- UOM 단위 (실행 순서: PLT → MD → UOM → LOT → ...)
-- 사용: PLT 도메인 qty_t, factor_t, code_t / 함수 enable_shared_rls, enable_tenant_rls
-- 참조: MD item(id)
-- =====================================================================

-- ===== 차원 (시스템 공통, tenant_id 항상 NULL) =====
CREATE TABLE uom_dimension (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid,                                   -- 항상 NULL (시스템 공통, 공유 RLS 정책용)
    dimension_code  code_t       NOT NULL,                  -- COUNT / MASS / LENGTH / AREA / VOLUME / TIME / ENERGY / RATIO / PACKAGE
    dimension_name  varchar(100) NOT NULL,
    ref_uom_code    code_t,                                 -- 차원 기준 단위 코드 (PACKAGE 는 NULL)
    sort_order      integer      NOT NULL DEFAULT 0,
    created_at      timestamptz  NOT NULL DEFAULT now(),
    created_by      uuid         NOT NULL,
    updated_at      timestamptz  NOT NULL DEFAULT now(),
    updated_by      uuid         NOT NULL,
    version         integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_uom_dimension_code UNIQUE (dimension_code),
    CONSTRAINT ck_uom_dimension_system CHECK (tenant_id IS NULL),
    CONSTRAINT ck_uom_dimension_code CHECK (dimension_code IN
        ('COUNT','MASS','LENGTH','AREA','VOLUME','TIME','ENERGY','RATIO','PACKAGE')),
    CONSTRAINT ck_uom_dimension_ref CHECK ((dimension_code = 'PACKAGE') = (ref_uom_code IS NULL))
);
SELECT enable_shared_rls('uom_dimension');

-- ===== 단위 (시스템 표준: tenant_id NULL, 고객사 단위: tenant_id 값) =====
CREATE TABLE uom (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid,                                   -- NULL = 시스템 표준 단위
    uom_code        code_t       NOT NULL,
    uom_name        varchar(100) NOT NULL,                  -- 기본 언어 이름. 번역은 i18n_text(entity_type='UOM')
    dimension_code  code_t       NOT NULL REFERENCES uom_dimension(dimension_code),
    dim_factor      factor_t,                               -- 1 단위 = dim_factor × 차원 기준 단위. PACKAGE 는 NULL
    decimals        smallint     NOT NULL DEFAULT 3,
    rounding_mode   varchar(20)  NOT NULL DEFAULT 'HALF_UP',
    std_code        varchar(10),                            -- UN/ECE Rec 20
    is_system       boolean      GENERATED ALWAYS AS (tenant_id IS NULL) STORED,
    is_active       boolean      NOT NULL DEFAULT true,
    ext             jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at      timestamptz  NOT NULL DEFAULT now(),
    created_by      uuid         NOT NULL,
    updated_at      timestamptz  NOT NULL DEFAULT now(),
    updated_by      uuid         NOT NULL,
    version         integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_uom_code UNIQUE NULLS NOT DISTINCT (tenant_id, uom_code),
    CONSTRAINT ck_uom_code_format CHECK (uom_code ~ '^[A-Z0-9_-]{1,20}$'),
    CONSTRAINT ck_uom_decimals CHECK (decimals BETWEEN 0 AND 6),
    CONSTRAINT ck_uom_rounding CHECK (rounding_mode IN ('HALF_UP','UP','DOWN')),
    CONSTRAINT ck_uom_factor CHECK (
        (dimension_code = 'PACKAGE' AND dim_factor IS NULL) OR
        (dimension_code <> 'PACKAGE' AND dim_factor IS NOT NULL))
);
CREATE INDEX ix_uom_dimension ON uom (dimension_code);
CREATE INDEX ix_uom_tenant    ON uom (tenant_id) WHERE tenant_id IS NOT NULL;

-- BR-UOM-13: 고객사 단위 코드는 시스템 단위 코드와 같을 수 없다
CREATE FUNCTION uom_check_code_not_system() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.tenant_id IS NOT NULL AND EXISTS (
        SELECT 1 FROM uom s WHERE s.tenant_id IS NULL AND s.uom_code = NEW.uom_code
    ) THEN
        RAISE EXCEPTION 'UOM-E012 uom code % duplicates system uom', NEW.uom_code
            USING ERRCODE = '23505';
    END IF;
    RETURN NEW;
END;
$$;
CREATE TRIGGER trg_uom_code_not_system
    BEFORE INSERT OR UPDATE OF uom_code, tenant_id ON uom
    FOR EACH ROW EXECUTE FUNCTION uom_check_code_not_system();

SELECT enable_shared_rls('uom');

-- ===== 품목별 환산과 용도 =====
CREATE TABLE item_uom (
    id                   uuid        PRIMARY KEY,
    tenant_id            uuid        NOT NULL,
    item_id              uuid        NOT NULL REFERENCES item(id),
    uom_id               uuid        NOT NULL REFERENCES uom(id),
    factor_to_base       factor_t,                                  -- 1 uom = factor × 품목 기준 단위. 가변·공통 환산 단위는 NULL
    is_variable          boolean     NOT NULL DEFAULT false,        -- ROLL, COIL 처럼 LOT마다 다름 → lot_uom_measure 필수
    pack_parent_uom_id   uuid        REFERENCES uom(id),            -- 포장 계층 표시용 (PLT 의 부모 = BOX)
    use_purchase         boolean     NOT NULL DEFAULT false,
    use_receipt          boolean     NOT NULL DEFAULT false,
    use_issue            boolean     NOT NULL DEFAULT false,        -- 투입·불출·BOM
    use_production       boolean     NOT NULL DEFAULT false,
    use_sales            boolean     NOT NULL DEFAULT false,
    use_shipping_pack    boolean     NOT NULL DEFAULT false,
    is_default_purchase  boolean     NOT NULL DEFAULT false,
    is_default_sales     boolean     NOT NULL DEFAULT false,
    valid_from           date        NOT NULL DEFAULT DATE '1900-01-01',
    valid_to             date,                                      -- NULL = 계속 유효 (포함 날짜)
    is_active            boolean     NOT NULL DEFAULT true,
    ext                  jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at           timestamptz NOT NULL DEFAULT now(),
    created_by           uuid        NOT NULL,
    updated_at           timestamptz NOT NULL DEFAULT now(),
    updated_by           uuid        NOT NULL,
    version              integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_item_uom UNIQUE (tenant_id, item_id, uom_id, valid_from),
    CONSTRAINT ck_item_uom_variable CHECK (NOT (is_variable AND factor_to_base IS NOT NULL)),
    CONSTRAINT ck_item_uom_period CHECK (valid_to IS NULL OR valid_to >= valid_from),
    CONSTRAINT ck_item_uom_parent CHECK (pack_parent_uom_id IS NULL OR pack_parent_uom_id <> uom_id)
);
-- 고정 계수 필수 여부(PACKAGE 차원 단위는 is_variable 또는 factor 필수)는 uom 차원 조회가 필요하므로 서비스(UOM-F02)에서 검증
CREATE INDEX ix_item_uom_item ON item_uom (tenant_id, item_id) WHERE is_active;
SELECT enable_tenant_rls('item_uom');

-- ===== LOT별 실측 환산 =====
CREATE TABLE lot_uom_measure (
    id              uuid        PRIMARY KEY,
    tenant_id       uuid        NOT NULL,
    site_id         uuid        NOT NULL,
    lot_id          uuid        NOT NULL,                  -- ref: lot(id)  (LOT 파트가 UOM 뒤에 생성되어 FK 없음)
    item_id         uuid        NOT NULL REFERENCES item(id),
    uom_id          uuid        NOT NULL REFERENCES uom(id),
    factor_to_base  factor_t    NOT NULL,                  -- 예: 1 ROLL = 98.5 M
    source          varchar(20) NOT NULL DEFAULT 'MANUAL',
    measured_at     timestamptz NOT NULL DEFAULT now(),
    measured_by     uuid        NOT NULL,
    ref_doc_type    varchar(20),                           -- RECEIPT / PROD_REPORT / MANUAL_FIX
    ref_doc_id      uuid,
    created_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid        NOT NULL,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    updated_by      uuid        NOT NULL,
    version         integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_lot_uom_measure UNIQUE (tenant_id, lot_id, uom_id),
    CONSTRAINT ck_lot_uom_measure_source CHECK (source IN ('MANUAL','SCALE','METER','SUPPLIER'))
);
CREATE INDEX ix_lot_uom_measure_item ON lot_uom_measure (tenant_id, item_id);
SELECT enable_tenant_rls('lot_uom_measure');

-- ===== 시드: 차원 (시스템 공통) =====
INSERT INTO uom_dimension (id, tenant_id, dimension_code, dimension_name, ref_uom_code, sort_order, created_by, updated_by) VALUES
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
INSERT INTO uom (id, tenant_id, uom_code, uom_name, dimension_code, dim_factor, decimals, std_code, created_by, updated_by)
SELECT v.id::uuid, NULL, v.code, v.name, v.dim, v.factor::numeric, v.dec, v.std,
       '00000000-0000-0000-0000-000000000000'::uuid, '00000000-0000-0000-0000-000000000000'::uuid
FROM (VALUES
 ('00000000-0000-7000-8000-000000000101', 'EA',   '개',            'COUNT',   '1',             0, 'C62'),
 ('00000000-0000-7000-8000-000000000102', 'PR',   '쌍',            'COUNT',   '2',             0, 'PR'),
 ('00000000-0000-7000-8000-000000000103', 'DZ',   '다스',          'COUNT',   '12',            0, 'DZN'),
 ('00000000-0000-7000-8000-000000000111', 'MG',   '밀리그램',      'MASS',    '0.000001',      0, 'MGM'),
 ('00000000-0000-7000-8000-000000000112', 'G',    '그램',          'MASS',    '0.001',         1, 'GRM'),
 ('00000000-0000-7000-8000-000000000113', 'KG',   '킬로그램',      'MASS',    '1',             3, 'KGM'),
 ('00000000-0000-7000-8000-000000000114', 'TON',  '톤(미터톤)',    'MASS',    '1000',          3, 'TNE'),
 ('00000000-0000-7000-8000-000000000115', 'LB',   '파운드',        'MASS',    '0.45359237',    3, 'LBR'),
 ('00000000-0000-7000-8000-000000000121', 'MM',   '밀리미터',      'LENGTH',  '0.001',         1, 'MMT'),
 ('00000000-0000-7000-8000-000000000122', 'CM',   '센티미터',      'LENGTH',  '0.01',          1, 'CMT'),
 ('00000000-0000-7000-8000-000000000123', 'M',    '미터',          'LENGTH',  '1',             2, 'MTR'),
 ('00000000-0000-7000-8000-000000000124', 'IN',   '인치',          'LENGTH',  '0.0254',        2, 'INH'),
 ('00000000-0000-7000-8000-000000000125', 'FT',   '피트',          'LENGTH',  '0.3048',        2, 'FOT'),
 ('00000000-0000-7000-8000-000000000126', 'YD',   '야드',          'LENGTH',  '0.9144',        2, 'YRD'),
 ('00000000-0000-7000-8000-000000000131', 'M2',   '제곱미터',      'AREA',    '1',             3, 'MTK'),
 ('00000000-0000-7000-8000-000000000132', 'FT2',  '제곱피트',      'AREA',    '0.09290304',    2, 'FTK'),
 ('00000000-0000-7000-8000-000000000133', 'YD2',  '제곱야드',      'AREA',    '0.83612736',    2, 'YDK'),
 ('00000000-0000-7000-8000-000000000141', 'ML',   '밀리리터',      'VOLUME',  '0.001',         0, 'MLT'),
 ('00000000-0000-7000-8000-000000000142', 'L',    '리터',          'VOLUME',  '1',             3, 'LTR'),
 ('00000000-0000-7000-8000-000000000143', 'KL',   '킬로리터',      'VOLUME',  '1000',          3, 'KLT'),
 ('00000000-0000-7000-8000-000000000144', 'M3',   '세제곱미터',    'VOLUME',  '1000',          3, 'MTQ'),
 ('00000000-0000-7000-8000-000000000145', 'GAL',  '갤런(US)',      'VOLUME',  '3.785411784',   3, 'GLL'),
 ('00000000-0000-7000-8000-000000000146', 'BBL',  '배럴(US, 석유)', 'VOLUME', '158.987294928', 3, 'BLL'),
 ('00000000-0000-7000-8000-000000000151', 'SEC',  '초',            'TIME',    '1',             0, 'SEC'),
 ('00000000-0000-7000-8000-000000000152', 'MIN',  '분',            'TIME',    '60',            2, 'MIN'),
 ('00000000-0000-7000-8000-000000000153', 'HR',   '시간',          'TIME',    '3600',          2, 'HUR'),
 ('00000000-0000-7000-8000-000000000161', 'KWH',  '킬로와트시',    'ENERGY',  '1',             3, 'KWH'),
 ('00000000-0000-7000-8000-000000000171', 'PCT',  '퍼센트',        'RATIO',   '1',             3, 'P1'),
 ('00000000-0000-7000-8000-000000000172', 'PPM',  'ppm',           'RATIO',   '0.0001',        1, '59'),
 ('00000000-0000-7000-8000-000000000181', 'BOX',  '박스',          'PACKAGE', NULL,            0, NULL),
 ('00000000-0000-7000-8000-000000000182', 'PLT',  '팔레트',        'PACKAGE', NULL,            0, NULL),
 ('00000000-0000-7000-8000-000000000183', 'ROLL', '롤',            'PACKAGE', NULL,            0, NULL),
 ('00000000-0000-7000-8000-000000000184', 'COIL', '코일',          'PACKAGE', NULL,            0, NULL),
 ('00000000-0000-7000-8000-000000000185', 'DRUM', '드럼',          'PACKAGE', NULL,            0, NULL),
 ('00000000-0000-7000-8000-000000000186', 'BAG',  '포대',          'PACKAGE', NULL,            0, NULL),
 ('00000000-0000-7000-8000-000000000187', 'REEL', '릴',            'PACKAGE', NULL,            0, NULL),
 ('00000000-0000-7000-8000-000000000188', 'SET',  '세트',          'PACKAGE', NULL,            0, 'SET')
) AS v(id, code, name, dim, factor, dec, std);

-- ======================================================================
-- LOT  (SPEC-LOT_LOT추적.md)
-- ======================================================================
-- =====================================================================
-- LOT 파트 DDL (PostgreSQL 16)
-- 선행: PLT(qty_t, enable_tenant_rls, site), MD(item, partner), UOM(uom)
-- 뒤 순서 파트(WO, QC, IF) 참조 컬럼은 FK 없이 uuid
-- =====================================================================

CREATE TABLE lot (
    id                    uuid         PRIMARY KEY,
    tenant_id             uuid         NOT NULL,
    site_id               uuid         NOT NULL REFERENCES site(id),
    lot_no                varchar(50)  NOT NULL,
    item_id               uuid         NOT NULL REFERENCES item(id),
    lot_class             varchar(20)  NOT NULL,
    origin                varchar(20)  NOT NULL,
    stage                 varchar(20)  NOT NULL DEFAULT 'STOCK',
    status                varchar(20)  NOT NULL,
    op_state              varchar(20),
    is_default            boolean      NOT NULL DEFAULT false,
    qty                   qty_t        NOT NULL DEFAULT 0,
    qty2                  qty_t,
    initial_qty           qty_t        NOT NULL DEFAULT 0,
    base_uom_id           uuid         NOT NULL REFERENCES uom(id),
    qty2_uom_id           uuid         REFERENCES uom(id),
    lot_date              date         NOT NULL,
    wo_id                 uuid,                              -- ref: work_order(id)
    current_wo_op_id      uuid,                              -- ref: wo_operation(id)
    parent_lot_id         uuid         REFERENCES lot(id),
    supplier_id           uuid         REFERENCES partner(id),
    supplier_lot_no       varchar(80),
    origin_doc_type       varchar(30),
    origin_doc_id         uuid,
    mfg_date              date,
    expiry_date           date,
    received_at           timestamptz,
    qc_judgement          varchar(20),
    last_insp_request_id  uuid,                              -- ref: inspection_request(id)
    status_before_hold    varchar(20),
    hold_source           varchar(20),
    hold_reason_code      varchar(30),
    held_at               timestamptz,
    closed_at             timestamptz,
    ext                   jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at            timestamptz  NOT NULL DEFAULT now(),
    created_by            uuid         NOT NULL,
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    updated_by            uuid         NOT NULL,
    version               integer      NOT NULL DEFAULT 0,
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
    CONSTRAINT ck_lot_split_parent CHECK (origin <> 'SPLIT' OR parent_lot_id IS NOT NULL)
);
CREATE UNIQUE INDEX uq_lot_default ON lot (tenant_id, site_id, item_id) WHERE is_default;
CREATE INDEX ix_lot_item_status  ON lot (tenant_id, site_id, item_id, status);
CREATE INDEX ix_lot_wo           ON lot (tenant_id, wo_id) WHERE wo_id IS NOT NULL;
CREATE INDEX ix_lot_process      ON lot (tenant_id, site_id, current_wo_op_id) WHERE stage = 'PROCESS';
CREATE INDEX ix_lot_supplier_lot ON lot (tenant_id, supplier_lot_no) WHERE supplier_lot_no IS NOT NULL;
CREATE INDEX ix_lot_expiry       ON lot (tenant_id, site_id, item_id, expiry_date) WHERE status = 'AVAILABLE';
CREATE INDEX ix_lot_on_hold      ON lot (tenant_id, site_id, held_at) WHERE status = 'ON_HOLD';
CREATE INDEX ix_lot_parent       ON lot (parent_lot_id) WHERE parent_lot_id IS NOT NULL;
CREATE INDEX ix_lot_origin_doc   ON lot (tenant_id, origin_doc_type, origin_doc_id);
CREATE INDEX ix_lot_lot_no       ON lot (tenant_id, lot_no);
SELECT enable_tenant_rls('lot');

-- LOT 상태 이력 (불변)
CREATE TABLE lot_status_history (
    id            uuid         PRIMARY KEY,
    tenant_id     uuid         NOT NULL,
    site_id       uuid         NOT NULL,
    lot_id        uuid         NOT NULL REFERENCES lot(id),
    from_status   varchar(20),
    to_status     varchar(20)  NOT NULL,
    from_stage    varchar(20),
    to_stage      varchar(20),
    hold_source   varchar(20),
    reason_code   varchar(30),
    memo          text,
    ref_doc_type  varchar(30),            -- INSPECTION_REQUEST / QC_DISPOSITION / HOLD / TRACE_HOLD / LOT_SPLIT / LOT_MERGE / WIP_OP_RECORD / INV_TXN ...
    ref_doc_id    uuid,
    ref_doc_no    varchar(50),
    created_at    timestamptz  NOT NULL DEFAULT now(),
    created_by    uuid         NOT NULL,
    CONSTRAINT ck_lsh_to_status CHECK (to_status IN ('PENDING_QC','AVAILABLE','ON_HOLD','CONSUMED','SHIPPED','SCRAPPED','RETURNED')),
    CONSTRAINT ck_lsh_from_status CHECK (from_status IS NULL OR from_status IN ('PENDING_QC','AVAILABLE','ON_HOLD','CONSUMED','SHIPPED','SCRAPPED','RETURNED')),
    CONSTRAINT ck_lsh_stage CHECK ((from_stage IS NULL OR from_stage IN ('STOCK','PROCESS')) AND (to_stage IS NULL OR to_stage IN ('STOCK','PROCESS')))
);
CREATE INDEX ix_lsh_lot ON lot_status_history (lot_id, created_at);
CREATE INDEX ix_lsh_ref ON lot_status_history (tenant_id, ref_doc_type, ref_doc_id);
SELECT enable_tenant_rls('lot_status_history');

-- 계보 (불변, reversed 표시만 허용)
CREATE TABLE lot_genealogy (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid         NOT NULL,
    site_id          uuid         NOT NULL,
    parent_lot_id    uuid         NOT NULL REFERENCES lot(id),
    child_lot_id     uuid         NOT NULL REFERENCES lot(id),
    rel_type         varchar(20)  NOT NULL,
    qty              qty_t        NOT NULL,     -- 부모 LOT 기준 단위의 사용 수량
    qty2             qty_t,
    ref_doc_type     varchar(30),               -- MATERIAL_CONSUMPTION / WIP_OP_RECORD / LOT_SPLIT / LOT_MERGE ...
    ref_doc_id       uuid,
    reversed         boolean      NOT NULL DEFAULT false,
    reversed_at      timestamptz,
    reversed_by      uuid,
    reversal_ref_id  uuid,                      -- 취소를 일으킨 문서 (예: 실적 취소)
    created_at       timestamptz  NOT NULL DEFAULT now(),
    created_by       uuid         NOT NULL,
    CONSTRAINT ck_gen_self CHECK (parent_lot_id <> child_lot_id),
    CONSTRAINT ck_gen_rel CHECK (rel_type IN ('CONSUME','TRANSFORM','SPLIT','MERGE')),
    CONSTRAINT ck_gen_qty CHECK (qty >= 0),
    CONSTRAINT ck_gen_reversed CHECK ((reversed AND reversed_at IS NOT NULL AND reversed_by IS NOT NULL)
                                   OR (NOT reversed AND reversed_at IS NULL))
);
CREATE INDEX ix_gen_parent ON lot_genealogy (parent_lot_id) WHERE NOT reversed;
CREATE INDEX ix_gen_child  ON lot_genealogy (child_lot_id)  WHERE NOT reversed;
CREATE INDEX ix_gen_ref    ON lot_genealogy (tenant_id, ref_doc_type, ref_doc_id);
CREATE UNIQUE INDEX uq_gen_ref ON lot_genealogy (tenant_id, ref_doc_type, ref_doc_id, parent_lot_id, child_lot_id)
    WHERE ref_doc_id IS NOT NULL AND NOT reversed;
SELECT enable_tenant_rls('lot_genealogy');

-- 라벨 발행 이력
CREATE TABLE lot_label_print (
    id                 uuid         PRIMARY KEY,
    tenant_id          uuid         NOT NULL,
    site_id            uuid         NOT NULL,
    lot_id             uuid         NOT NULL REFERENCES lot(id),
    label_type         varchar(20)  NOT NULL DEFAULT 'LOT_LABEL',
    template_code      varchar(30),             -- NULL이면 IF가 품목·유형 기본 양식 선택 (ref: label_template)
    printer_id         uuid,                    -- ref: printer(id)
    lang               varchar(10)  NOT NULL,
    copies             integer      NOT NULL DEFAULT 1,
    is_reprint         boolean      NOT NULL DEFAULT false,
    reason_code        varchar(30),
    memo               text,
    request_source     varchar(20)  NOT NULL DEFAULT 'MANUAL',
    status             varchar(20)  NOT NULL DEFAULT 'REQUESTED',
    attempts           integer      NOT NULL DEFAULT 0,
    error_message      text,
    printed_at         timestamptz,
    client_request_id  varchar(64),
    created_at         timestamptz  NOT NULL DEFAULT now(),
    created_by         uuid         NOT NULL,
    updated_at         timestamptz  NOT NULL DEFAULT now(),
    updated_by         uuid         NOT NULL,
    version            integer      NOT NULL DEFAULT 0,
    CONSTRAINT ck_llp_type CHECK (label_type IN ('LOT_LABEL','RUN_CARD')),
    CONSTRAINT ck_llp_copies CHECK (copies BETWEEN 1 AND 99),
    CONSTRAINT ck_llp_source CHECK (request_source IN ('AUTO','MANUAL')),
    CONSTRAINT ck_llp_status CHECK (status IN ('REQUESTED','PRINTED','FAILED','CANCELLED')),
    CONSTRAINT ck_llp_reprint CHECK (NOT is_reprint OR reason_code IS NOT NULL),
    CONSTRAINT ck_llp_printed CHECK (status <> 'PRINTED' OR printed_at IS NOT NULL)
);
CREATE INDEX ix_llp_lot    ON lot_label_print (lot_id, created_at);
CREATE INDEX ix_llp_status ON lot_label_print (tenant_id, site_id, status) WHERE status IN ('REQUESTED','FAILED');
SELECT enable_tenant_rls('lot_label_print');

-- 불변 보호: 계보는 reversed 관련 컬럼만 UPDATE 허용, DELETE 금지 (상태 이력은 앱 계정에서 UPDATE·DELETE 권한 회수)
CREATE OR REPLACE FUNCTION lot_genealogy_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'LOT-E030 lot_genealogy rows cannot be deleted' USING ERRCODE = 'P0001';
    END IF;
    IF NEW.parent_lot_id <> OLD.parent_lot_id OR NEW.child_lot_id <> OLD.child_lot_id
       OR NEW.rel_type <> OLD.rel_type OR NEW.qty <> OLD.qty
       OR NEW.tenant_id <> OLD.tenant_id OR NEW.created_at <> OLD.created_at
       OR (OLD.reversed AND NOT NEW.reversed) THEN
        RAISE EXCEPTION 'LOT-E030 only reversal marking is allowed on lot_genealogy' USING ERRCODE = 'P0001';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_gen_guard
    BEFORE UPDATE OR DELETE ON lot_genealogy
    FOR EACH ROW EXECUTE FUNCTION lot_genealogy_guard();

-- 추적 함수 (LOT-F07). SECURITY INVOKER 이므로 RLS가 그대로 적용된다.
-- p_direction: 'BACKWARD' (자식 → 부모, 원인) / 'FORWARD' (부모 → 자식, 영향)
CREATE OR REPLACE FUNCTION lot_trace(p_lot_id uuid, p_direction varchar, p_max_depth integer DEFAULT 30)
RETURNS TABLE (
    depth          integer,
    lot_id         uuid,
    from_lot_id    uuid,
    rel_type       varchar,
    qty            numeric,
    genealogy_id   uuid,
    path           uuid[],
    is_leaf_cut    boolean
)
LANGUAGE plpgsql STABLE AS $$
BEGIN
    IF p_direction NOT IN ('BACKWARD','FORWARD') THEN
        RAISE EXCEPTION 'PLT-E010 invalid trace direction %', p_direction USING ERRCODE = 'P0001';
    END IF;
    IF p_max_depth IS NULL OR p_max_depth < 1 THEN
        p_max_depth := 1;
    END IF;

    IF p_direction = 'BACKWARD' THEN
        RETURN QUERY
        WITH RECURSIVE t AS (
            SELECT 1 AS d, g.parent_lot_id AS l, g.child_lot_id AS f, g.rel_type::varchar AS r,
                   g.qty::numeric AS q, g.id AS gid, ARRAY[g.child_lot_id, g.parent_lot_id] AS p
            FROM lot_genealogy g
            WHERE g.child_lot_id = p_lot_id AND NOT g.reversed
          UNION ALL
            SELECT t.d + 1, g.parent_lot_id, g.child_lot_id, g.rel_type::varchar,
                   g.qty::numeric, g.id, t.p || g.parent_lot_id
            FROM t
            JOIN lot_genealogy g ON g.child_lot_id = t.l AND NOT g.reversed
            WHERE t.d < p_max_depth
              AND NOT (g.parent_lot_id = ANY (t.p))          -- 순환 방지
        )
        SELECT t.d, t.l, t.f, t.r, t.q, t.gid, t.p,
               (t.d = p_max_depth AND EXISTS (SELECT 1 FROM lot_genealogy g2
                                              WHERE g2.child_lot_id = t.l AND NOT g2.reversed))
        FROM t
        ORDER BY t.d, t.l;
    ELSE
        RETURN QUERY
        WITH RECURSIVE t AS (
            SELECT 1 AS d, g.child_lot_id AS l, g.parent_lot_id AS f, g.rel_type::varchar AS r,
                   g.qty::numeric AS q, g.id AS gid, ARRAY[g.parent_lot_id, g.child_lot_id] AS p
            FROM lot_genealogy g
            WHERE g.parent_lot_id = p_lot_id AND NOT g.reversed
          UNION ALL
            SELECT t.d + 1, g.child_lot_id, g.parent_lot_id, g.rel_type::varchar,
                   g.qty::numeric, g.id, t.p || g.child_lot_id
            FROM t
            JOIN lot_genealogy g ON g.parent_lot_id = t.l AND NOT g.reversed
            JOIN lot fl ON fl.id = t.l AND NOT fl.is_default   -- 기본 LOT은 정방향 확장 안 함
            WHERE t.d < p_max_depth
              AND NOT (g.child_lot_id = ANY (t.p))
        )
        SELECT t.d, t.l, t.f, t.r, t.q, t.gid, t.p,
               (t.d = p_max_depth AND EXISTS (SELECT 1 FROM lot_genealogy g2
                                              WHERE g2.parent_lot_id = t.l AND NOT g2.reversed))
        FROM t
        ORDER BY t.d, t.l;
    END IF;
END;
$$;

-- ======================================================================
-- INV  (SPEC-INV_재고출하.md)
-- ======================================================================
-- =====================================================================
-- INV 재고·출하 (실행 순서: PLT → MD → UOM → LOT → INV → WO → ...)
-- 사용: PLT 도메인 qty_t, code_t / 함수 enable_tenant_rls
-- 참조(FK): MD item, location, warehouse, partner / UOM uom / LOT lot
-- 참조(FK 없음): WO material_request(_line), PRD wip_op_record, QC qc_disposition
-- =====================================================================

-- ===== 재고 트랜잭션 (불변) =====
CREATE TABLE inventory_txn (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL,
    txn_type            varchar(20) NOT NULL,     -- RCV/ISS/CON/PRD/MOV/SHP/ADJ/SCR/RTN/STS
    txn_group_id        uuid        NOT NULL,     -- 한 업무 처리의 트랜잭션 묶음
    txn_at              timestamptz NOT NULL DEFAULT now(),
    biz_date            date        NOT NULL,     -- 사이트 현지 업무 일자
    item_id             uuid        NOT NULL REFERENCES item(id),
    lot_id              uuid        NOT NULL REFERENCES lot(id),
    warehouse_id        uuid        NOT NULL REFERENCES warehouse(id),
    location_id         uuid        NOT NULL REFERENCES location(id),
    stock_status        varchar(20) NOT NULL,
    qty_delta           qty_t       NOT NULL,     -- 기준 단위, 부호 있음
    qty2_delta          qty_t,                    -- 보조 단위 (이중 단위 품목)
    input_uom_id        uuid        REFERENCES uom(id),
    input_qty           qty_t,
    ref_doc_type        varchar(20),              -- RECEIPT / MOVE / MAT_REQUEST / PROD_REPORT / SHIPMENT / ADJUSTMENT / LOT_STATUS / LOT_SPLIT / LOT_MERGE / MISC_ISSUE
    ref_doc_id          uuid,                     -- ref: 문서 id (material_request, wip_op_record 등 뒤 순서 파트는 FK 없음)
    ref_line_id         uuid,
    reason_code         varchar(30),
    memo                text,
    reversal_of_txn_id  uuid        REFERENCES inventory_txn(id),
    client_request_id   varchar(64),
    created_at          timestamptz NOT NULL DEFAULT now(),
    created_by          uuid        NOT NULL,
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
    CONSTRAINT ck_inventory_txn_input CHECK ((input_uom_id IS NULL) = (input_qty IS NULL)),
    CONSTRAINT ck_inventory_txn_reversal_self CHECK (reversal_of_txn_id IS NULL OR reversal_of_txn_id <> id)
);
CREATE UNIQUE INDEX uq_inventory_txn_reversal ON inventory_txn (reversal_of_txn_id)
    WHERE reversal_of_txn_id IS NOT NULL;                                  -- 역분개는 한 번만
CREATE INDEX ix_inventory_txn_lot      ON inventory_txn (lot_id, txn_at);
CREATE INDEX ix_inventory_txn_group    ON inventory_txn (txn_group_id);
CREATE INDEX ix_inventory_txn_ref      ON inventory_txn (tenant_id, ref_doc_type, ref_doc_id, ref_line_id);
CREATE INDEX ix_inventory_txn_item_at  ON inventory_txn (tenant_id, site_id, item_id, txn_at);
CREATE INDEX ix_inventory_txn_key      ON inventory_txn (lot_id, location_id, stock_status);

-- 불변 보장: UPDATE·DELETE 금지 (BR-INV-02)
CREATE FUNCTION inventory_txn_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'INV-E016 inventory_txn is immutable (use reversal)' USING ERRCODE = '55000';
END;
$$;
CREATE TRIGGER trg_inventory_txn_immutable
    BEFORE UPDATE OR DELETE ON inventory_txn
    FOR EACH ROW EXECUTE FUNCTION inventory_txn_immutable();
SELECT enable_tenant_rls('inventory_txn');

-- ===== 재고 잔량 (조회용 집계, post 만 갱신) =====
CREATE TABLE inventory_balance (
    id            uuid        PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    site_id       uuid        NOT NULL,
    warehouse_id  uuid        NOT NULL REFERENCES warehouse(id),
    location_id   uuid        NOT NULL REFERENCES location(id),
    item_id       uuid        NOT NULL REFERENCES item(id),
    lot_id        uuid        NOT NULL REFERENCES lot(id),
    stock_status  varchar(20) NOT NULL,
    qty           qty_t       NOT NULL DEFAULT 0,
    qty2          qty_t,
    last_txn_at   timestamptz,
    created_at    timestamptz NOT NULL DEFAULT now(),
    created_by    uuid        NOT NULL,
    updated_at    timestamptz NOT NULL DEFAULT now(),
    updated_by    uuid        NOT NULL,
    version       integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_inventory_balance UNIQUE (tenant_id, site_id, location_id, lot_id, stock_status),
    CONSTRAINT ck_inventory_balance_status CHECK (stock_status IN ('PENDING_QC','AVAILABLE','ON_HOLD')),
    CONSTRAINT ck_inventory_balance_qty  CHECK (qty >= 0),                  -- 음수 재고 금지 (BR-INV-04)
    CONSTRAINT ck_inventory_balance_qty2 CHECK (qty2 IS NULL OR qty2 >= 0)
);
CREATE INDEX ix_inventory_balance_item     ON inventory_balance (tenant_id, site_id, item_id, stock_status) WHERE qty > 0;
CREATE INDEX ix_inventory_balance_lot      ON inventory_balance (lot_id);
CREATE INDEX ix_inventory_balance_location ON inventory_balance (tenant_id, location_id) WHERE qty > 0;
SELECT enable_tenant_rls('inventory_balance');

-- ===== 입고 =====
CREATE TABLE receipt (
    id             uuid        PRIMARY KEY,
    tenant_id      uuid        NOT NULL,
    site_id        uuid        NOT NULL,
    receipt_no     varchar(50) NOT NULL,
    status         varchar(20) NOT NULL DEFAULT 'DRAFT',
    receipt_date   date        NOT NULL,
    supplier_id    uuid        NOT NULL REFERENCES partner(id),
    warehouse_id   uuid        REFERENCES warehouse(id),       -- 기본 입고 창고
    expected_ref   varchar(50),                                -- 입고 예정 번호 (선택)
    erp_ref        varchar(50),                                -- ERP 발주·입고 번호 (선택)
    remark         text,
    confirmed_at   timestamptz,
    confirmed_by   uuid,
    cancelled_at   timestamptz,
    cancelled_by   uuid,
    cancel_reason  text,
    txn_group_id   uuid,
    ext            jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at     timestamptz NOT NULL DEFAULT now(),
    created_by     uuid        NOT NULL,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    updated_by     uuid        NOT NULL,
    version        integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_receipt_no UNIQUE (tenant_id, receipt_no),
    CONSTRAINT ck_receipt_status CHECK (status IN ('DRAFT','CONFIRMED','CANCELLED')),
    CONSTRAINT ck_receipt_confirmed CHECK (status <> 'CONFIRMED' OR (confirmed_at IS NOT NULL AND txn_group_id IS NOT NULL))
);
CREATE INDEX ix_receipt_site_status ON receipt (tenant_id, site_id, status, receipt_date);
CREATE INDEX ix_receipt_supplier    ON receipt (tenant_id, supplier_id, receipt_date);
SELECT enable_tenant_rls('receipt');

CREATE TABLE receipt_line (
    id                uuid        PRIMARY KEY,
    tenant_id         uuid        NOT NULL,
    site_id           uuid        NOT NULL,
    receipt_id        uuid        NOT NULL REFERENCES receipt(id),
    line_no           integer     NOT NULL,
    item_id           uuid        NOT NULL REFERENCES item(id),
    location_id       uuid        NOT NULL REFERENCES location(id),
    input_uom_id      uuid        NOT NULL REFERENCES uom(id),
    input_qty         qty_t       NOT NULL,
    qty               qty_t       NOT NULL,                     -- 기준 단위
    qty2              qty_t,                                    -- 보조 단위 실측
    supplier_lot_no   varchar(80),
    mfg_date          date,
    expiry_date       date,
    package_count     integer,
    package_measures  jsonb       NOT NULL DEFAULT '[]'::jsonb, -- 가변 포장 실측 [{"qty":"98.5","qty2":"30.1"}]
    expected_line_ref varchar(50),
    erp_line_ref      varchar(50),
    created_lot_ids   uuid[]      NOT NULL DEFAULT '{}',        -- 확정 시 생성(또는 기본) LOT
    remark            text,
    ext               jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at        timestamptz NOT NULL DEFAULT now(),
    created_by        uuid        NOT NULL,
    updated_at        timestamptz NOT NULL DEFAULT now(),
    updated_by        uuid        NOT NULL,
    version           integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_receipt_line UNIQUE (receipt_id, line_no),
    CONSTRAINT ck_receipt_line_qty CHECK (input_qty > 0 AND qty > 0 AND (qty2 IS NULL OR qty2 >= 0)),
    CONSTRAINT ck_receipt_line_pkg CHECK (package_count IS NULL OR package_count > 0),
    CONSTRAINT ck_receipt_line_dates CHECK (expiry_date IS NULL OR mfg_date IS NULL OR expiry_date >= mfg_date)
);
CREATE INDEX ix_receipt_line_item ON receipt_line (tenant_id, item_id);
CREATE INDEX ix_receipt_line_lots ON receipt_line USING gin (created_lot_ids);
SELECT enable_tenant_rls('receipt_line');

-- ===== 조정·폐기·반품 =====
CREATE TABLE inventory_adjustment (
    id               uuid        PRIMARY KEY,
    tenant_id        uuid        NOT NULL,
    site_id          uuid        NOT NULL,
    adj_no           varchar(50) NOT NULL,
    adj_type         varchar(20) NOT NULL,                     -- ADJUST / SCRAP / RETURN
    status           varchar(20) NOT NULL DEFAULT 'REQUESTED', -- REQUESTED / POSTED / REJECTED / CANCELLED
    item_id          uuid        NOT NULL REFERENCES item(id),
    lot_id           uuid        REFERENCES lot(id),           -- 새 LOT 조정은 반영 시 채움
    create_new_lot   boolean     NOT NULL DEFAULT false,
    new_lot_attrs    jsonb       NOT NULL DEFAULT '{}'::jsonb, -- 공급사 LOT, 제조일, 유효기간 등
    warehouse_id     uuid        NOT NULL REFERENCES warehouse(id),
    location_id      uuid        NOT NULL REFERENCES location(id),
    stock_status     varchar(20) NOT NULL,
    book_qty         qty_t,                                    -- 요청 시점 장부 수량
    counted_qty      qty_t,                                    -- 실물 수량 (실물 입력 시)
    qty_delta        qty_t       NOT NULL,                     -- 기준 단위, 부호 있음
    qty2_delta       qty_t,
    input_uom_id     uuid        REFERENCES uom(id),
    input_qty        qty_t,
    reason_code      varchar(30) NOT NULL,                     -- 공통코드 INV_ADJ_REASON
    memo             text,
    partner_id       uuid        REFERENCES partner(id),       -- 반품 공급사
    ref_doc_type     varchar(20),                              -- QC_DISPOSITION 등
    ref_doc_id       uuid,                                     -- ref: qc_disposition(id) (QC 는 INV 뒤 순서, FK 없음)
    requested_at     timestamptz NOT NULL DEFAULT now(),
    requested_by     uuid        NOT NULL,
    approved_at      timestamptz,
    approved_by      uuid,
    rejected_reason  text,
    posted_at        timestamptz,
    txn_group_id     uuid,
    ext              jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid        NOT NULL,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    updated_by       uuid        NOT NULL,
    version          integer     NOT NULL DEFAULT 0,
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
    CONSTRAINT ck_inventory_adjustment_input CHECK ((input_uom_id IS NULL) = (input_qty IS NULL))
);
CREATE INDEX ix_inventory_adjustment_status ON inventory_adjustment (tenant_id, site_id, status, requested_at);
CREATE INDEX ix_inventory_adjustment_lot    ON inventory_adjustment (lot_id);
SELECT enable_tenant_rls('inventory_adjustment');

-- ===== 출하 지시 =====
CREATE TABLE ship_order (
    id               uuid        PRIMARY KEY,
    tenant_id        uuid        NOT NULL,
    site_id          uuid        NOT NULL,
    ship_order_no    varchar(50) NOT NULL,
    status           varchar(20) NOT NULL DEFAULT 'OPEN',
    customer_id      uuid        NOT NULL REFERENCES partner(id),
    order_date       date        NOT NULL,
    due_date         date        NOT NULL,
    customer_po_no   varchar(50),
    erp_ref          varchar(50),
    ship_to_address  text,
    remark           text,
    closed_short     boolean     NOT NULL DEFAULT false,      -- 잔량 마감으로 SHIPPED
    closed_at        timestamptz,
    cancelled_at     timestamptz,
    cancel_reason    text,
    ext              jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid        NOT NULL,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    updated_by       uuid        NOT NULL,
    version          integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_ship_order_no UNIQUE (tenant_id, ship_order_no),
    CONSTRAINT ck_ship_order_status CHECK (status IN ('OPEN','PICKING','SHIPPED','CANCELLED'))
);
CREATE INDEX ix_ship_order_site_status ON ship_order (tenant_id, site_id, status, due_date);
CREATE INDEX ix_ship_order_customer    ON ship_order (tenant_id, customer_id, due_date);
SELECT enable_tenant_rls('ship_order');

CREATE TABLE ship_order_line (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL,
    ship_order_id       uuid        NOT NULL REFERENCES ship_order(id),
    line_no             integer     NOT NULL,
    item_id             uuid        NOT NULL REFERENCES item(id),
    input_uom_id        uuid        NOT NULL REFERENCES uom(id),   -- 판매 단위
    input_qty           qty_t       NOT NULL,
    qty                 qty_t       NOT NULL,                      -- 기준 단위 지시 수량
    shipped_qty         qty_t       NOT NULL DEFAULT 0,            -- 확정 출하 누계 (기준 단위)
    due_date            date,
    erp_line_ref        varchar(50),
    customer_item_code  varchar(50),
    remark              text,
    created_at          timestamptz NOT NULL DEFAULT now(),
    created_by          uuid        NOT NULL,
    updated_at          timestamptz NOT NULL DEFAULT now(),
    updated_by          uuid        NOT NULL,
    version             integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_ship_order_line UNIQUE (ship_order_id, line_no),
    CONSTRAINT ck_ship_order_line_qty CHECK (input_qty > 0 AND qty > 0 AND shipped_qty >= 0)
);
CREATE INDEX ix_ship_order_line_item ON ship_order_line (tenant_id, item_id);
SELECT enable_tenant_rls('ship_order_line');

-- ===== 출하 (피킹 → 확정) =====
CREATE TABLE shipment (
    id             uuid        PRIMARY KEY,
    tenant_id      uuid        NOT NULL,
    site_id        uuid        NOT NULL,
    shipment_no    varchar(50),                                -- 확정 시 채번 (SHIPMENT)
    ship_order_id  uuid        NOT NULL REFERENCES ship_order(id),
    customer_id    uuid        NOT NULL REFERENCES partner(id),
    status         varchar(20) NOT NULL DEFAULT 'PICKING',     -- PICKING / CONFIRMED / CANCELLED
    ship_date      date,
    vehicle_no     varchar(30),
    remark         text,
    confirmed_at   timestamptz,
    confirmed_by   uuid,
    cancelled_at   timestamptz,
    cancel_reason  text,
    txn_group_id   uuid,
    ext            jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at     timestamptz NOT NULL DEFAULT now(),
    created_by     uuid        NOT NULL,
    updated_at     timestamptz NOT NULL DEFAULT now(),
    updated_by     uuid        NOT NULL,
    version        integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_shipment_no UNIQUE (tenant_id, shipment_no),
    CONSTRAINT ck_shipment_status CHECK (status IN ('PICKING','CONFIRMED','CANCELLED')),
    CONSTRAINT ck_shipment_confirmed CHECK (
        status <> 'CONFIRMED' OR (shipment_no IS NOT NULL AND ship_date IS NOT NULL
                                  AND confirmed_at IS NOT NULL AND txn_group_id IS NOT NULL))
);
CREATE UNIQUE INDEX uq_shipment_picking ON shipment (ship_order_id) WHERE status = 'PICKING';  -- 지시당 피킹 중 출하 1건
CREATE INDEX ix_shipment_customer ON shipment (tenant_id, customer_id, ship_date);
SELECT enable_tenant_rls('shipment');

CREATE TABLE shipment_line (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL,
    shipment_id         uuid        NOT NULL REFERENCES shipment(id),
    ship_order_line_id  uuid        NOT NULL REFERENCES ship_order_line(id),
    item_id             uuid        NOT NULL REFERENCES item(id),
    lot_id              uuid        NOT NULL REFERENCES lot(id),
    location_id         uuid        NOT NULL REFERENCES location(id),
    qty                 qty_t       NOT NULL,                      -- 기준 단위
    qty2                qty_t,
    input_uom_id        uuid        REFERENCES uom(id),
    input_qty           qty_t,
    box_no              varchar(50),                               -- 박스·팔레트 번호 (2차, OI-LOT-10)
    picked_at           timestamptz NOT NULL DEFAULT now(),
    picked_by           uuid        NOT NULL,
    inventory_txn_id    uuid        REFERENCES inventory_txn(id),  -- 확정 시 SHP
    created_at          timestamptz NOT NULL DEFAULT now(),
    created_by          uuid        NOT NULL,
    updated_at          timestamptz NOT NULL DEFAULT now(),
    updated_by          uuid        NOT NULL,
    version             integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_shipment_line_pick UNIQUE (shipment_id, ship_order_line_id, lot_id, location_id),
    CONSTRAINT ck_shipment_line_qty CHECK (qty > 0 AND (qty2 IS NULL OR qty2 >= 0)),
    CONSTRAINT ck_shipment_line_input CHECK ((input_uom_id IS NULL) = (input_qty IS NULL))
);
CREATE INDEX ix_shipment_line_lot      ON shipment_line (lot_id);                 -- 정방향 추적 (LOT → 고객)
CREATE INDEX ix_shipment_line_reserve  ON shipment_line (lot_id, location_id);    -- 예약 수량 계산
CREATE INDEX ix_shipment_line_so_line  ON shipment_line (ship_order_line_id);
SELECT enable_tenant_rls('shipment_line');

-- ======================================================================
-- WO  (SPEC-WO_작업지시.md)
-- ======================================================================
-- =====================================================================
-- WO 작업지시 (실행 순서: PLT → MD → UOM → LOT → INV → WO)
-- 참조: item, item_site, bom_header, bom_line, routing, routing_operation,
--       operation, work_center, equipment, location (MD), uom (UOM), lot (LOT)
-- PRD·QC 테이블은 FK 없이 uuid + 주석
-- =====================================================================

-- ===== 작업지시 =====
CREATE TABLE work_order (
    id                     uuid        PRIMARY KEY,
    tenant_id              uuid        NOT NULL,
    site_id                uuid        NOT NULL,
    wo_no                  varchar(50) NOT NULL,
    item_id                uuid        NOT NULL REFERENCES item(id),
    base_uom_id            uuid        NOT NULL REFERENCES uom(id),     -- 생성 시점 품목 기준 단위 스냅샷
    plan_qty               qty_t       NOT NULL,                        -- 기준 단위
    input_uom_id           uuid        REFERENCES uom(id),              -- 입력 원본 단위
    input_qty              qty_t,                                       -- 입력 원본 수량
    plan_start_date        date        NOT NULL,                        -- 사이트 현지 날짜
    plan_end_date          date        NOT NULL,
    due_date               date,
    priority               smallint    NOT NULL DEFAULT 5,
    work_center_id         uuid        NOT NULL REFERENCES work_center(id),  -- 라인
    equipment_id           uuid        REFERENCES equipment(id),
    source                 varchar(20) NOT NULL DEFAULT 'MANUAL',
    erp_order_no           varchar(50),
    parent_wo_id           uuid        REFERENCES work_order(id),       -- 재작업 원지시
    rework_lot_id          uuid        REFERENCES lot(id),              -- 재작업 대상 LOT
    rework_disposition_id  uuid,                                        -- ref: qc_disposition(id)
    bom_header_id          uuid        REFERENCES bom_header(id),       -- 사용 BOM 버전
    routing_id             uuid        REFERENCES routing(id),          -- 사용 라우팅 버전
    status                 varchar(20) NOT NULL DEFAULT 'PLANNED',
    hold_from_status       varchar(20),                                 -- 보류 전 상태
    over_production_rate   rate_t      NOT NULL DEFAULT 0,              -- 확정 시 고정 (0.0500 = 5%)
    good_qty               qty_t       NOT NULL DEFAULT 0,              -- 입고점 양품 누적
    defect_qty             qty_t       NOT NULL DEFAULT 0,              -- 전 공정 불량 누적
    released_at            timestamptz,
    released_by            uuid,
    completed_at           timestamptz,
    completed_by           uuid,
    closed_at              timestamptz,
    closed_by              uuid,
    cancelled_at           timestamptz,
    cancelled_by           uuid,
    memo                   text,
    ext                    jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at             timestamptz NOT NULL DEFAULT now(),
    created_by             uuid        NOT NULL,
    updated_at             timestamptz NOT NULL DEFAULT now(),
    updated_by             uuid        NOT NULL,
    version                integer     NOT NULL DEFAULT 0,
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
        status IN ('PLANNED','CANCELLED') OR released_at IS NOT NULL)
);
CREATE UNIQUE INDEX uq_work_order_erp ON work_order (tenant_id, site_id, erp_order_no)
    WHERE erp_order_no IS NOT NULL AND status <> 'CANCELLED';
CREATE INDEX ix_wo_status_date ON work_order (tenant_id, site_id, status, plan_start_date);
CREATE INDEX ix_wo_field       ON work_order (tenant_id, site_id, work_center_id, priority, plan_start_date)
    WHERE status IN ('RELEASED','IN_PROGRESS','ON_HOLD');
CREATE INDEX ix_wo_item        ON work_order (tenant_id, item_id, plan_start_date);
CREATE INDEX ix_wo_parent      ON work_order (parent_wo_id) WHERE parent_wo_id IS NOT NULL;
SELECT enable_tenant_rls('work_order');

-- ===== 작업지시 공정 (라우팅 스냅샷) =====
CREATE TABLE wo_operation (
    id                    uuid        PRIMARY KEY,
    tenant_id             uuid        NOT NULL,
    site_id               uuid        NOT NULL,
    wo_id                 uuid        NOT NULL REFERENCES work_order(id),
    routing_operation_id  uuid        REFERENCES routing_operation(id),  -- 복사 원본
    op_seq                integer     NOT NULL,
    operation_id          uuid        NOT NULL REFERENCES operation(id),
    work_center_id        uuid        NOT NULL REFERENCES work_center(id),
    equipment_id          uuid        REFERENCES equipment(id),          -- 배정 설비 (계획)
    assigned_worker_ids   uuid[]      NOT NULL DEFAULT '{}',             -- 배정 작업자 (계획, worker.id)
    lot_policy            varchar(10) NOT NULL DEFAULT 'KEEP',
    allow_split           boolean     NOT NULL DEFAULT true,
    allow_merge           boolean     NOT NULL DEFAULT false,
    is_receipt_point      boolean     NOT NULL DEFAULT false,
    qc_required           boolean     NOT NULL DEFAULT false,
    op_uom_id             uuid        REFERENCES uom(id),                -- NULL = 품목 기준 단위
    receipt_location_id   uuid        REFERENCES location(id),           -- 입고점 공정의 생산입고 위치
    status                varchar(20) NOT NULL DEFAULT 'WAITING',
    in_qty                qty_t       NOT NULL DEFAULT 0,
    good_qty              qty_t       NOT NULL DEFAULT 0,
    defect_qty            qty_t       NOT NULL DEFAULT 0,
    started_at            timestamptz,
    completed_at          timestamptz,
    ext                   jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at            timestamptz NOT NULL DEFAULT now(),
    created_by            uuid        NOT NULL,
    updated_at            timestamptz NOT NULL DEFAULT now(),
    updated_by            uuid        NOT NULL,
    version               integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_operation_seq UNIQUE (wo_id, op_seq),
    CONSTRAINT ck_wo_operation_status CHECK (status IN ('WAITING','IN_PROGRESS','COMPLETED')),
    CONSTRAINT ck_wo_operation_policy CHECK (lot_policy IN ('KEEP','NEW_LOT')),
    CONSTRAINT ck_wo_operation_qty CHECK (in_qty >= 0 AND good_qty >= 0 AND defect_qty >= 0)
);
CREATE INDEX ix_wo_operation_wc ON wo_operation (tenant_id, site_id, work_center_id, status);
SELECT enable_tenant_rls('wo_operation');

-- ===== 작업지시 자재 (BOM 스냅샷 + 소요량) =====
CREATE TABLE wo_material (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL,
    wo_id               uuid        NOT NULL REFERENCES work_order(id),
    line_no             integer     NOT NULL,
    bom_line_id         uuid        REFERENCES bom_line(id),            -- 복사 원본 (재작업 줄은 NULL)
    item_id             uuid        NOT NULL REFERENCES item(id),
    bom_base_qty        qty_t       NOT NULL DEFAULT 1,                 -- BOM 헤더 기준 수량
    qty_per             qty_t       NOT NULL,                           -- 기준 수량당 소요량 (uom_id 단위)
    uom_id              uuid        NOT NULL REFERENCES uom(id),        -- BOM 라인 단위
    loss_rate           rate_t      NOT NULL DEFAULT 0,
    op_seq              integer     NOT NULL,                           -- 투입 공정 (BOM 지정 없으면 첫 공정)
    consumption_method  varchar(10) NOT NULL DEFAULT 'SCAN',
    base_uom_id         uuid        NOT NULL REFERENCES uom(id),        -- 자재 기준 단위 스냅샷
    required_qty        qty_t       NOT NULL,                           -- 소요량 (자재 기준 단위)
    requested_qty       qty_t       NOT NULL DEFAULT 0,
    issued_qty          qty_t       NOT NULL DEFAULT 0,
    consumed_qty        qty_t       NOT NULL DEFAULT 0,
    ext                 jsonb       NOT NULL DEFAULT '{}'::jsonb,       -- 2차 대체 자재 등
    created_at          timestamptz NOT NULL DEFAULT now(),
    created_by          uuid        NOT NULL,
    updated_at          timestamptz NOT NULL DEFAULT now(),
    updated_by          uuid        NOT NULL,
    version             integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_wo_material_line UNIQUE (wo_id, line_no),
    CONSTRAINT ck_wo_material_method CHECK (consumption_method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_wo_material_qty CHECK (qty_per > 0 AND bom_base_qty > 0 AND required_qty >= 0
        AND requested_qty >= 0 AND loss_rate >= 0)
);
CREATE INDEX ix_wo_material_item ON wo_material (tenant_id, site_id, item_id);
CREATE INDEX ix_wo_material_wo_op ON wo_material (wo_id, op_seq);
SELECT enable_tenant_rls('wo_material');

-- ===== 작업지시 상태 이력 (불변) =====
CREATE TABLE wo_status_history (
    id            uuid        PRIMARY KEY,
    tenant_id     uuid        NOT NULL,
    site_id       uuid        NOT NULL,
    wo_id         uuid        NOT NULL REFERENCES work_order(id),
    from_status   varchar(20),
    to_status     varchar(20) NOT NULL,
    reason_code   varchar(30),
    memo          text,
    ref_doc_type  varchar(30),            -- WIP_OP_RECORD / QC_DISPOSITION / ERP_JOB ...
    ref_doc_id    uuid,
    changed_at    timestamptz NOT NULL DEFAULT now(),
    changed_by    uuid        NOT NULL,
    CONSTRAINT ck_wo_status_history_to CHECK (to_status IN
        ('PLANNED','RELEASED','IN_PROGRESS','COMPLETED','CLOSED','ON_HOLD','CANCELLED'))
);
CREATE INDEX ix_wo_status_history_wo ON wo_status_history (wo_id, changed_at);
SELECT enable_tenant_rls('wo_status_history');

-- ===== 자재 요청 =====
CREATE TABLE material_request (
    id              uuid        PRIMARY KEY,
    tenant_id       uuid        NOT NULL,
    site_id         uuid        NOT NULL,
    mr_no           varchar(50) NOT NULL,
    wo_id           uuid        NOT NULL REFERENCES work_order(id),
    to_location_id  uuid        NOT NULL REFERENCES location(id),
    need_by_at      timestamptz,
    status          varchar(20) NOT NULL DEFAULT 'REQUESTED',
    requested_at    timestamptz NOT NULL DEFAULT now(),
    requested_by    uuid        NOT NULL,
    cancelled_at    timestamptz,
    cancelled_by    uuid,
    cancel_reason   varchar(30),
    memo            text,
    ext             jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at      timestamptz NOT NULL DEFAULT now(),
    created_by      uuid        NOT NULL,
    updated_at      timestamptz NOT NULL DEFAULT now(),
    updated_by      uuid        NOT NULL,
    version         integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_material_request_no UNIQUE (tenant_id, site_id, mr_no),
    CONSTRAINT ck_material_request_status CHECK (status IN ('REQUESTED','PARTIAL','FULFILLED','CANCELLED'))
);
CREATE INDEX ix_material_request_wo   ON material_request (wo_id);
CREATE INDEX ix_material_request_open ON material_request (tenant_id, site_id, to_location_id, need_by_at)
    WHERE status IN ('REQUESTED','PARTIAL');
SELECT enable_tenant_rls('material_request');

-- ===== 자재 요청 행 =====
CREATE TABLE material_request_line (
    id               uuid        PRIMARY KEY,
    tenant_id        uuid        NOT NULL,
    site_id          uuid        NOT NULL,
    mr_id            uuid        NOT NULL REFERENCES material_request(id),
    line_no          integer     NOT NULL,
    wo_material_id   uuid        NOT NULL REFERENCES wo_material(id),
    item_id          uuid        NOT NULL REFERENCES item(id),
    base_uom_id      uuid        NOT NULL REFERENCES uom(id),
    requested_qty    qty_t       NOT NULL,          -- 자재 기준 단위
    fulfilled_qty    qty_t       NOT NULL DEFAULT 0, -- StockMoved 누적 (초과 불출 허용)
    cancelled_qty    qty_t       NOT NULL DEFAULT 0,
    input_uom_id     uuid        REFERENCES uom(id),
    input_qty        qty_t,
    created_at       timestamptz NOT NULL DEFAULT now(),
    created_by       uuid        NOT NULL,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    updated_by       uuid        NOT NULL,
    version          integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_material_request_line UNIQUE (mr_id, line_no),
    CONSTRAINT ck_material_request_line_qty CHECK (requested_qty > 0 AND fulfilled_qty >= 0
        AND cancelled_qty >= 0 AND cancelled_qty <= requested_qty)
);
CREATE INDEX ix_material_request_line_wm ON material_request_line (wo_material_id);
SELECT enable_tenant_rls('material_request_line');

-- ======================================================================
-- PRD  (SPEC-PRD_생산실적.md)
-- ======================================================================
-- =====================================================================
-- PRD 생산실적 (실행 순서: PLT → MD → UOM → LOT → INV → WO → PRD)
-- 앞 파트 테이블 FK 허용: lot, lot_genealogy, inventory_txn, work_order, wo_operation,
--   wo_material, equipment, location, uom, item, defect_code, shift
-- =====================================================================

-- ===== 공정 실적 (공정 LOT의 공정별 작업 기록) =====
CREATE TABLE wip_op_record (
    id                   uuid        PRIMARY KEY,
    tenant_id            uuid        NOT NULL,
    site_id              uuid        NOT NULL,
    lot_id               uuid        NOT NULL REFERENCES lot(id),
    wo_id                uuid        NOT NULL REFERENCES work_order(id),
    wo_op_id             uuid        NOT NULL REFERENCES wo_operation(id),
    op_seq               integer     NOT NULL,
    equipment_id         uuid        REFERENCES equipment(id),
    worker_ids           uuid[]      NOT NULL DEFAULT '{}',          -- worker.id (사원증), §4.3 결정
    shift_id             uuid        REFERENCES shift(id),
    work_date            date        NOT NULL,                       -- 업무 일자 (근무조 시작일)
    status               varchar(20) NOT NULL DEFAULT 'RUNNING',
    started_at           timestamptz NOT NULL,
    ended_at             timestamptz,
    in_qty               qty_t       NOT NULL,                       -- 시작 시 투입 가능 수량 (기준 단위)
    good_qty             qty_t       NOT NULL DEFAULT 0,
    defect_qty           qty_t       NOT NULL DEFAULT 0,
    op_uom_id            uuid        REFERENCES uom(id),             -- 공정 입력 단위
    op_good_qty          qty_t,                                      -- 공정 단위 양품 입력 원본 누적
    good_qty2            qty_t,                                      -- 이중 단위 실측 (입고점)
    report_count         integer     NOT NULL DEFAULT 0,             -- 보고 회차 (부분 실적)
    output_lot_id        uuid        REFERENCES lot(id),             -- NEW_LOT 정책으로 생성된 LOT
    receipt_txn_id       uuid        REFERENCES inventory_txn(id),   -- 생산입고 PRD 트랜잭션
    receipt_location_id  uuid        REFERENCES location(id),
    paused_at            timestamptz,                                -- 현재 일시정지 시작 (정지 중일 때만)
    pause_minutes        numeric(10,2) NOT NULL DEFAULT 0,
    pause_log            jsonb       NOT NULL DEFAULT '[]'::jsonb,   -- [{from, to, reasonCode, by}]
    cancelled_at         timestamptz,
    cancelled_by         uuid,
    cancel_reason_code   varchar(30),
    cancel_memo          text,
    client_request_id    varchar(64),
    ext                  jsonb       NOT NULL DEFAULT '{}'::jsonb,
    created_at           timestamptz NOT NULL DEFAULT now(),
    created_by           uuid        NOT NULL,
    updated_at           timestamptz NOT NULL DEFAULT now(),
    updated_by           uuid        NOT NULL,
    version              integer     NOT NULL DEFAULT 0,
    CONSTRAINT ck_wip_op_record_status CHECK (status IN ('RUNNING','DONE','CANCELLED')),
    CONSTRAINT ck_wip_op_record_qty CHECK (in_qty >= 0 AND good_qty >= 0 AND defect_qty >= 0),
    CONSTRAINT ck_wip_op_record_done CHECK (status <> 'DONE' OR ended_at IS NOT NULL),
    CONSTRAINT ck_wip_op_record_cancel CHECK (status <> 'CANCELLED' OR cancelled_at IS NOT NULL),
    CONSTRAINT ck_wip_op_record_time CHECK (ended_at IS NULL OR ended_at >= started_at),
    CONSTRAINT ck_wip_op_record_pause CHECK (paused_at IS NULL OR status = 'RUNNING')
);
CREATE UNIQUE INDEX uq_wip_op_running ON wip_op_record (lot_id) WHERE status = 'RUNNING';   -- BR-PRD-02
CREATE INDEX ix_wip_op_record_lot     ON wip_op_record (lot_id, op_seq);
CREATE INDEX ix_wip_op_record_wo      ON wip_op_record (tenant_id, wo_id, wo_op_id);
CREATE INDEX ix_wip_op_record_date    ON wip_op_record (tenant_id, site_id, work_date, equipment_id);
CREATE INDEX ix_wip_op_record_output  ON wip_op_record (output_lot_id) WHERE output_lot_id IS NOT NULL;
CREATE INDEX ix_wip_op_record_workers ON wip_op_record USING gin (worker_ids);
SELECT enable_tenant_rls('wip_op_record');

-- ===== 자재 투입 (스캔·백플러시) =====
CREATE TABLE material_consumption (
    id                  uuid        PRIMARY KEY,
    tenant_id           uuid        NOT NULL,
    site_id             uuid        NOT NULL,
    op_record_id        uuid        NOT NULL REFERENCES wip_op_record(id),
    wo_id               uuid        NOT NULL REFERENCES work_order(id),
    wo_material_id      uuid        NOT NULL REFERENCES wo_material(id),
    target_lot_id       uuid        NOT NULL REFERENCES lot(id),        -- 생산 중인 공정 LOT
    material_lot_id     uuid        NOT NULL REFERENCES lot(id),        -- 투입된 자재 LOT
    item_id             uuid        NOT NULL REFERENCES item(id),
    qty                 qty_t       NOT NULL,                           -- 자재 기준 단위
    base_uom_id         uuid        NOT NULL REFERENCES uom(id),
    input_uom_id        uuid        REFERENCES uom(id),
    input_qty           qty_t,
    from_location_id    uuid        REFERENCES location(id),
    method              varchar(10) NOT NULL,
    report_seq          integer,                                        -- 백플러시: 실적 보고 회차
    inventory_txn_id    uuid        NOT NULL REFERENCES inventory_txn(id),
    genealogy_id        uuid        REFERENCES lot_genealogy(id),
    confirmed_warnings  jsonb       NOT NULL DEFAULT '[]'::jsonb,       -- 확인한 경고 코드 목록
    reversed            boolean     NOT NULL DEFAULT false,
    reversal_txn_id     uuid        REFERENCES inventory_txn(id),
    reversed_at         timestamptz,
    reversed_by         uuid,
    client_request_id   varchar(64),
    created_at          timestamptz NOT NULL DEFAULT now(),
    created_by          uuid        NOT NULL,
    CONSTRAINT ck_material_consumption_method CHECK (method IN ('SCAN','BACKFLUSH')),
    CONSTRAINT ck_material_consumption_qty CHECK (qty > 0),
    CONSTRAINT ck_material_consumption_self CHECK (target_lot_id <> material_lot_id),
    CONSTRAINT ck_material_consumption_rev CHECK (
        (reversed AND reversal_txn_id IS NOT NULL AND reversed_at IS NOT NULL) OR
        (NOT reversed AND reversal_txn_id IS NULL))
);
CREATE INDEX ix_material_consumption_op  ON material_consumption (op_record_id);
CREATE INDEX ix_material_consumption_mat ON material_consumption (material_lot_id);
CREATE INDEX ix_material_consumption_wm  ON material_consumption (wo_material_id) WHERE NOT reversed;
CREATE INDEX ix_material_consumption_wo  ON material_consumption (tenant_id, wo_id, created_at);
SELECT enable_tenant_rls('material_consumption');

-- ===== 불량 기록 =====
CREATE TABLE defect_record (
    id                uuid        PRIMARY KEY,
    tenant_id         uuid        NOT NULL,
    site_id           uuid        NOT NULL,
    op_record_id      uuid        NOT NULL REFERENCES wip_op_record(id),
    wo_id             uuid        NOT NULL REFERENCES work_order(id),
    wo_op_id          uuid        NOT NULL REFERENCES wo_operation(id),
    lot_id            uuid        NOT NULL REFERENCES lot(id),        -- 불량이 난 공정 LOT
    defect_code_id    uuid        NOT NULL REFERENCES defect_code(id),
    qty               qty_t       NOT NULL,                           -- 기준 단위
    input_uom_id      uuid        REFERENCES uom(id),
    input_qty         qty_t,
    handling          varchar(20) NOT NULL,
    child_lot_id      uuid        REFERENCES lot(id),                 -- SPLIT_HOLD 시 분할된 불량 LOT
    report_seq        integer     NOT NULL,
    reversed          boolean     NOT NULL DEFAULT false,
    reversed_at       timestamptz,
    reversed_by       uuid,
    created_at        timestamptz NOT NULL DEFAULT now(),
    created_by        uuid        NOT NULL,
    CONSTRAINT ck_defect_record_handling CHECK (handling IN ('SPLIT_HOLD','RECORD_ONLY')),
    CONSTRAINT ck_defect_record_child CHECK (
        (handling = 'SPLIT_HOLD' AND child_lot_id IS NOT NULL) OR
        (handling = 'RECORD_ONLY' AND child_lot_id IS NULL)),
    CONSTRAINT ck_defect_record_qty CHECK (qty > 0)
);
CREATE INDEX ix_defect_record_op   ON defect_record (op_record_id);
CREATE INDEX ix_defect_record_code ON defect_record (tenant_id, site_id, defect_code_id, created_at);
CREATE INDEX ix_defect_record_wo   ON defect_record (tenant_id, wo_id);
CREATE INDEX ix_defect_record_child ON defect_record (child_lot_id) WHERE child_lot_id IS NOT NULL;
SELECT enable_tenant_rls('defect_record');

-- ======================================================================
-- QC  (SPEC-QC_품질검사.md)
-- ======================================================================
-- =====================================================================
-- QC 파트 DDL (PostgreSQL 16)
-- 선행: PLT(qty_t, enable_tenant_rls, site), MD(item, partner, location, defect_code,
--       inspection_spec, inspection_spec_item), UOM(uom), LOT(lot),
--       INV(receipt_line, ship_order, inventory_adjustment), WO(work_order, wo_operation), PRD(wip_op_record)
-- =====================================================================

CREATE TABLE inspection_request (
    id                     uuid         PRIMARY KEY,
    tenant_id              uuid         NOT NULL,
    site_id                uuid         NOT NULL REFERENCES site(id),
    insp_no                varchar(50)  NOT NULL,
    insp_type              varchar(20)  NOT NULL,
    lot_id                 uuid         NOT NULL REFERENCES lot(id),
    item_id                uuid         NOT NULL REFERENCES item(id),
    lot_qty                qty_t        NOT NULL,
    source_type            varchar(20)  NOT NULL,
    source_event_id        uuid,
    receipt_line_id        uuid         REFERENCES receipt_line(id),
    wo_id                  uuid         REFERENCES work_order(id),
    wo_op_id               uuid         REFERENCES wo_operation(id),
    wip_op_record_id       uuid         REFERENCES wip_op_record(id),
    ship_order_id          uuid         REFERENCES ship_order(id),
    supplier_id            uuid         REFERENCES partner(id),
    prev_request_id        uuid         REFERENCES inspection_request(id),
    spec_id                uuid         REFERENCES inspection_spec(id),
    spec_version           varchar(20),
    spec_snapshot          jsonb        NOT NULL DEFAULT '[]'::jsonb,
    sample_size            integer      NOT NULL DEFAULT 1,
    accept_count           integer      NOT NULL DEFAULT 0,
    status                 varchar(20)  NOT NULL DEFAULT 'REQUESTED',
    proposed_judgement     varchar(20),
    judgement              varchar(20),
    judgement_reason_code  varchar(30),
    judgement_memo         text,
    disposition_state      varchar(20)  NOT NULL DEFAULT 'NOT_REQUIRED',
    inspector_id           uuid,
    requested_at           timestamptz  NOT NULL DEFAULT now(),
    due_at                 timestamptz,
    started_at             timestamptz,
    judged_at              timestamptz,
    judged_by              uuid,
    cancelled_at           timestamptz,
    cancelled_by           uuid,
    cancel_reason          varchar(200),
    ext                    jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at             timestamptz  NOT NULL DEFAULT now(),
    created_by             uuid         NOT NULL,
    updated_at             timestamptz  NOT NULL DEFAULT now(),
    updated_by             uuid         NOT NULL,
    version                integer      NOT NULL DEFAULT 0,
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
    CONSTRAINT ck_insp_reinspect CHECK (source_type <> 'REINSPECT' OR prev_request_id IS NOT NULL)
);
CREATE UNIQUE INDEX uq_insp_open ON inspection_request
    (tenant_id, lot_id, insp_type, COALESCE(wo_op_id, '00000000-0000-0000-0000-000000000000'::uuid))
    WHERE status IN ('REQUESTED','IN_PROGRESS');
CREATE UNIQUE INDEX uq_insp_source_event ON inspection_request (tenant_id, source_event_id, lot_id)
    WHERE source_event_id IS NOT NULL;
CREATE INDEX ix_insp_status   ON inspection_request (tenant_id, site_id, status, insp_type, requested_at);
CREATE INDEX ix_insp_lot      ON inspection_request (lot_id, requested_at);
CREATE INDEX ix_insp_item     ON inspection_request (tenant_id, item_id, judged_at);
CREATE INDEX ix_insp_supplier ON inspection_request (tenant_id, supplier_id, judged_at) WHERE supplier_id IS NOT NULL;
CREATE INDEX ix_insp_disp     ON inspection_request (tenant_id, site_id, disposition_state) WHERE disposition_state IN ('PENDING','PARTIAL');
SELECT enable_tenant_rls('inspection_request');

CREATE TABLE inspection_result (
    id                 uuid         PRIMARY KEY,
    tenant_id          uuid         NOT NULL,
    site_id            uuid         NOT NULL,
    insp_request_id    uuid         NOT NULL REFERENCES inspection_request(id),
    sample_no          integer      NOT NULL,           -- 0 = 의뢰 전체 한 번에 판정
    inspected_qty      qty_t,
    defect_qty         qty_t        NOT NULL DEFAULT 0,
    result_judgement   varchar(20),
    inspector_id       uuid,
    inspected_at       timestamptz,
    memo               text,
    created_at         timestamptz  NOT NULL DEFAULT now(),
    created_by         uuid         NOT NULL,
    updated_at         timestamptz  NOT NULL DEFAULT now(),
    updated_by         uuid         NOT NULL,
    version            integer      NOT NULL DEFAULT 0,
    CONSTRAINT uq_insp_result_sample UNIQUE (insp_request_id, sample_no),
    CONSTRAINT ck_insp_result_sample CHECK (sample_no >= 0),
    CONSTRAINT ck_insp_result_judgement CHECK (result_judgement IS NULL OR result_judgement IN ('PASS','FAIL')),
    CONSTRAINT ck_insp_result_qty CHECK (defect_qty >= 0 AND (inspected_qty IS NULL OR inspected_qty >= 0))
);
CREATE INDEX ix_insp_result_req ON inspection_result (insp_request_id);
SELECT enable_tenant_rls('inspection_result');

CREATE TABLE inspection_result_item (
    id                 uuid           PRIMARY KEY,
    tenant_id          uuid           NOT NULL,
    site_id            uuid           NOT NULL,
    insp_result_id     uuid           NOT NULL REFERENCES inspection_result(id),
    insp_request_id    uuid           NOT NULL REFERENCES inspection_request(id),
    spec_item_id       uuid           REFERENCES inspection_spec_item(id),
    item_seq           integer        NOT NULL,
    char_name          varchar(100)   NOT NULL,          -- 스냅샷: 검사 항목 이름
    measure_type       varchar(20)    NOT NULL,          -- NUMERIC 계량 / ATTRIBUTE 계수(OK/NG)
    is_required        boolean        NOT NULL DEFAULT true,
    lsl                numeric(18,6),                    -- 스냅샷: 하한
    usl                numeric(18,6),                    -- 스냅샷: 상한
    target_value       numeric(18,6),
    uom_id             uuid           REFERENCES uom(id),
    max_defect_count   integer        NOT NULL DEFAULT 0,
    measured_value     numeric(18,6),
    text_value         varchar(20),
    defect_code_id     uuid           REFERENCES defect_code(id),
    defect_count       integer        NOT NULL DEFAULT 0,
    auto_result        varchar(20),
    item_judgement     varchar(20),
    is_overridden      boolean        NOT NULL DEFAULT false,
    measured_at        timestamptz,
    created_at         timestamptz    NOT NULL DEFAULT now(),
    created_by         uuid           NOT NULL,
    updated_at         timestamptz    NOT NULL DEFAULT now(),
    updated_by         uuid           NOT NULL,
    version            integer        NOT NULL DEFAULT 0,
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
    CONSTRAINT ck_iri_override CHECK (NOT is_overridden OR item_judgement IS NOT NULL)
);
CREATE INDEX ix_iri_request   ON inspection_result_item (insp_request_id);
CREATE INDEX ix_iri_spec_item ON inspection_result_item (tenant_id, spec_item_id, measured_at) WHERE measured_value IS NOT NULL;  -- 2차 SPC
CREATE INDEX ix_iri_defect    ON inspection_result_item (tenant_id, defect_code_id) WHERE defect_count > 0;
SELECT enable_tenant_rls('inspection_result_item');

CREATE TABLE qc_disposition (
    id                    uuid         PRIMARY KEY,
    tenant_id             uuid         NOT NULL,
    site_id               uuid         NOT NULL REFERENCES site(id),
    insp_request_id       uuid         NOT NULL REFERENCES inspection_request(id),
    disp_seq              integer      NOT NULL,
    disp_no               varchar(60)  NOT NULL,             -- {insp_no}-D{seq}
    disposition           varchar(20)  NOT NULL,
    status                varchar(20)  NOT NULL DEFAULT 'REQUESTED',
    source_lot_id         uuid         NOT NULL REFERENCES lot(id),   -- 판정받은 LOT
    lot_id                uuid         NOT NULL REFERENCES lot(id),   -- 처리 대상 LOT (부분 처리면 분할 자식)
    location_id           uuid         REFERENCES location(id),
    qty                   qty_t        NOT NULL,
    supplier_id           uuid         REFERENCES partner(id),
    reason_code           varchar(30)  NOT NULL,
    memo                  text,
    concession_condition  text,
    requested_at          timestamptz  NOT NULL DEFAULT now(),
    requested_by          uuid         NOT NULL,
    approved_at           timestamptz,
    approved_by           uuid,
    rejected_reason       varchar(200),
    completed_at          timestamptz,
    inv_adjustment_id     uuid         REFERENCES inventory_adjustment(id),
    rework_wo_id          uuid         REFERENCES work_order(id),
    ext                   jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at            timestamptz  NOT NULL DEFAULT now(),
    created_by            uuid         NOT NULL,
    updated_at            timestamptz  NOT NULL DEFAULT now(),
    updated_by            uuid         NOT NULL,
    version               integer      NOT NULL DEFAULT 0,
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
    CONSTRAINT ck_qc_disp_rejected CHECK (status <> 'REJECTED' OR rejected_reason IS NOT NULL)
);
CREATE INDEX ix_qc_disp_req    ON qc_disposition (insp_request_id);
CREATE INDEX ix_qc_disp_status ON qc_disposition (tenant_id, site_id, status, disposition) WHERE status IN ('REQUESTED','APPROVED');
CREATE INDEX ix_qc_disp_lot    ON qc_disposition (lot_id);
CREATE INDEX ix_qc_disp_rework ON qc_disposition (rework_wo_id) WHERE rework_wo_id IS NOT NULL;
SELECT enable_tenant_rls('qc_disposition');

-- ======================================================================
-- IF  (SPEC-IF_연동출력.md)
-- ======================================================================
-- ============ IF-F01~F04: 연동 작업 ============
CREATE TABLE api_client (
    id            uuid         PRIMARY KEY,
    tenant_id     uuid         NOT NULL,
    client_code   code_t       NOT NULL,
    client_name   varchar(100) NOT NULL,
    key_hash      varchar(128) NOT NULL,
    key_salt      varchar(64)  NOT NULL,
    key_prefix    varchar(12)  NOT NULL,
    prev_key_hash varchar(128),                   -- 교체 유예 기간 동안 이전 키
    prev_key_salt varchar(64),
    prev_key_until timestamptz,
    scopes        text[]       NOT NULL DEFAULT '{}',
    site_ids      uuid[]       NOT NULL DEFAULT '{}',
    ip_allow_list text[]       NOT NULL DEFAULT '{}',
    expires_at    timestamptz,
    revoked_at    timestamptz,
    last_used_at  timestamptz,
    is_active     boolean      NOT NULL DEFAULT true,
    ext           jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_api_client_code UNIQUE (tenant_id, client_code)
);
CREATE INDEX ix_api_client_prefix ON api_client (key_prefix);
SELECT enable_tenant_rls('api_client');

CREATE TABLE interface_job (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid         NOT NULL,
    site_id          uuid         REFERENCES site(id),
    job_type         varchar(20)  NOT NULL,
    target           varchar(40)  NOT NULL,
    direction        varchar(10)  NOT NULL,
    status           varchar(20)  NOT NULL DEFAULT 'QUEUED',
    mode             varchar(20),
    dry_run          boolean      NOT NULL DEFAULT false,
    total_count      integer      NOT NULL DEFAULT 0,
    success_count    integer      NOT NULL DEFAULT 0,
    failed_count     integer      NOT NULL DEFAULT 0,
    warning_count    integer      NOT NULL DEFAULT 0,
    file_name        varchar(255),
    file_ref         varchar(500),
    file_hash        varchar(64),
    result_file_ref  varchar(500),
    source_system    varchar(50),
    api_client_id    uuid         REFERENCES api_client(id),
    options          jsonb        NOT NULL DEFAULT '{}'::jsonb,
    retry_of_job_id  uuid         REFERENCES interface_job(id),
    client_request_id varchar(64),
    started_at       timestamptz,
    finished_at      timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT ck_if_job_type CHECK (job_type IN ('EXCEL_IMPORT','EXCEL_EXPORT','ERP_INBOUND','ERP_OUTBOUND')),
    CONSTRAINT ck_if_job_dir CHECK (direction IN ('IN','OUT')),
    CONSTRAINT ck_if_job_status CHECK (status IN ('QUEUED','RUNNING','SUCCESS','PARTIAL','FAILED')),
    CONSTRAINT ck_if_job_mode CHECK (mode IS NULL OR mode IN ('INSERT_ONLY','UPSERT')),
    CONSTRAINT ck_if_job_counts CHECK (total_count >= 0 AND success_count >= 0 AND failed_count >= 0 AND warning_count >= 0)
);
CREATE INDEX ix_if_job_list ON interface_job (tenant_id, job_type, status, created_at DESC);
CREATE INDEX ix_if_job_hash ON interface_job (tenant_id, target, file_hash) WHERE file_hash IS NOT NULL;
SELECT enable_tenant_rls('interface_job');

CREATE TABLE interface_job_error (
    id          uuid         PRIMARY KEY,
    tenant_id   uuid         NOT NULL,
    job_id      uuid         NOT NULL REFERENCES interface_job(id),
    row_no      integer      NOT NULL,
    sheet       varchar(100),
    field       varchar(100),
    error_code  varchar(20)  NOT NULL,
    message     text,
    raw_data    jsonb,
    message_key varchar(100),                     -- 수신 메시지 키 (ERP 수신)
    is_warning  boolean      NOT NULL DEFAULT false,
    created_at  timestamptz  NOT NULL DEFAULT now()
);
CREATE INDEX ix_if_job_error_job ON interface_job_error (job_id, row_no);
CREATE INDEX ix_if_job_error_msgkey ON interface_job_error (tenant_id, message_key) WHERE message_key IS NOT NULL;
SELECT enable_tenant_rls('interface_job_error');

-- 수신 메시지 처리 기록 (ERP 수신 멱등성, BR-IF-05)
CREATE TABLE erp_inbound_message (
    id             uuid         PRIMARY KEY,
    tenant_id      uuid         NOT NULL,
    source_system  varchar(50)  NOT NULL,
    entity         varchar(20)  NOT NULL,
    message_key    varchar(100) NOT NULL,
    job_id         uuid         REFERENCES interface_job(id),
    result         varchar(10)  NOT NULL,
    response       jsonb        NOT NULL DEFAULT '{}'::jsonb,
    processed_at   timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_erp_inbound UNIQUE (tenant_id, source_system, entity, message_key),
    CONSTRAINT ck_erp_inbound_result CHECK (result IN ('OK','ERROR'))
);
SELECT enable_tenant_rls('erp_inbound_message');

CREATE TABLE erp_outbound (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid         NOT NULL,
    site_id          uuid         REFERENCES site(id),
    message_key      varchar(100) NOT NULL,
    event_id         uuid         NOT NULL REFERENCES outbox_event(id),
    event_type       varchar(60)  NOT NULL,
    target           varchar(30)  NOT NULL,
    aggregate_id     uuid         NOT NULL,           -- 순서 보장 키 (작업지시·LOT·입고 등)
    occurred_at      timestamptz  NOT NULL,
    adapter          varchar(50)  NOT NULL,
    payload          jsonb        NOT NULL,
    status           varchar(20)  NOT NULL DEFAULT 'PENDING',
    attempts         integer      NOT NULL DEFAULT 0,
    next_attempt_at  timestamptz  NOT NULL DEFAULT now(),
    last_error_code  varchar(20),
    last_error       text,
    sent_at          timestamptz,
    erp_response     jsonb,
    created_at       timestamptz  NOT NULL DEFAULT now(),
    updated_at       timestamptz  NOT NULL DEFAULT now(),
    CONSTRAINT uq_erp_outbound_event UNIQUE (event_id, target),
    CONSTRAINT uq_erp_outbound_key UNIQUE (tenant_id, message_key),
    CONSTRAINT ck_erp_outbound_status CHECK (status IN ('PENDING','SENT','FAILED','SKIPPED')),
    CONSTRAINT ck_erp_outbound_target CHECK (target IN ('RECEIPT','CONSUMPTION','PRODUCTION_REPORT','PRODUCTION_RECEIPT','PRODUCTION_REVERSAL','ADJUSTMENT','SHIPMENT','WORK_ORDER_STATUS'))
);
CREATE INDEX ix_erp_outbound_pending ON erp_outbound (next_attempt_at, occurred_at) WHERE status = 'PENDING';
CREATE INDEX ix_erp_outbound_agg ON erp_outbound (tenant_id, aggregate_id, occurred_at);
SELECT enable_tenant_rls('erp_outbound');

-- ============ IF-F05: 라벨·출력 ============
CREATE TABLE printer (
    id               uuid         PRIMARY KEY,
    tenant_id        uuid         NOT NULL,
    site_id          uuid         NOT NULL REFERENCES site(id),
    printer_code     code_t       NOT NULL,
    printer_name     varchar(100) NOT NULL,
    printer_type     varchar(10)  NOT NULL,
    connection_type  varchar(10)  NOT NULL,
    host             varchar(200),
    port             integer,
    dpi              integer      NOT NULL DEFAULT 203,
    location_note    varchar(200),
    is_default       boolean      NOT NULL DEFAULT false,
    is_active        boolean      NOT NULL DEFAULT true,
    ext              jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_printer_code UNIQUE (tenant_id, site_id, printer_code),
    CONSTRAINT ck_printer_type CHECK (printer_type IN ('ZPL','PDF')),
    CONSTRAINT ck_printer_conn CHECK (connection_type IN ('TCP','PDF_SERVER','LOCAL')),
    CONSTRAINT ck_printer_port CHECK (port IS NULL OR port BETWEEN 1 AND 65535),
    CONSTRAINT ck_printer_dpi CHECK (dpi IN (203, 300, 600))
);
CREATE UNIQUE INDEX uq_printer_default ON printer (tenant_id, site_id) WHERE is_default AND is_active;
SELECT enable_tenant_rls('printer');

CREATE TABLE label_template (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid         NOT NULL,
    template_code   code_t       NOT NULL,
    template_name   varchar(100) NOT NULL,
    target          varchar(20)  NOT NULL,
    format          varchar(5)   NOT NULL,
    lang            varchar(10),                     -- NULL = 모든 언어
    width_mm        numeric(6,1) NOT NULL,
    height_mm       numeric(6,1) NOT NULL,
    barcode_symbology varchar(12),
    body            text         NOT NULL,
    default_printer_id uuid      REFERENCES printer(id),
    is_default      boolean      NOT NULL DEFAULT false,
    is_active       boolean      NOT NULL DEFAULT true,
    ext             jsonb        NOT NULL DEFAULT '{}'::jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT uq_label_template_code UNIQUE (tenant_id, template_code),
    CONSTRAINT ck_label_template_target CHECK (target IN ('LOT_RM','LOT_SF','LOT_FG','RUN_CARD','EQUIPMENT','LOCATION','WORKER_BADGE','WORK_ORDER','BOX')),
    CONSTRAINT ck_label_template_format CHECK (format IN ('ZPL','PDF')),
    CONSTRAINT ck_label_template_size CHECK (width_mm > 0 AND height_mm > 0),
    CONSTRAINT ck_label_template_symb CHECK (barcode_symbology IS NULL OR barcode_symbology IN ('QR','CODE128','DATAMATRIX'))
);
CREATE UNIQUE INDEX uq_label_template_default ON label_template (tenant_id, target, COALESCE(lang, '*'))
    WHERE is_default AND is_active;
SELECT enable_tenant_rls('label_template');

CREATE TABLE print_job (
    id              uuid         PRIMARY KEY,
    tenant_id       uuid         NOT NULL,
    site_id         uuid         NOT NULL REFERENCES site(id),
    ref_type        varchar(20)  NOT NULL,
    ref_id          uuid         NOT NULL,
    ref_no          varchar(50),
    template_id     uuid         REFERENCES label_template(id),
    printer_id      uuid         REFERENCES printer(id),
    lang            varchar(10)  NOT NULL,
    copies          integer      NOT NULL DEFAULT 1,
    status          varchar(20)  NOT NULL DEFAULT 'REQUESTED',
    attempts        integer      NOT NULL DEFAULT 0,
    error_code      varchar(20),
    error_message   text,
    printed_at      timestamptz,
    client_request_id varchar(64),
    created_at timestamptz NOT NULL DEFAULT now(), created_by uuid NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid NOT NULL,
    version    integer     NOT NULL DEFAULT 0,
    CONSTRAINT ck_print_job_ref CHECK (ref_type IN ('EQUIPMENT','LOCATION','WORKER_BADGE','WORK_ORDER','BOX')),
    CONSTRAINT ck_print_job_copies CHECK (copies BETWEEN 1 AND 99),
    CONSTRAINT ck_print_job_status CHECK (status IN ('REQUESTED','PRINTED','FAILED','CANCELLED')),
    CONSTRAINT ck_print_job_printed CHECK (status <> 'PRINTED' OR printed_at IS NOT NULL)
);
CREATE INDEX ix_print_job_ref ON print_job (tenant_id, ref_type, ref_id, created_at DESC);
CREATE INDEX ix_print_job_status ON print_job (tenant_id, status) WHERE status IN ('REQUESTED','FAILED');
SELECT enable_tenant_rls('print_job');
