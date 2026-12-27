-- =============================================================================
-- SERVIGO — NỀN TẢNG ĐẶT LỊCH DỊCH VỤ ĐỊA PHƯƠNG THEO VỊ TRÍ & CHỈ SỐ UY TÍN
-- Tệp kịch bản Cơ sở dữ liệu PostgreSQL 16 (Cấu trúc DDL & Dữ liệu mẫu đầy đủ)
-- =============================================================================
-- Hệ quản trị CSDL : PostgreSQL 16+ (mã hóa UTF-8)
-- Tiện ích mở rộng : btree_gist (chống đặt trùng lịch), unaccent (tìm kiếm tiếng Việt)
-- Quy mô cấu trúc  : 13 kiểu ENUM, 31 bảng nghiệp vụ & xác thực (+ bảng migrations),
--                    trigger tự động khởi tạo ví nhà cung cấp (init_provider_wallet),
--                    ràng buộc loại trừ GiST (excl_booking_provider_slot_active),
--                    khóa ngoại ghép (provider_id, service_id) và bộ chỉ mục riêng phần.
-- Dữ liệu mẫu kèm  :
--   • 35 danh mục dịch vụ (8 danh mục gốc & 27 danh mục con)
--   • Chính sách hoa hồng nền tảng mặc định 10% (commission_policy)
--   • 12 tài khoản người dùng (Admin, Khách hàng, 8 Thợ đã duyệt & 1 hồ sơ chờ duyệt KYC)
--   • Sổ địa chỉ GPS Quận 9 / TP. Thủ Đức, giấy tờ KYC, vùng phục vụ, lịch tuần & ngày nghỉ
--   • 11 dịch vụ (10 dịch vụ ACTIVE phủ đủ 8 nhóm ngành + 1 dịch vụ PENDING chờ duyệt)
--   • 4 đơn đặt lịch mẫu bao phủ trọn vẹn các luồng: thanh toán PayOS (DEMO) có vật tư phát sinh
--     và quyết toán, thanh toán tiền mặt (COD) khấu trừ hạn mức ví, hội thoại chat 1-1 thời gian
--     thực, đánh giá 5 sao, thông báo, khiếu nại tranh chấp, hoàn tiền và hồ sơ vòng đời đơn.
--   • 20 bản ghi lịch sử TypeORM migrations để tương thích ngay khi khởi chạy Backend NestJS.
--
-- Cách nạp trực tiếp vào cơ sở dữ liệu trống (ví dụ tên DB là "marketplace"):
--   psql -v ON_ERROR_STOP=1 -U postgres -d marketplace -f database/servigo_database.sql
--
-- Lưu ý bảo mật: Dữ liệu mẫu trong tệp không chứa mật khẩu thật hay khóa bí mật.
-- Để sinh tài khoản đăng nhập thử nghiệm trên máy local, cấu hình TEST_ACCOUNT_PASSWORD
-- trong marketplace_frontend/.env.dev và chạy: pnpm --dir marketplace_frontend seed:test-accounts
-- =============================================================================

--
-- PostgreSQL database dump
--


-- Dumped from database version 16.15
-- Dumped by pg_dump version 16.15

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', 'public, pg_catalog', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: unaccent; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA public;


--
-- Name: EXTENSION unaccent; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION unaccent IS 'text search dictionary that removes accents';


--
-- Name: booking_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.booking_status AS ENUM (
    'PENDING',
    'CONFIRMED',
    'IN_PROGRESS',
    'COMPLETED',
    'REJECTED',
    'CANCELLED'
);


--
-- Name: message_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.message_type AS ENUM (
    'TEXT',
    'IMAGE',
    'SYSTEM'
);


--
-- Name: notification_type; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.notification_type AS ENUM (
    'BOOKING',
    'MESSAGE',
    'SYSTEM'
);


--
-- Name: payment_method_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_method_enum AS ENUM (
    'cod',
    'bank_transfer',
    'payos',
    'vnpay',
    'momo',
    'zalopay'
);


--
-- Name: payment_mode_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_mode_enum AS ENUM (
    'DEMO',
    'PAYOS_LIVE'
);


--
-- Name: payment_status_detail_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.payment_status_detail_enum AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed',
    'cancelled',
    'expired',
    'refunded'
);


--
-- Name: price_unit; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.price_unit AS ENUM (
    'FIXED',
    'HOURLY',
    'FROM'
);


--
-- Name: provider_settlement_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.provider_settlement_status_enum AS ENUM (
    'recorded_simulated'
);


--
-- Name: refund_request_status_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.refund_request_status_enum AS ENUM (
    'requested',
    'rejected',
    'approved_simulated'
);


--
-- Name: report_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.report_status AS ENUM (
    'OPEN',
    'REVIEWING',
    'RESOLVED',
    'REJECTED'
);


--
-- Name: service_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.service_status AS ENUM (
    'DRAFT',
    'PENDING',
    'ACTIVE',
    'REJECTED',
    'INACTIVE'
);


--
-- Name: user_role_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.user_role_enum AS ENUM (
    'admin',
    'customer',
    'unregistered',
    'provider'
);


--
-- Name: verification_status; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.verification_status AS ENUM (
    'PENDING',
    'APPROVED',
    'REJECTED'
);


--
-- Name: init_provider_wallet(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.init_provider_wallet() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  INSERT INTO public.provider_wallet(provider_id) VALUES (NEW.id)
  ON CONFLICT (provider_id) DO NOTHING;
  RETURN NEW;
END
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    account_id text NOT NULL,
    provider_id text NOT NULL,
    access_token text,
    refresh_token text,
    access_token_expires_at timestamp with time zone,
    refresh_token_expires_at timestamp with time zone,
    scope text,
    id_token text,
    password text
);


--
-- Name: address; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.address (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    full_name character varying(100) NOT NULL,
    phone character varying(20) NOT NULL,
    address_line1 character varying(255) NOT NULL,
    address_line2 character varying(255),
    ward character varying(100) NOT NULL,
    district character varying(100),
    city character varying(100) NOT NULL,
    postal_code character varying(20),
    latitude numeric(10,7) NOT NULL,
    longitude numeric(10,7) NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT chk_address_latitude CHECK (((latitude >= ('-90'::integer)::numeric) AND (latitude <= (90)::numeric))),
    CONSTRAINT chk_address_longitude CHECK (((longitude >= ('-180'::integer)::numeric) AND (longitude <= (180)::numeric)))
);


--
-- Name: booking; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_code character varying(30) NOT NULL,
    customer_id uuid NOT NULL,
    provider_id uuid NOT NULL,
    service_id uuid NOT NULL,
    address_id uuid NOT NULL,
    scheduled_start_at timestamp with time zone NOT NULL,
    scheduled_end_at timestamp with time zone NOT NULL,
    total_price numeric(18,2) NOT NULL,
    service_title_snapshot character varying(200) NOT NULL,
    service_address_snapshot jsonb NOT NULL,
    inspection_images jsonb,
    customer_note text,
    status public.booking_status DEFAULT 'PENDING'::public.booking_status NOT NULL,
    cancelled_by uuid,
    cancel_reason text,
    commission_rate numeric(5,2) DEFAULT 10 NOT NULL,
    cod_fee bigint,
    accept_deadline_at timestamp with time zone,
    start_deadline_at timestamp with time zone,
    started_at timestamp with time zone,
    work_reported_at timestamp with time zone,
    work_reported_by uuid,
    work_due_at timestamp with time zone,
    evidence_deadline_at timestamp with time zone,
    inspection_revision integer DEFAULT 0 NOT NULL,
    acceptance_deadline_at timestamp with time zone,
    completed_at timestamp with time zone,
    settlement_due_at timestamp with time zone,
    close_code character varying(40),
    cash_confirmed_at timestamp with time zone,
    cash_confirmed_by uuid,
    cash_confirmed_amount bigint,
    lifecycle_next_run_at timestamp with time zone,
    lifecycle_attempts integer DEFAULT 0 NOT NULL,
    lifecycle_error text,
    CONSTRAINT booking_cash_confirmed_amount_check CHECK ((cash_confirmed_amount > 0)),
    CONSTRAINT booking_cod_fee_check CHECK ((cod_fee >= 0)),
    CONSTRAINT chk_booking_commission_rate CHECK (((commission_rate >= (0)::numeric) AND (commission_rate <= (30)::numeric))),
    CONSTRAINT chk_booking_schedule_price CHECK (((scheduled_end_at > scheduled_start_at) AND (total_price >= (0)::numeric)))
);


--
-- Name: booking_case; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_case (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    booking_id uuid NOT NULL,
    code character varying(40) NOT NULL,
    source_key text,
    reason text NOT NULL,
    status character varying(10) DEFAULT 'OPEN'::character varying NOT NULL,
    opened_at timestamp with time zone NOT NULL,
    due_at timestamp with time zone NOT NULL,
    resolved_at timestamp with time zone,
    resolved_by uuid,
    resolution character varying(20),
    resolution_note text,
    CONSTRAINT booking_case_check CHECK ((((status)::text = 'RESOLVED'::text) = (resolved_at IS NOT NULL))),
    CONSTRAINT booking_case_status_check CHECK (((status)::text = ANY ((ARRAY['OPEN'::character varying, 'RESOLVED'::character varying])::text[])))
);


--
-- Name: booking_inspection_revision; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_inspection_revision (
    booking_id uuid NOT NULL,
    revision integer NOT NULL,
    content jsonb NOT NULL,
    total_price numeric(18,2) NOT NULL,
    submitted_by uuid,
    submitted_at timestamp with time zone NOT NULL,
    deadline_at timestamp with time zone
);


--
-- Name: booking_status_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.booking_status_history (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_id uuid NOT NULL,
    old_status public.booking_status,
    new_status public.booking_status NOT NULL,
    changed_by uuid,
    reason text,
    actor character varying(10) DEFAULT 'USER'::character varying NOT NULL,
    event character varying(40),
    deadline_at timestamp with time zone,
    CONSTRAINT booking_status_history_actor_check CHECK (((actor)::text = ANY ((ARRAY['USER'::character varying, 'SYSTEM'::character varying])::text[])))
);


--
-- Name: commission_policy; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.commission_policy (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    rate numeric(5,2) NOT NULL,
    previous_rate numeric(5,2),
    reason text NOT NULL,
    effective_at timestamp with time zone NOT NULL,
    published_at timestamp with time zone DEFAULT now() NOT NULL,
    published_by uuid,
    CONSTRAINT chk_commission_policy_previous_rate CHECK (((previous_rate IS NULL) OR ((previous_rate >= (0)::numeric) AND (previous_rate <= (30)::numeric)))),
    CONSTRAINT chk_commission_policy_rate CHECK (((rate >= (0)::numeric) AND (rate <= (30)::numeric)))
);


--
-- Name: conversation; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conversation (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_id uuid
);


--
-- Name: conversation_participant; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.conversation_participant (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    conversation_id uuid NOT NULL,
    user_id uuid NOT NULL,
    joined_at timestamp with time zone DEFAULT now() NOT NULL,
    last_read_at timestamp with time zone
);


--
-- Name: lifecycle_notice; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.lifecycle_notice (
    id uuid NOT NULL,
    event_key text NOT NULL,
    user_id uuid NOT NULL,
    title character varying(200) NOT NULL,
    body text NOT NULL,
    reference_type character varying(30),
    reference_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    claimed_until timestamp with time zone,
    attempts integer DEFAULT 0 NOT NULL,
    sent_at timestamp with time zone
);


--
-- Name: message; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.message (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    conversation_id uuid NOT NULL,
    sender_id uuid NOT NULL,
    message_type public.message_type DEFAULT 'TEXT'::public.message_type NOT NULL,
    content text NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.migrations (
    id integer NOT NULL,
    "timestamp" bigint NOT NULL,
    name character varying NOT NULL
);


--
-- Name: migrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.migrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: migrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.migrations_id_seq OWNED BY public.migrations.id;


--
-- Name: notification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notification (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    title character varying(200) NOT NULL,
    body text NOT NULL,
    type public.notification_type NOT NULL,
    reference_type character varying(30),
    reference_id uuid,
    read_at timestamp with time zone,
    CONSTRAINT chk_notification_reference_type CHECK (((reference_type IS NULL) OR ((reference_type)::text = ANY ((ARRAY['BOOKING'::character varying, 'CONVERSATION'::character varying, 'PROVIDER_PROFILE'::character varying, 'REPORT'::character varying])::text[]))))
);


--
-- Name: payment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_id uuid NOT NULL,
    payment_method public.payment_method_enum NOT NULL,
    amount numeric(18,2) NOT NULL,
    currency character varying(3) DEFAULT 'VND'::character varying NOT NULL,
    status public.payment_status_detail_enum DEFAULT 'pending'::public.payment_status_detail_enum NOT NULL,
    transaction_id character varying(150),
    payos_order_code bigint,
    payment_link_id character varying(100),
    payment_link_url text,
    payment_details text,
    expires_at timestamp with time zone,
    paid_at timestamp with time zone,
    refunded_at timestamp with time zone,
    mode public.payment_mode_enum NOT NULL,
    manual_review_required boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_payment_amount_positive CHECK ((amount > (0)::numeric))
);


--
-- Name: payment_refund; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_refund (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    requested_by uuid,
    amount numeric(18,2) NOT NULL,
    reason text NOT NULL,
    status public.refund_request_status_enum DEFAULT 'requested'::public.refund_request_status_enum NOT NULL,
    reviewed_by uuid,
    review_note text,
    reviewed_at timestamp with time zone,
    is_real_transfer boolean DEFAULT false NOT NULL,
    due_at timestamp with time zone NOT NULL,
    auto_approved boolean DEFAULT false NOT NULL,
    CONSTRAINT chk_payment_refund_amount_positive CHECK ((amount > (0)::numeric)),
    CONSTRAINT chk_payment_refund_not_real_transfer CHECK ((is_real_transfer = false))
);


--
-- Name: provider_availability; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_availability (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_id uuid NOT NULL,
    day_of_week smallint NOT NULL,
    start_time time without time zone NOT NULL,
    end_time time without time zone NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT chk_provider_availability_day CHECK (((day_of_week >= 0) AND (day_of_week <= 6))),
    CONSTRAINT chk_provider_availability_time CHECK ((end_time > start_time))
);


--
-- Name: provider_document; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_document (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_id uuid NOT NULL,
    document_type character varying(30) NOT NULL,
    file_url text NOT NULL,
    status public.verification_status DEFAULT 'PENDING'::public.verification_status NOT NULL
);


--
-- Name: provider_profile; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_profile (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    display_name character varying(150) NOT NULL,
    bio text,
    experience_years integer,
    phone text,
    verification_status public.verification_status DEFAULT 'PENDING'::public.verification_status NOT NULL,
    approved_at timestamp with time zone,
    rejection_reason text,
    is_online boolean DEFAULT true NOT NULL,
    CONSTRAINT "CHK_provider_profile_experience_years" CHECK ((experience_years >= 0))
);


--
-- Name: provider_service_area; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_service_area (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_id uuid NOT NULL,
    area_name character varying,
    center_latitude numeric(10,7) NOT NULL,
    center_longitude numeric(10,7) NOT NULL,
    radius_km numeric(6,2) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT "CHK_provider_service_area_radius" CHECK ((radius_km > (0)::numeric))
);


--
-- Name: provider_settlement; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_settlement (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_id uuid NOT NULL,
    provider_id uuid NOT NULL,
    payment_id uuid NOT NULL,
    amount numeric(18,2) NOT NULL,
    status public.provider_settlement_status_enum DEFAULT 'recorded_simulated'::public.provider_settlement_status_enum NOT NULL,
    recorded_by uuid,
    is_simulated boolean DEFAULT true NOT NULL,
    gross_amount numeric(18,2) NOT NULL,
    commission_rate numeric(5,2) DEFAULT 0 NOT NULL,
    commission_amount numeric(18,2) DEFAULT 0 NOT NULL,
    net_amount numeric(18,2) NOT NULL,
    CONSTRAINT chk_provider_settlement_amount_positive CHECK ((amount >= (0)::numeric)),
    CONSTRAINT chk_provider_settlement_commission_non_negative CHECK ((commission_amount >= (0)::numeric)),
    CONSTRAINT chk_provider_settlement_commission_rate CHECK (((commission_rate >= (0)::numeric) AND (commission_rate <= (30)::numeric))),
    CONSTRAINT chk_provider_settlement_gross_positive CHECK ((gross_amount > (0)::numeric)),
    CONSTRAINT chk_provider_settlement_net_balance CHECK (((net_amount >= (0)::numeric) AND (net_amount = (gross_amount - commission_amount)))),
    CONSTRAINT chk_provider_settlement_simulated CHECK ((is_simulated = true))
);


--
-- Name: provider_time_off; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_time_off (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_id uuid NOT NULL,
    start_at timestamp with time zone NOT NULL,
    end_at timestamp with time zone NOT NULL,
    reason text NOT NULL,
    CONSTRAINT chk_provider_time_off_range CHECK ((end_at > start_at))
);


--
-- Name: provider_wallet; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.provider_wallet (
    provider_id uuid NOT NULL,
    balance bigint DEFAULT 0 NOT NULL,
    held bigint DEFAULT 0 NOT NULL,
    debt integer DEFAULT 0 NOT NULL,
    reserved integer DEFAULT 0 NOT NULL,
    CONSTRAINT provider_wallet_check CHECK (((held >= 0) AND (held <= balance))),
    CONSTRAINT provider_wallet_check1 CHECK (((reserved >= 0) AND (reserved <= (100000 - debt)))),
    CONSTRAINT provider_wallet_debt_check CHECK ((debt >= 0))
);


--
-- Name: report; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.report (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    reporter_id uuid NOT NULL,
    booking_id uuid,
    reported_provider_id uuid,
    reason text NOT NULL,
    description text,
    status public.report_status DEFAULT 'OPEN'::public.report_status NOT NULL,
    resolved_by uuid,
    resolution_note text,
    resolved_at timestamp with time zone,
    due_at timestamp with time zone NOT NULL,
    CONSTRAINT chk_report_target_present CHECK (((booking_id IS NOT NULL) OR (reported_provider_id IS NOT NULL)))
);


--
-- Name: review; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.review (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    booking_id uuid NOT NULL,
    rating integer NOT NULL,
    price_matched boolean NOT NULL,
    comment text,
    CONSTRAINT chk_review_rating CHECK (((rating >= 1) AND (rating <= 5)))
);


--
-- Name: service; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    provider_id uuid NOT NULL,
    category_id uuid NOT NULL,
    title character varying(200) NOT NULL,
    description text NOT NULL,
    base_price numeric(18,2) NOT NULL,
    price_unit public.price_unit DEFAULT 'FIXED'::public.price_unit NOT NULL,
    duration_minutes integer NOT NULL,
    status public.service_status DEFAULT 'PENDING'::public.service_status NOT NULL,
    CONSTRAINT chk_service_price_duration CHECK (((base_price >= (0)::numeric) AND (duration_minutes > 0)))
);


--
-- Name: service_category; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.service_category (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    parent_id uuid,
    name character varying(100) NOT NULL,
    slug character varying(120) NOT NULL,
    is_active boolean DEFAULT true NOT NULL
);


--
-- Name: session; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.session (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    user_id uuid NOT NULL,
    token text NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    ip_address text,
    user_agent text
);


--
-- Name: user; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public."user" (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    name text NOT NULL,
    email text NOT NULL,
    email_verified boolean DEFAULT false NOT NULL,
    image text,
    role public.user_role_enum DEFAULT 'customer'::public.user_role_enum NOT NULL,
    phone text,
    birthday date,
    gender text,
    deleted_at timestamp with time zone,
    is_anonymous boolean DEFAULT false NOT NULL
);


--
-- Name: verification; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.verification (
    id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    identifier text NOT NULL,
    value text NOT NULL,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: wallet_cod; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallet_cod (
    booking_id uuid NOT NULL,
    provider_id uuid NOT NULL,
    cash bigint NOT NULL,
    credit integer NOT NULL,
    outstanding integer DEFAULT 0 NOT NULL,
    state text NOT NULL,
    charged_at timestamp with time zone,
    CONSTRAINT wallet_cod_cash_check CHECK ((cash >= 0)),
    CONSTRAINT wallet_cod_check CHECK (((outstanding >= 0) AND (outstanding <= credit))),
    CONSTRAINT wallet_cod_credit_check CHECK ((credit >= 0)),
    CONSTRAINT wallet_cod_state_check CHECK ((state = ANY (ARRAY['held'::text, 'charged'::text, 'released'::text, 'refunded'::text])))
);


--
-- Name: wallet_entry; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallet_entry (
    id bigint NOT NULL,
    provider_id uuid NOT NULL,
    booking_id uuid,
    kind text NOT NULL,
    amount bigint NOT NULL,
    cod_collected bigint DEFAULT 0 NOT NULL,
    before_state jsonb NOT NULL,
    after_state jsonb NOT NULL,
    request_id uuid,
    created_at timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
    CONSTRAINT wallet_entry_amount_check CHECK ((amount >= 0))
);


--
-- Name: wallet_entry_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.wallet_entry ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.wallet_entry_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: wallet_repayment; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.wallet_repayment (
    id uuid NOT NULL,
    provider_id uuid NOT NULL,
    amount integer NOT NULL,
    mode text NOT NULL,
    order_code bigint NOT NULL,
    link_id text,
    checkout_url text,
    expires_at timestamp with time zone NOT NULL,
    status text NOT NULL,
    applied integer DEFAULT 0 NOT NULL,
    received bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wallet_repayment_amount_check CHECK (((amount >= 1) AND (amount <= 100000))),
    CONSTRAINT wallet_repayment_check CHECK (((applied >= 0) AND (applied <= amount))),
    CONSTRAINT wallet_repayment_mode_check CHECK ((mode = ANY (ARRAY['DEMO'::text, 'PAYOS_LIVE'::text]))),
    CONSTRAINT wallet_repayment_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'paid'::text, 'closed'::text, 'review'::text])))
);


--
-- Name: migrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations ALTER COLUMN id SET DEFAULT nextval('public.migrations_id_seq'::regclass);


--
-- Data for Name: account; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: address; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.address (id, created_at, updated_at, user_id, full_name, phone, address_line1, address_line2, ward, district, city, postal_code, latitude, longitude, is_default, deleted_at) VALUES ('01950000-0000-7000-8000-000000000201', '2026-11-02 02:10:00+00', '2026-11-02 02:10:00+00', '01950000-0000-7000-8000-000000000102', 'Nguyễn Văn Khách', '0901234567', '123 Lê Văn Việt', 'Gần Ngã tư Thủ Đức', 'Hiệp Phú', 'Quận 9', 'TP. Hồ Chí Minh', '700000', 10.8456000, 106.7719000, true, NULL);
INSERT INTO public.address (id, created_at, updated_at, user_id, full_name, phone, address_line1, address_line2, ward, district, city, postal_code, latitude, longitude, is_default, deleted_at) VALUES ('01950000-0000-7000-8000-000000000202', '2026-11-10 09:00:00+00', '2026-11-10 09:00:00+00', '01950000-0000-7000-8000-000000000102', 'Nguyễn Văn Khách (Văn phòng)', '0901234567', '45 Man Thiện', NULL, 'Tăng Nhơn Phú A', 'Quận 9', 'TP. Hồ Chí Minh', '700000', 10.8489000, 106.7862000, false, NULL);
INSERT INTO public.address (id, created_at, updated_at, user_id, full_name, phone, address_line1, address_line2, ward, district, city, postal_code, latitude, longitude, is_default, deleted_at) VALUES ('01950000-0000-7000-8000-000000000203', '2026-11-05 03:30:00+00', '2026-11-05 03:30:00+00', '01950000-0000-7000-8000-000000000103', 'Nguyễn Thị Ngọc Lan', '0909888777', '88 Đỗ Xuân Hợp', 'Khu dân cư Gia Hòa', 'Phước Long B', 'Quận 9', 'TP. Hồ Chí Minh', '700000', 10.8242000, 106.7765000, true, NULL);


--
-- Data for Name: booking; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.booking (id, created_at, updated_at, booking_code, customer_id, provider_id, service_id, address_id, scheduled_start_at, scheduled_end_at, total_price, service_title_snapshot, service_address_snapshot, inspection_images, customer_note, status, cancelled_by, cancel_reason, commission_rate, cod_fee, accept_deadline_at, start_deadline_at, started_at, work_reported_at, work_reported_by, work_due_at, evidence_deadline_at, inspection_revision, acceptance_deadline_at, completed_at, settlement_due_at, close_code, cash_confirmed_at, cash_confirmed_by, cash_confirmed_amount, lifecycle_next_run_at, lifecycle_attempts, lifecycle_error) VALUES ('01950000-0000-7000-8000-000000000401', '2026-12-20 00:45:00+00', '2026-12-20 03:05:00+00', 'SV-20261220-FA54F2', '01950000-0000-7000-8000-000000000102', '01a2b39a-da32-70ef-a23a-f06566a51b15', '01a2b39a-da32-70ef-a23b-f72db57445ca', '01950000-0000-7000-8000-000000000201', '2026-12-20 02:00:00+00', '2026-12-20 03:00:00+00', 220000.00, 'Sửa đường ống nước rò rỉ & Thay vòi sen cao cấp', '{"city": "TP. Hồ Chí Minh", "ward": "Hiệp Phú", "phone": "0901234567", "district": "Quận 9", "fullName": "Nguyễn Văn Khách", "latitude": 10.8456, "addressId": "01950000-0000-7000-8000-000000000201", "longitude": 106.7719, "distanceKm": 1.4, "postalCode": "700000", "distanceFee": 0, "addressLine1": "123 Lê Văn Việt", "addressLine2": "Gần Ngã tư Thủ Đức", "basePriceSnapshot": 180000, "priceUnitSnapshot": "FIXED", "durationMinutesSnapshot": 60}', '{"after": [{"url": "https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=800&q=80", "caption": "Đã thay dây cấp inox 304 và kiểm tra áp lực kín nước", "capturedAt": "2026-12-20T02:50:00.000Z"}], "before": [{"url": "https://images.unsplash.com/photo-1585704032915-c3400ca199e7?w=800&q=80", "caption": "Khớp nối ống nước dưới bồn rửa rò rỉ", "capturedAt": "2026-12-20T02:05:00.000Z"}], "fieldNote": "Đã khóa van tổng, thay mới dây cấp và xả thử 10 phút không còn rò nước.", "submittedAt": "2026-12-20T02:52:00.000Z", "extraMaterials": [{"name": "Dây cấp nước inox 304 chịu áp", "reason": "Dây cấp cũ bị mục gioăng cao su", "quantity": 1, "unitPrice": 40000}]}', 'Ống cấp nước dưới lavabo rỉ nước liên tục, nhờ anh mang theo dây cấp dự phòng.', 'COMPLETED', NULL, NULL, 10.00, NULL, NULL, NULL, '2026-12-20 02:02:00+00', '2026-12-20 02:52:00+00', '01a2b39a-da32-70ef-a23a-ec7bb8906ee0', NULL, NULL, 1, NULL, '2026-12-20 03:05:00+00', '2026-12-23 03:05:00+00', NULL, NULL, NULL, NULL, NULL, 0, NULL);
INSERT INTO public.booking (id, created_at, updated_at, booking_code, customer_id, provider_id, service_id, address_id, scheduled_start_at, scheduled_end_at, total_price, service_title_snapshot, service_address_snapshot, inspection_images, customer_note, status, cancelled_by, cancel_reason, commission_rate, cod_fee, accept_deadline_at, start_deadline_at, started_at, work_reported_at, work_reported_by, work_due_at, evidence_deadline_at, inspection_revision, acceptance_deadline_at, completed_at, settlement_due_at, close_code, cash_confirmed_at, cash_confirmed_by, cash_confirmed_amount, lifecycle_next_run_at, lifecycle_attempts, lifecycle_error) VALUES ('01950000-0000-7000-8000-000000000402', '2026-12-21 06:00:00+00', '2026-12-21 08:15:00+00', 'SV-20261221-C0D250', '01950000-0000-7000-8000-000000000103', '01a2b39a-da32-70ef-a23a-c8475b04fa59', '01a2b39a-da32-70ef-a23b-e856fcd6fa0d', '01950000-0000-7000-8000-000000000203', '2026-12-21 07:00:00+00', '2026-12-21 08:00:00+00', 250000.00, 'Bảo dưỡng & Vệ sinh điều hòa treo tường', '{"city": "TP. Hồ Chí Minh", "ward": "Phước Long B", "phone": "0909888777", "district": "Quận 9", "fullName": "Nguyễn Thị Ngọc Lan", "latitude": 10.8242, "addressId": "01950000-0000-7000-8000-000000000203", "longitude": 106.7765, "distanceKm": 2.4, "postalCode": "700000", "distanceFee": 0, "addressLine1": "88 Đỗ Xuân Hợp", "addressLine2": "Khu dân cư Gia Hòa", "basePriceSnapshot": 250000, "priceUnitSnapshot": "FIXED", "durationMinutesSnapshot": 60}', '{"after": [{"url": "https://images.unsplash.com/photo-1581092335397-9583fe92d232?w=800&q=80", "caption": "Dàn lạnh sạch bóng, nhiệt độ cửa gió đạt chuẩn", "capturedAt": "2026-12-21T07:50:00.000Z"}], "before": [{"url": "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=800&q=80", "caption": "Lưới lọc và dàn lạnh bám dày bụi trước khi vệ sinh", "capturedAt": "2026-12-21T07:05:00.000Z"}], "fieldNote": "Vệ sinh dàn nóng, dàn lạnh và thông ống thoát nước ngưng.", "submittedAt": "2026-12-21T07:55:00.000Z"}', 'Máy lạnh phòng ngủ kém lạnh, thanh toán tiền mặt sau khi nghiệm thu.', 'COMPLETED', NULL, NULL, 10.00, 25000, NULL, NULL, '2026-12-21 07:02:00+00', '2026-12-21 07:55:00+00', '01a2b39a-da32-70ef-a23a-c59244302a98', NULL, NULL, 1, NULL, '2026-12-21 08:10:00+00', NULL, NULL, '2026-12-21 08:15:00+00', '01a2b39a-da32-70ef-a23a-c59244302a98', 250000, NULL, 0, NULL);
INSERT INTO public.booking (id, created_at, updated_at, booking_code, customer_id, provider_id, service_id, address_id, scheduled_start_at, scheduled_end_at, total_price, service_title_snapshot, service_address_snapshot, inspection_images, customer_note, status, cancelled_by, cancel_reason, commission_rate, cod_fee, accept_deadline_at, start_deadline_at, started_at, work_reported_at, work_reported_by, work_due_at, evidence_deadline_at, inspection_revision, acceptance_deadline_at, completed_at, settlement_due_at, close_code, cash_confirmed_at, cash_confirmed_by, cash_confirmed_amount, lifecycle_next_run_at, lifecycle_attempts, lifecycle_error) VALUES ('01950000-0000-7000-8000-000000000403', '2026-12-26 03:00:00+00', '2026-12-26 03:12:00+00', 'SV-20270105-E169D2', '01950000-0000-7000-8000-000000000102', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', '01a2b39a-da32-70ef-a23c-0cf00e36e8e2', '01950000-0000-7000-8000-000000000201', '2027-01-05 02:00:00+00', '2027-01-05 03:00:00+00', 220000.00, 'Sửa chữa tủ bếp, giường gỗ & Thay bản lề, ray trượt tại nhà', '{"city": "TP. Hồ Chí Minh", "ward": "Hiệp Phú", "phone": "0901234567", "district": "Quận 9", "fullName": "Nguyễn Văn Khách", "latitude": 10.8456, "addressId": "01950000-0000-7000-8000-000000000201", "longitude": 106.7719, "distanceKm": 4.9, "postalCode": "700000", "distanceFee": 10000, "addressLine1": "123 Lê Văn Việt", "addressLine2": "Gần Ngã tư Thủ Đức", "basePriceSnapshot": 210000, "priceUnitSnapshot": "FIXED", "durationMinutesSnapshot": 60}', NULL, 'Cánh tủ bếp dưới bị xệ bản lề, nhờ anh kiểm tra thay bản lề giảm chấn.', 'CONFIRMED', NULL, NULL, 10.00, NULL, NULL, '2027-01-05 03:00:00+00', NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL);
INSERT INTO public.booking (id, created_at, updated_at, booking_code, customer_id, provider_id, service_id, address_id, scheduled_start_at, scheduled_end_at, total_price, service_title_snapshot, service_address_snapshot, inspection_images, customer_note, status, cancelled_by, cancel_reason, commission_rate, cod_fee, accept_deadline_at, start_deadline_at, started_at, work_reported_at, work_reported_by, work_due_at, evidence_deadline_at, inspection_revision, acceptance_deadline_at, completed_at, settlement_due_at, close_code, cash_confirmed_at, cash_confirmed_by, cash_confirmed_amount, lifecycle_next_run_at, lifecycle_attempts, lifecycle_error) VALUES ('01950000-0000-7000-8000-000000000404', '2026-12-19 01:00:00+00', '2026-12-19 04:30:00+00', 'SV-20261219-RF0150', '01950000-0000-7000-8000-000000000102', '01a2b39a-da32-70ef-a23b-1ab5fec03046', '01a2b39a-da32-70ef-a23b-fab718c19494', '01950000-0000-7000-8000-000000000201', '2026-12-19 03:00:00+00', '2026-12-19 03:30:00+00', 150000.00, 'Mở khóa cửa tay gạt & Đánh chìa khóa cơ tại chỗ', '{"city": "TP. Hồ Chí Minh", "ward": "Hiệp Phú", "phone": "0901234567", "district": "Quận 9", "fullName": "Nguyễn Văn Khách", "latitude": 10.8456, "addressId": "01950000-0000-7000-8000-000000000201", "longitude": 106.7719, "distanceKm": 2.5, "postalCode": "700000", "distanceFee": 0, "addressLine1": "123 Lê Văn Việt", "addressLine2": "Gần Ngã tư Thủ Đức", "basePriceSnapshot": 150000, "priceUnitSnapshot": "FIXED", "durationMinutesSnapshot": 30}', NULL, 'Ổ khóa cửa phòng làm việc bị kẹt chìa.', 'CANCELLED', '01950000-0000-7000-8000-000000000101', 'Nhà cung cấp báo sự cố phương tiện không kịp đến đúng khung giờ hẹn.', 10.00, NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 0, NULL, NULL, NULL, 'ADMIN_DISPUTE_CANCELLED', NULL, NULL, NULL, NULL, 0, NULL);


--
-- Data for Name: booking_case; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.booking_case (id, booking_id, code, source_key, reason, status, opened_at, due_at, resolved_at, resolved_by, resolution, resolution_note) VALUES ('01950000-0000-7000-8000-000000000721', '01950000-0000-7000-8000-000000000404', 'START_OVERDUE', 'start_deadline', 'Quá hạn bắt đầu công việc đối với đơn đã thanh toán trực tuyến.', 'RESOLVED', '2026-12-19 04:00:00+00', '2026-12-21 04:00:00+00', '2026-12-19 04:30:00+00', '01950000-0000-7000-8000-000000000101', 'REFUNDED', 'Đã đóng hồ sơ cùng quyết định hoàn tiền khiếu nại.');


--
-- Data for Name: booking_inspection_revision; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.booking_inspection_revision (booking_id, revision, content, total_price, submitted_by, submitted_at, deadline_at) VALUES ('01950000-0000-7000-8000-000000000401', 1, '{"after": [{"url": "https://images.unsplash.com/photo-1584622650111-993a426fbf0a?w=800&q=80", "caption": "Đã thay dây cấp inox 304 và kiểm tra áp lực kín nước", "capturedAt": "2026-12-20T02:50:00.000Z"}], "before": [{"url": "https://images.unsplash.com/photo-1585704032915-c3400ca199e7?w=800&q=80", "caption": "Khớp nối ống nước dưới bồn rửa rò rỉ", "capturedAt": "2026-12-20T02:05:00.000Z"}], "fieldNote": "Đã khóa van tổng, thay mới dây cấp và xả thử 10 phút không còn rò nước.", "submittedAt": "2026-12-20T02:52:00.000Z", "extraMaterials": [{"name": "Dây cấp nước inox 304 chịu áp", "reason": "Dây cấp cũ bị mục gioăng cao su", "quantity": 1, "unitPrice": 40000}]}', 220000.00, '01a2b39a-da32-70ef-a23a-ec7bb8906ee0', '2026-12-20 02:52:00+00', '2026-12-21 02:52:00+00');
INSERT INTO public.booking_inspection_revision (booking_id, revision, content, total_price, submitted_by, submitted_at, deadline_at) VALUES ('01950000-0000-7000-8000-000000000402', 1, '{"after": [{"url": "https://images.unsplash.com/photo-1581092335397-9583fe92d232?w=800&q=80", "caption": "Dàn lạnh sạch bóng, nhiệt độ cửa gió đạt chuẩn", "capturedAt": "2026-12-21T07:50:00.000Z"}], "before": [{"url": "https://images.unsplash.com/photo-1581092160607-ee22621dd758?w=800&q=80", "caption": "Lưới lọc và dàn lạnh bám dày bụi trước khi vệ sinh", "capturedAt": "2026-12-21T07:05:00.000Z"}], "fieldNote": "Vệ sinh dàn nóng, dàn lạnh và thông ống thoát nước ngưng.", "submittedAt": "2026-12-21T07:55:00.000Z"}', 250000.00, '01a2b39a-da32-70ef-a23a-c59244302a98', '2026-12-21 07:55:00+00', '2026-12-22 07:55:00+00');


--
-- Data for Name: booking_status_history; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000411', '2026-12-20 00:45:00+00', '2026-12-20 00:45:00+00', '01950000-0000-7000-8000-000000000401', NULL, 'PENDING', '01950000-0000-7000-8000-000000000102', NULL, 'USER', 'BOOKING_CREATED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000412', '2026-12-20 00:55:00+00', '2026-12-20 00:55:00+00', '01950000-0000-7000-8000-000000000401', 'PENDING', 'CONFIRMED', '01a2b39a-da32-70ef-a23a-ec7bb8906ee0', NULL, 'USER', 'PROVIDER_ACCEPTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000413', '2026-12-20 02:02:00+00', '2026-12-20 02:02:00+00', '01950000-0000-7000-8000-000000000401', 'CONFIRMED', 'IN_PROGRESS', '01a2b39a-da32-70ef-a23a-ec7bb8906ee0', NULL, 'USER', 'WORK_STARTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000414', '2026-12-20 03:05:00+00', '2026-12-20 03:05:00+00', '01950000-0000-7000-8000-000000000401', 'IN_PROGRESS', 'COMPLETED', '01950000-0000-7000-8000-000000000102', NULL, 'USER', 'CUSTOMER_ACCEPTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000421', '2026-12-21 06:00:00+00', '2026-12-21 06:00:00+00', '01950000-0000-7000-8000-000000000402', NULL, 'PENDING', '01950000-0000-7000-8000-000000000103', NULL, 'USER', 'BOOKING_CREATED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000422', '2026-12-21 06:08:00+00', '2026-12-21 06:08:00+00', '01950000-0000-7000-8000-000000000402', 'PENDING', 'CONFIRMED', '01a2b39a-da32-70ef-a23a-c59244302a98', NULL, 'USER', 'PROVIDER_ACCEPTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000423', '2026-12-21 07:02:00+00', '2026-12-21 07:02:00+00', '01950000-0000-7000-8000-000000000402', 'CONFIRMED', 'IN_PROGRESS', '01a2b39a-da32-70ef-a23a-c59244302a98', NULL, 'USER', 'WORK_STARTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000424', '2026-12-21 08:10:00+00', '2026-12-21 08:10:00+00', '01950000-0000-7000-8000-000000000402', 'IN_PROGRESS', 'COMPLETED', '01950000-0000-7000-8000-000000000103', NULL, 'USER', 'CUSTOMER_ACCEPTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000431', '2026-12-26 03:00:00+00', '2026-12-26 03:00:00+00', '01950000-0000-7000-8000-000000000403', NULL, 'PENDING', '01950000-0000-7000-8000-000000000102', NULL, 'USER', 'BOOKING_CREATED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000432', '2026-12-26 03:10:00+00', '2026-12-26 03:10:00+00', '01950000-0000-7000-8000-000000000403', 'PENDING', 'CONFIRMED', '01a2b39a-da32-70ef-a23b-b4194f7e9e5f', NULL, 'USER', 'PROVIDER_ACCEPTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000441', '2026-12-19 01:00:00+00', '2026-12-19 01:00:00+00', '01950000-0000-7000-8000-000000000404', NULL, 'PENDING', '01950000-0000-7000-8000-000000000102', NULL, 'USER', 'BOOKING_CREATED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000442', '2026-12-19 01:10:00+00', '2026-12-19 01:10:00+00', '01950000-0000-7000-8000-000000000404', 'PENDING', 'CONFIRMED', '01a2b39a-da32-70ef-a23b-16d2c66f249f', NULL, 'USER', 'PROVIDER_ACCEPTED', NULL);
INSERT INTO public.booking_status_history (id, created_at, updated_at, booking_id, old_status, new_status, changed_by, reason, actor, event, deadline_at) VALUES ('01950000-0000-7000-8000-000000000443', '2026-12-19 04:30:00+00', '2026-12-19 04:30:00+00', '01950000-0000-7000-8000-000000000404', 'CONFIRMED', 'CANCELLED', '01950000-0000-7000-8000-000000000101', 'Hủy đơn và chấp thuận hoàn tiền cho khách hàng sau khi xác minh khiếu nại.', 'USER', 'DISPUTE_RESOLVED', NULL);


--
-- Data for Name: commission_policy; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.commission_policy (id, created_at, updated_at, rate, previous_rate, reason, effective_at, published_at, published_by) VALUES ('01950000-0000-7000-8000-000000000001', '2026-12-26 18:24:17.093501+00', '2026-12-26 18:24:17.093501+00', 10.00, NULL, 'Chính sách hoa hồng mặc định 10% khi khởi tạo hệ thống Servigo', '2026-12-26 18:24:17.093501+00', '2026-12-26 18:24:17.093501+00', NULL);


--
-- Data for Name: conversation; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.conversation (id, created_at, updated_at, booking_id) VALUES ('01950000-0000-7000-8000-000000000601', '2026-12-26 03:10:00+00', '2026-12-26 03:16:00+00', '01950000-0000-7000-8000-000000000403');


--
-- Data for Name: conversation_participant; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.conversation_participant (id, created_at, updated_at, conversation_id, user_id, joined_at, last_read_at) VALUES ('01950000-0000-7000-8000-000000000611', '2026-12-26 03:10:00+00', '2026-12-26 03:16:00+00', '01950000-0000-7000-8000-000000000601', '01950000-0000-7000-8000-000000000102', '2026-12-26 03:10:00+00', '2026-12-26 03:16:00+00');
INSERT INTO public.conversation_participant (id, created_at, updated_at, conversation_id, user_id, joined_at, last_read_at) VALUES ('01950000-0000-7000-8000-000000000612', '2026-12-26 03:10:00+00', '2026-12-26 03:16:00+00', '01950000-0000-7000-8000-000000000601', '01a2b39a-da32-70ef-a23b-b4194f7e9e5f', '2026-12-26 03:10:00+00', '2026-12-26 03:15:00+00');


--
-- Data for Name: lifecycle_notice; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.lifecycle_notice (id, event_key, user_id, title, body, reference_type, reference_id, created_at, claimed_until, attempts, sent_at) VALUES ('01950000-0000-7000-8000-000000000811', 'case_resolved:01950000-0000-7000-8000-000000000721', '01950000-0000-7000-8000-000000000102', 'Đã hoàn tiền đơn SV-20261219-RF0150', 'Quản trị viên đã chấp thuận hoàn tiền 150.000đ cho đơn đặt lịch SV-20261219-RF0150.', 'BOOKING', '01950000-0000-7000-8000-000000000404', '2026-12-19 04:30:00+00', NULL, 1, '2026-12-19 04:30:05+00');


--
-- Data for Name: message; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.message (id, created_at, updated_at, conversation_id, sender_id, message_type, content, deleted_at) VALUES ('01950000-0000-7000-8000-000000000621', '2026-12-26 03:10:05+00', '2026-12-26 03:10:05+00', '01950000-0000-7000-8000-000000000601', '01a2b39a-da32-70ef-a23b-b4194f7e9e5f', 'SYSTEM', 'Nhà cung cấp Bùi Thanh Lâm đã xác nhận đơn đặt lịch SV-20270105-E169D2.', NULL);
INSERT INTO public.message (id, created_at, updated_at, conversation_id, sender_id, message_type, content, deleted_at) VALUES ('01950000-0000-7000-8000-000000000622', '2026-12-26 03:14:00+00', '2026-12-26 03:14:00+00', '01950000-0000-7000-8000-000000000601', '01950000-0000-7000-8000-000000000102', 'TEXT', 'Chào anh Lâm, tủ bếp nhà tôi dùng bản lề thẳng inox 304, anh mang giúp 4 chiếc nhé.', NULL);
INSERT INTO public.message (id, created_at, updated_at, conversation_id, sender_id, message_type, content, deleted_at) VALUES ('01950000-0000-7000-8000-000000000623', '2026-12-26 03:16:00+00', '2026-12-26 03:16:00+00', '01950000-0000-7000-8000-000000000601', '01a2b39a-da32-70ef-a23b-b4194f7e9e5f', 'TEXT', 'Vâng anh, tôi đã chuẩn bị sẵn bản lề giảm chấn inox 304, đúng 9h sáng tôi có mặt.', NULL);


--
-- Data for Name: migrations; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.migrations (id, "timestamp", name) VALUES (1, 1793329053700, 'CreateUserAndAuthTables1793329053700');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (2, 1793608321894, 'AddIsAnonymousToUser1793608321894');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (3, 1793788725385, 'CreateAddressTable1793788725385');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (4, 1793814290531, 'CreateProviderModuleTables1793814290531');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (5, 1793900000000, 'CreateServiceModuleTables1793900000000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (6, 1794657019928, 'CreateProviderScheduleTables1794657019928');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (7, 1794912700000, 'EnableUnaccentExtension1794912700000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (8, 1795270000000, 'DropServiceCategoryIcon1795270000000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (9, 1795270100000, 'CreateBookingTables1795270100000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (10, 1795270200000, 'CreateReviewTable1795270200000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (11, 1795519539102, 'EnsureBookingProviderServiceFk1795519539102');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (12, 1795521600000, 'CreateChatTables1795521600000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (13, 1795600000000, 'CreateNotificationTable1795600000000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (14, 1795777480086, 'CreatePaymentTable1795777480086');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (15, 1796128818527, 'PaymentModeRefundSettlement1796128818527');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (16, 1796299903983, 'LockDownSupabaseDataApi1796299903983');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (17, 1796500000000, 'CreateReportTable1796500000000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (18, 1796600000000, 'AddCommissionPolicyAndSettlementBreakdown1796600000000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (19, 1796700000000, 'ProviderWallet1796700000000');
INSERT INTO public.migrations (id, "timestamp", name) VALUES (20, 1796800000000, 'BookingLifecycle1796800000000');


--
-- Data for Name: notification; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.notification (id, created_at, updated_at, user_id, title, body, type, reference_type, reference_id, read_at) VALUES ('01950000-0000-7000-8000-000000000801', '2026-12-20 03:05:00+00', '2026-12-20 03:15:00+00', '01a2b39a-da32-70ef-a23a-ec7bb8906ee0', 'Khách hàng đã nghiệm thu đơn SV-20261220-FA54F2', 'Đơn Sửa đường ống nước rò rỉ & Thay vòi sen cao cấp đã hoàn tất và đủ điều kiện quyết toán.', 'BOOKING', 'BOOKING', '01950000-0000-7000-8000-000000000401', '2026-12-20 03:15:00+00');
INSERT INTO public.notification (id, created_at, updated_at, user_id, title, body, type, reference_type, reference_id, read_at) VALUES ('01950000-0000-7000-8000-000000000802', '2026-12-26 03:10:00+00', '2026-12-26 03:10:00+00', '01950000-0000-7000-8000-000000000102', 'Thợ đã nhận đơn đặt lịch SV-20270105-E169D2', 'Nhà cung cấp Bùi Thanh Lâm đã xác nhận lịch hẹn ngày 05/01/2027 lúc 09:00.', 'BOOKING', 'BOOKING', '01950000-0000-7000-8000-000000000403', NULL);
INSERT INTO public.notification (id, created_at, updated_at, user_id, title, body, type, reference_type, reference_id, read_at) VALUES ('01950000-0000-7000-8000-000000000803', '2026-12-18 07:30:00+00', '2026-12-18 07:30:00+00', '01950000-0000-7000-8000-000000000101', 'Hồ sơ đăng ký Nhà cung cấp mới chờ duyệt', 'Ứng viên Trần Minh Hiếu vừa gửi hồ sơ xác minh đối tác khu vực Quận 9.', 'SYSTEM', 'PROVIDER_PROFILE', '01950000-0000-7000-8000-000000000301', NULL);


--
-- Data for Name: payment; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.payment (id, created_at, updated_at, booking_id, payment_method, amount, currency, status, transaction_id, payos_order_code, payment_link_id, payment_link_url, payment_details, expires_at, paid_at, refunded_at, mode, manual_review_required) VALUES ('01950000-0000-7000-8000-000000000501', '2026-12-20 00:56:00+00', '2026-12-20 00:58:00+00', '01950000-0000-7000-8000-000000000401', 'payos', 180000.00, 'VND', 'completed', 'DEMO-TXN-20261220-001', 2612200001, 'demo-link-2612200001', NULL, NULL, NULL, '2026-12-20 00:58:00+00', NULL, 'DEMO', false);
INSERT INTO public.payment (id, created_at, updated_at, booking_id, payment_method, amount, currency, status, transaction_id, payos_order_code, payment_link_id, payment_link_url, payment_details, expires_at, paid_at, refunded_at, mode, manual_review_required) VALUES ('01950000-0000-7000-8000-000000000502', '2026-12-21 06:00:00+00', '2026-12-21 08:15:00+00', '01950000-0000-7000-8000-000000000402', 'cod', 250000.00, 'VND', 'completed', NULL, NULL, NULL, NULL, NULL, NULL, '2026-12-21 08:15:00+00', NULL, 'DEMO', false);
INSERT INTO public.payment (id, created_at, updated_at, booking_id, payment_method, amount, currency, status, transaction_id, payos_order_code, payment_link_id, payment_link_url, payment_details, expires_at, paid_at, refunded_at, mode, manual_review_required) VALUES ('01950000-0000-7000-8000-000000000503', '2026-12-26 03:11:00+00', '2026-12-26 03:12:00+00', '01950000-0000-7000-8000-000000000403', 'payos', 220000.00, 'VND', 'completed', 'DEMO-TXN-20261226-003', 2612260003, 'demo-link-2612260003', NULL, NULL, NULL, '2026-12-26 03:12:00+00', NULL, 'DEMO', false);
INSERT INTO public.payment (id, created_at, updated_at, booking_id, payment_method, amount, currency, status, transaction_id, payos_order_code, payment_link_id, payment_link_url, payment_details, expires_at, paid_at, refunded_at, mode, manual_review_required) VALUES ('01950000-0000-7000-8000-000000000504', '2026-12-19 01:12:00+00', '2026-12-19 01:14:00+00', '01950000-0000-7000-8000-000000000404', 'payos', 150000.00, 'VND', 'completed', 'DEMO-TXN-20261219-004', 2612190004, 'demo-link-2612190004', NULL, NULL, NULL, '2026-12-19 01:14:00+00', NULL, 'DEMO', false);


--
-- Data for Name: payment_refund; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.payment_refund (id, created_at, updated_at, booking_id, payment_id, requested_by, amount, reason, status, reviewed_by, review_note, reviewed_at, is_real_transfer, due_at, auto_approved) VALUES ('01950000-0000-7000-8000-000000000711', '2026-12-19 03:46:00+00', '2026-12-19 04:30:00+00', '01950000-0000-7000-8000-000000000404', '01950000-0000-7000-8000-000000000504', '01950000-0000-7000-8000-000000000102', 150000.00, 'Hủy đơn do nhà cung cấp gặp sự cố di chuyển không thể thực hiện đúng giờ.', 'approved_simulated', '01950000-0000-7000-8000-000000000101', 'Chấp thuận hoàn tiền 100% theo kết quả xử lý khiếu nại.', '2026-12-19 04:30:00+00', false, '2026-12-21 03:46:00+00', false);


--
-- Data for Name: provider_availability; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da31-7073-ad7c-6119149a196c', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-ae2faff3d17e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-b0846402909c', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-b63b1b4978dd', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-b9ace5017d82', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-bfce73df57ff', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-c169c8163807', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 6, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-d0ed652becee', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-d6fdd8995eab', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-db2c3db67393', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-dd23db7a147a', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-e2bc572e9c7c', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-e4813d2f6a42', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-eae372c54667', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 6, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-fba69fdaf7e1', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23a-ff4578b9ba57', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-03dd6fba23a4', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-042d1b0aa046', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-0aa533bc0f77', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-0d10fb8a3ea0', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-106a75103107', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 6, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-22a7217abfa1', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-242ec920f6e3', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-289f21be1b29', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-2d3bdfec42aa', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-308114f6c69b', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-35516eebd575', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-3afc7c691735', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 6, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-4be92ca671b1', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-4d1a9232a2ff', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-5390a66c8394', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-54f82c1b2ad0', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-59563594a59d', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-5d23b47470c1', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-638c0d88c1d3', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 6, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-70ef2eee1e9c', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-7514aba98c57', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-78868571fbc7', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-7db664e7ee93', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-83ad88dec768', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-85adbd204fa2', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-88410afb6522', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 6, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-9b26b5b500ec', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-9ee802ddd4f9', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-a3f089b8f7bb', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-a5d31324ac28', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-a807d55cf027', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-afd2677b700a', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-b18010d0facd', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 6, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-c03b86446b43', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 0, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-c65b35da6684', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 1, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-cb04cfffb929', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 2, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-cd0c048e011d', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 3, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-d010cdd93b5b', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 4, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-d4ad46faa84e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 5, '08:00:00', '18:00:00', true);
INSERT INTO public.provider_availability (id, created_at, updated_at, provider_id, day_of_week, start_time, end_time, is_active) VALUES ('01a2b39a-da32-70ef-a23b-d89f262d07ea', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 6, '08:00:00', '18:00:00', true);


--
-- Data for Name: provider_document; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.provider_document (id, created_at, updated_at, provider_id, document_type, file_url, status) VALUES ('01950000-0000-7000-8000-000000000311', '2026-11-05 01:30:00+00', '2026-11-05 02:00:00+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 'ID_CARD', 'kyc/sample-approved-minh-cccd.jpg', 'APPROVED');
INSERT INTO public.provider_document (id, created_at, updated_at, provider_id, document_type, file_url, status) VALUES ('01950000-0000-7000-8000-000000000312', '2026-11-05 01:30:00+00', '2026-11-05 02:00:00+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 'CERTIFICATE', 'kyc/sample-approved-dat-cert.jpg', 'APPROVED');
INSERT INTO public.provider_document (id, created_at, updated_at, provider_id, document_type, file_url, status) VALUES ('01950000-0000-7000-8000-000000000313', '2026-12-18 07:30:00+00', '2026-12-18 07:30:00+00', '01950000-0000-7000-8000-000000000301', 'ID_CARD', 'kyc/sample-pending-hieu-cccd.jpg', 'PENDING');
INSERT INTO public.provider_document (id, created_at, updated_at, provider_id, document_type, file_url, status) VALUES ('01950000-0000-7000-8000-000000000314', '2026-12-18 07:30:00+00', '2026-12-18 07:30:00+00', '01950000-0000-7000-8000-000000000301', 'CERTIFICATE', 'kyc/sample-pending-hieu-cert.jpg', 'PENDING');


--
-- Data for Name: provider_profile; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23a-c8475b04fa59', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c59244302a98', 'Lê Văn Minh', 'Kỹ sư nhiệt lạnh Bách Khoa hơn 6 năm kinh nghiệm tại Quận 9, chuyên điều hòa Daikin, Panasonic, Mitsubishi...', 6, '0981111001', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, true);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23a-f06566a51b15', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-ec7bb8906ee0', 'Nguyễn Tiến Đạt', 'Thợ điện nước tay nghề cao 8 năm tại các khu dân cư và chung cư Quận 9, TP. Thủ Đức.', 8, '0981111002', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, true);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23b-1ab5fec03046', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-16d2c66f249f', 'Trần Hoàng Sơn', 'Chuyên mở khóa, thay khóa cửa cuốn, vân tay, thẻ từ thông minh nhanh chóng 24/7 tại Quận 9.', 5, '0981111003', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, true);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23b-434c5a69cc23', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-3f145bb07441', 'Hoàng Thị Mai', 'Chuyên nghiệp, cẩn thận, trung thực. Đã phục vụ hơn 500 hộ gia đình tại Quận 9 & TP. Thủ Đức.', 4, '0981111005', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, true);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23b-6be587def22a', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-66679d28f26a', 'Phạm Văn Hùng', 'Đội trưởng thông tắc công nghệ lò xo không đục phá tại Quận 9, xử lý triệt để mùi hôi bảo hành dài hạn.', 7, '0981111004', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, true);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23b-92ca2afbb78e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-8cb1ebc322e4', 'Đặng Tuấn Kiệt', 'Chuyên gia chống thấm sân thượng, tường ẩm mốc và sơn sửa nhà ở trọn gói khu vực Quận 9, TP. Thủ Đức.', 7, '0981111007', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, true);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23b-b8fdfb5445a7', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b4194f7e9e5f', 'Bùi Thanh Lâm', 'Thợ mộc đóng sửa tủ bếp, giường tủ gỗ công nghiệp & tự nhiên, thay phụ kiện bản lề giảm chấn tại Quận 9.', 6, '0981111008', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, true);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01a2b39a-da32-70ef-a23b-e285973ac1e9', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-de7c1f2ffd26', 'Vũ Đức Thắng', 'Thợ sửa máy giặt, tủ lạnh, lò vi sóng các hãng LG, Electrolux, Bosch tại Vinhomes Grand Park, Quận 9.', 9, '0981111006', 'APPROVED', '2026-12-26 18:26:43.023201+00', NULL, false);
INSERT INTO public.provider_profile (id, created_at, updated_at, user_id, display_name, bio, experience_years, phone, verification_status, approved_at, rejection_reason, is_online) VALUES ('01950000-0000-7000-8000-000000000301', '2026-12-18 07:30:00+00', '2026-12-18 07:30:00+00', '01950000-0000-7000-8000-000000000104', 'Trần Minh Hiếu', 'Kỹ thuật viên sửa máy lọc nước, bình nóng lạnh và máy giặt dân dụng khu vực Phước Bình, Quận 9.', 3, '0981111009', 'PENDING', NULL, NULL, false);


--
-- Data for Name: provider_service_area; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23a-cdeabb7326c3', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 'Trạm Hiệp Phú - Lê Văn Việt, Quận 9', 10.8456000, 106.7719000, 15.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23a-f66bcb413e5b', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', 'Trạm Tăng Nhơn Phú A - Man Thiện, Quận 9', 10.8485000, 106.7843000, 15.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23b-1d80ec9f16dc', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 'Trạm Phước Long B - Đỗ Xuân Hợp, Quận 9', 10.8235000, 106.7758000, 15.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23b-472a0b5c6382', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', 'Trạm Tăng Nhơn Phú B - Dương Đình Hội, Quận 9', 10.8268000, 106.7888000, 15.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23b-6f5a53a23825', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', 'Trạm Long Thạnh Mỹ - Khu Công Nghệ Cao, Quận 9', 10.8548000, 106.8091000, 15.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23b-962850a5ca44', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', 'Trạm Tân Phú - Suối Tiên, Quận 9', 10.8660000, 106.8025000, 15.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23b-bfff2fa8bd24', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 'Trạm Phú Hữu - Liên Phường, Quận 9', 10.8065000, 106.7920000, 15.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01a2b39a-da32-70ef-a23b-e7fdd24c5b53', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', 'Trạm Long Bình - Vinhomes Grand Park, Quận 9', 10.8420000, 106.8358000, 18.00, true);
INSERT INTO public.provider_service_area (id, created_at, updated_at, provider_id, area_name, center_latitude, center_longitude, radius_km, is_active) VALUES ('01950000-0000-7000-8000-000000000302', '2026-12-18 07:30:00+00', '2026-12-18 07:30:00+00', '01950000-0000-7000-8000-000000000301', 'Trạm Phước Bình - Đại lộ 2, Quận 9', 10.8195000, 106.7712000, 10.00, true);


--
-- Data for Name: provider_settlement; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.provider_settlement (id, created_at, updated_at, booking_id, provider_id, payment_id, amount, status, recorded_by, is_simulated, gross_amount, commission_rate, commission_amount, net_amount) VALUES ('01950000-0000-7000-8000-000000000511', '2026-12-20 04:00:00+00', '2026-12-20 04:00:00+00', '01950000-0000-7000-8000-000000000401', '01a2b39a-da32-70ef-a23a-f06566a51b15', '01950000-0000-7000-8000-000000000501', 162000.00, 'recorded_simulated', '01950000-0000-7000-8000-000000000101', true, 180000.00, 10.00, 18000.00, 162000.00);


--
-- Data for Name: provider_time_off; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.provider_time_off (id, created_at, updated_at, provider_id, start_at, end_at, reason) VALUES ('01950000-0000-7000-8000-000000000331', '2026-12-20 01:00:00+00', '2026-12-20 01:00:00+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', '2027-01-01 01:00:00+00', '2027-01-01 11:00:00+00', 'Nghỉ Tết Dương lịch');


--
-- Data for Name: provider_wallet; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23b-1ab5fec03046', 0, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23b-434c5a69cc23', 0, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23b-6be587def22a', 0, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23b-92ca2afbb78e', 0, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23b-b8fdfb5445a7', 0, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23b-e285973ac1e9', 0, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01950000-0000-7000-8000-000000000301', 0, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23a-f06566a51b15', 162000, 0, 0, 0);
INSERT INTO public.provider_wallet (provider_id, balance, held, debt, reserved) VALUES ('01a2b39a-da32-70ef-a23a-c8475b04fa59', 0, 0, 15000, 0);


--
-- Data for Name: report; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.report (id, created_at, updated_at, reporter_id, booking_id, reported_provider_id, reason, description, status, resolved_by, resolution_note, resolved_at, due_at) VALUES ('01950000-0000-7000-8000-000000000701', '2026-12-19 03:45:00+00', '2026-12-19 04:30:00+00', '01950000-0000-7000-8000-000000000102', '01950000-0000-7000-8000-000000000404', '01a2b39a-da32-70ef-a23b-1ab5fec03046', 'Thợ đến trễ quá giờ hẹn chưa bắt đầu công việc', 'Quá 10h30 thợ báo hỏng xe giữa đường nên tôi đề nghị hủy đơn và hoàn lại khoản đã thanh toán online.', 'RESOLVED', '01950000-0000-7000-8000-000000000101', 'Đã xác nhận với cả hai bên, đóng đơn và duyệt hoàn toàn bộ 150.000đ cho khách.', '2026-12-19 04:30:00+00', '2026-12-21 03:45:00+00');


--
-- Data for Name: review; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.review (id, created_at, updated_at, booking_id, rating, price_matched, comment) VALUES ('01950000-0000-7000-8000-000000000521', '2026-12-20 03:20:00+00', '2026-12-20 03:20:00+00', '01950000-0000-7000-8000-000000000401', 5, true, 'Anh Đạt đến đúng giờ hẹn, xử lý gọn gàng rò rỉ nước, báo trước vật tư dây cấp rõ ràng đúng giá niêm yết.');
INSERT INTO public.review (id, created_at, updated_at, booking_id, rating, price_matched, comment) VALUES ('01950000-0000-7000-8000-000000000522', '2026-12-21 08:30:00+00', '2026-12-21 08:30:00+00', '01950000-0000-7000-8000-000000000402', 5, true, 'Vệ sinh điều hòa rất kỹ, che chắn sạch sẽ, làm xong máy mát sâu ngay.');


--
-- Data for Name: service; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23b-e856fcd6fa0d', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', '01a2b39a-da30-72d1-8fb5-9e965b91255c', 'Bảo dưỡng & Vệ sinh điều hòa treo tường', 'Vệ sinh chuyên sâu dàn nóng, dàn lạnh bằng máy bơm áp lực cao, kiểm tra áp suất gas và bổ sung ga R32/R410A miễn phí.', 250000.00, 'FIXED', 60, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23b-eedbf5de51a6', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-c8475b04fa59', '01a2b39a-da30-72d1-8fb5-9e965b91255c', 'Nạp gas & Khắc phục xì gas điều hòa Inverter', 'Kiểm tra dò rỉ đường ống đồng, hàn ống và hút chân không, nạp đầy đủ gas chuẩn hãng bảo hành 6 tháng.', 450000.00, 'FROM', 90, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23b-f165086111da', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', '01a2b39a-da31-7073-ad7b-d8700156789e', 'Sửa chữa chập điện & Thay aptomat tại nhà', 'Xử lý triệt để sự cố mất điện cục bộ, nhảy át liên tục, rò rỉ điện âm tường bằng thiết bị đo chuyên dụng an toàn tuyệt đối.', 200000.00, 'FIXED', 45, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23b-f72db57445ca', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23a-f06566a51b15', '01a2b39a-da31-7073-ad7b-d8700156789e', 'Sửa đường ống nước rò rỉ & Thay vòi sen cao cấp', 'Dò tìm điểm rò rỉ nước ngầm, thay thế phụ kiện đường ống PPR, PVC, lắp đặt thiết bị vệ sinh thẩm mỹ và bền đẹp.', 180000.00, 'FIXED', 60, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23b-fab718c19494', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-1ab5fec03046', '01a2b39a-da31-7073-ad7b-dddab205629a', 'Mở khóa cửa tay gạt & Đánh chìa khóa cơ tại chỗ', 'Mở khóa nhanh không hỏng ổ, sửa kẹt chìa, thay ruột khóa mới bảo mật cao trong 15 phút.', 150000.00, 'FIXED', 30, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23b-ffea2d628a00', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-6be587def22a', '01a2b39a-da31-7073-ad7b-e28166376897', 'Thông tắc bồn cầu & Đường ống cống bằng máy lò xo', 'Sử dụng máy thông lò xo công nghiệp không đục phá, loại bỏ hoàn toàn cặn dầu mỡ và rác thải, khử mùi hôi hiệu quả.', 350000.00, 'FIXED', 60, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23c-03d46956b761', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-434c5a69cc23', '01a2b39a-da31-7073-ad7b-e71d649ce3e0', 'Dọn dẹp vệ sinh nhà ở chuyên sâu theo giờ', 'Lau dọn sàn nhà, hút bụi thảm, làm sạch bếp, toilet bằng dung dịch sinh học an toàn cho trẻ nhỏ và thú cưng.', 160000.00, 'HOURLY', 120, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23c-069a08776c15', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-e285973ac1e9', '01a2b39a-da31-7073-ad7b-eab18da73a74', 'Sửa máy giặt lồng ngang không vắt & Kêu to', 'Kiểm tra motor Inverter, thay thế dây curoa, bạc đạn, thụt giảm xóc chuẩn hãng, chạy thử êm ái trước khi bàn giao.', 550000.00, 'FROM', 90, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23c-09354180ad8e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-92ca2afbb78e', '01a2b39a-da31-7073-ad7b-eea76c7bf4da', 'Chống thấm sân thượng, tường nhà & Sơn dặm vá thẩm mỹ', 'Xử lý triệt để vết nứt chân chim, chống thấm ngược bằng vật liệu Sika/Kova chuẩn hãng, sơn phủ 2 lớp bền màu.', 350000.00, 'FROM', 120, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01a2b39a-da32-70ef-a23c-0cf00e36e8e2', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da32-70ef-a23b-b8fdfb5445a7', '01a2b39a-da31-7073-ad7b-f050a0cf2bd3', 'Sửa chữa tủ bếp, giường gỗ & Thay bản lề, ray trượt tại nhà', 'Khắc phục xệ cánh tủ bếp, thay bản lề giảm chấn inox 304, ray trượt ngăn kéo và gia cố khung giường chắc chắn.', 220000.00, 'FIXED', 60, 'ACTIVE');
INSERT INTO public.service (id, created_at, updated_at, provider_id, category_id, title, description, base_price, price_unit, duration_minutes, status) VALUES ('01950000-0000-7000-8000-000000000321', '2026-12-18 07:30:00+00', '2026-12-18 07:30:00+00', '01950000-0000-7000-8000-000000000301', '01a2b39a-da31-7073-ad7b-eab18da73a74', 'Thay lõi & Bảo dưỡng máy lọc nước RO tại nhà', 'Kiểm tra chỉ số TDS, vệ sinh cốc lọc và thay bộ lõi lọc thô 1-2-3 chính hãng.', 180000.00, 'FIXED', 60, 'PENDING');


--
-- Data for Name: service_category; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da30-72d1-8fb5-9e965b91255c', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Sửa điện lạnh', 'sua-dien-lanh', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-d8700156789e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Sửa điện nước', 'sua-dien-nuoc', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-dddab205629a', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Sửa khóa & Cửa cuốn', 'sua-khoa-cua-cuon', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-e28166376897', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Thông tắc vệ sinh', 'thong-tac-ve-sinh', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-e71d649ce3e0', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Vệ sinh nhà cửa', 've-sinh-nha-cua', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-eab18da73a74', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Thiết bị gia dụng', 'thiet-bi-gia-dung', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-eea76c7bf4da', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Sơn sửa & Chống thấm', 'son-sua-chong-tham', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-f050a0cf2bd3', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', NULL, 'Đồ gỗ & Nội thất', 'do-go-noi-that', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-f7adf0643ea8', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da30-72d1-8fb5-9e965b91255c', 'Vệ sinh điều hòa', 've-sinh-dieu-hoa', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-f9291b5f3566', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da30-72d1-8fb5-9e965b91255c', 'Nạp gas điều hòa', 'nap-gas-dieu-hoa', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7b-ff19fec40913', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da30-72d1-8fb5-9e965b91255c', 'Lắp đặt & Tháo dỡ điều hòa', 'lap-dat-thao-do-dieu-hoa', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-02071aa23f6d', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da30-72d1-8fb5-9e965b91255c', 'Sửa tủ lạnh & Tủ đông', 'sua-tu-lanh-tu-dong', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-04553eea526e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-d8700156789e', 'Sửa chập điện & Aptomat', 'sua-chap-dien-aptomat', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-0bad1618f074', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-d8700156789e', 'Lắp đặt đèn & Ổ cắm', 'lap-dat-den-o-cam', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-0f80b55903fd', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-d8700156789e', 'Sửa ống nước rò rỉ', 'sua-ong-nuoc-ro-ri', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-13731fdbf02b', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-d8700156789e', 'Lắp máy bơm & Bình nóng lạnh', 'lap-may-bom-binh-nong-lanh', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-14404a9c8150', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-dddab205629a', 'Mở khóa & Làm chìa', 'mo-khoa-lam-chia', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-18acdf860905', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-dddab205629a', 'Lắp khóa vân tay, thẻ từ', 'lap-khoa-van-tay-the-tu', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-1ecb348d9268', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-dddab205629a', 'Sửa cửa cuốn & Motor', 'sua-cua-cuon-motor', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-20d894e0b778', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-e28166376897', 'Thông tắc bồn cầu', 'thong-tac-bon-cau', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-271e454b669e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-e28166376897', 'Thông tắc cống & Thoát sàn', 'thong-tac-cong-thoat-san', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-2b228bb2ac86', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-e28166376897', 'Hút hầm cầu', 'hut-ham-cau', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-2cdadf921021', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-e71d649ce3e0', 'Dọn nhà theo giờ', 'don-nha-theo-gio', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-33ac6e363760', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-e71d649ce3e0', 'Tổng vệ sinh sau xây dựng', 'tong-ve-sinh-sau-xay-dung', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-35fdc6775d60', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-e71d649ce3e0', 'Giặt sofa, nệm & Thảm', 'giat-sofa-nem-tham', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-39122af12d7e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-eab18da73a74', 'Sửa máy giặt', 'sua-may-giat', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-3f89b0f5f9d4', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-eab18da73a74', 'Sửa lò vi sóng & Bếp từ', 'sua-lo-vi-song-bep-tu', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-4304e8bc6cd8', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-eab18da73a74', 'Sửa máy lọc nước', 'sua-may-loc-nuoc', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-44fa31aed041', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-eab18da73a74', 'Sửa tivi', 'sua-tivi', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-484db8f5cf5a', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-eea76c7bf4da', 'Sơn nhà trong & Ngoài', 'son-nha', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-4d209c7dc09d', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-eea76c7bf4da', 'Chống thấm sân thượng & Mái', 'chong-tham-san-thuong-mai', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-5327014e8278', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-eea76c7bf4da', 'Chống thấm tường & Nhà vệ sinh', 'chong-tham-tuong-nha-ve-sinh', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-56e625a9e05e', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-f050a0cf2bd3', 'Sửa tủ bếp & Tủ quần áo', 'sua-tu-bep-tu-quan-ao', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-58a08dc2d730', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-f050a0cf2bd3', 'Lắp ráp nội thất', 'lap-rap-noi-that', true);
INSERT INTO public.service_category (id, created_at, updated_at, parent_id, name, slug, is_active) VALUES ('01a2b39a-da31-7073-ad7c-5f7433604110', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', '01a2b39a-da31-7073-ad7b-f050a0cf2bd3', 'Sửa bàn ghế & Giường gỗ', 'sua-ban-ghe-giuong-go', true);


--
-- Data for Name: session; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: user; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23a-c59244302a98', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Lê Văn Minh', 'minh.dienlanh@servigo.vn', true, 'https://images.unsplash.com/photo-1540569014015-19a7be504e3a?w=400&q=80', 'provider', '0981111001', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23a-ec7bb8906ee0', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Nguyễn Tiến Đạt', 'dat.diennuoc@servigo.vn', true, 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&q=80', 'provider', '0981111002', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23b-16d2c66f249f', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Trần Hoàng Sơn', 'son.khoacuon@servigo.vn', true, 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=400&q=80', 'provider', '0981111003', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23b-3f145bb07441', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Hoàng Thị Mai', 'mai.vesinh@servigo.vn', true, 'https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=400&q=80', 'provider', '0981111005', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23b-66679d28f26a', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Phạm Văn Hùng', 'hung.thongtac@servigo.vn', true, 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=400&q=80', 'provider', '0981111004', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23b-8cb1ebc322e4', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Đặng Tuấn Kiệt', 'kiet.sonsua@servigo.vn', true, 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&q=80', 'provider', '0981111007', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23b-b4194f7e9e5f', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Bùi Thanh Lâm', 'lam.noithat@servigo.vn', true, 'https://images.unsplash.com/photo-1522075469751-3a6694fb2f61?w=400&q=80', 'provider', '0981111008', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01a2b39a-da32-70ef-a23b-de7c1f2ffd26', '2026-12-26 18:26:43.023201+00', '2026-12-26 18:26:43.023201+00', 'Vũ Đức Thắng', 'thang.giadung@servigo.vn', true, 'https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=400&q=80', 'provider', '0981111006', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01950000-0000-7000-8000-000000000101', '2026-11-01 01:00:00+00', '2026-11-01 01:00:00+00', 'Quản trị viên Servigo', 'admin@servigo.vn', true, NULL, 'admin', '0900000001', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01950000-0000-7000-8000-000000000102', '2026-11-02 02:00:00+00', '2026-11-02 02:00:00+00', 'Nguyễn Văn Khách', 'customer@servigo.vn', true, NULL, 'customer', '0901234567', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01950000-0000-7000-8000-000000000103', '2026-11-05 03:15:00+00', '2026-11-05 03:15:00+00', 'Nguyễn Thị Ngọc Lan', 'lan.nguyen@servigo.vn', true, NULL, 'customer', '0909888777', NULL, NULL, NULL, false);
INSERT INTO public."user" (id, created_at, updated_at, name, email, email_verified, image, role, phone, birthday, gender, deleted_at, is_anonymous) VALUES ('01950000-0000-7000-8000-000000000104', '2026-12-18 07:20:00+00', '2026-12-18 07:20:00+00', 'Trần Minh Hiếu', 'hieu.kyc@servigo.vn', true, NULL, 'customer', '0981111009', NULL, NULL, NULL, false);


--
-- Data for Name: verification; Type: TABLE DATA; Schema: public; Owner: -
--



--
-- Data for Name: wallet_cod; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.wallet_cod (booking_id, provider_id, cash, credit, outstanding, state, charged_at) VALUES ('01950000-0000-7000-8000-000000000402', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 0, 25000, 15000, 'charged', '2026-12-21 08:10:00+00');


--
-- Data for Name: wallet_entry; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.wallet_entry (id, provider_id, booking_id, kind, amount, cod_collected, before_state, after_state, request_id, created_at) OVERRIDING SYSTEM VALUE VALUES (1, '01a2b39a-da32-70ef-a23a-f06566a51b15', '01950000-0000-7000-8000-000000000401', 'settlement', 162000, 0, '{"debt": 0, "held": 0, "balance": 0, "reserved": 0}', '{"debt": 0, "held": 0, "balance": 162000, "reserved": 0}', NULL, '2026-12-20 04:00:00+00');
INSERT INTO public.wallet_entry (id, provider_id, booking_id, kind, amount, cod_collected, before_state, after_state, request_id, created_at) OVERRIDING SYSTEM VALUE VALUES (2, '01a2b39a-da32-70ef-a23a-c8475b04fa59', '01950000-0000-7000-8000-000000000402', 'hold', 25000, 0, '{"debt": 0, "held": 0, "balance": 0, "reserved": 0}', '{"debt": 0, "held": 0, "balance": 0, "reserved": 25000}', NULL, '2026-12-21 06:08:00+00');
INSERT INTO public.wallet_entry (id, provider_id, booking_id, kind, amount, cod_collected, before_state, after_state, request_id, created_at) OVERRIDING SYSTEM VALUE VALUES (3, '01a2b39a-da32-70ef-a23a-c8475b04fa59', '01950000-0000-7000-8000-000000000402', 'charge', 25000, 0, '{"debt": 0, "held": 0, "balance": 0, "reserved": 25000}', '{"debt": 25000, "held": 0, "balance": 0, "reserved": 0}', NULL, '2026-12-21 08:10:00+00');
INSERT INTO public.wallet_entry (id, provider_id, booking_id, kind, amount, cod_collected, before_state, after_state, request_id, created_at) OVERRIDING SYSTEM VALUE VALUES (4, '01a2b39a-da32-70ef-a23a-c8475b04fa59', '01950000-0000-7000-8000-000000000402', 'repayment', 10000, 10000, '{"debt": 25000, "held": 0, "balance": 0, "reserved": 0}', '{"debt": 15000, "held": 0, "balance": 0, "reserved": 0}', NULL, '2026-12-22 02:02:00+00');


--
-- Data for Name: wallet_repayment; Type: TABLE DATA; Schema: public; Owner: -
--

INSERT INTO public.wallet_repayment (id, provider_id, amount, mode, order_code, link_id, checkout_url, expires_at, status, applied, received, created_at) VALUES ('01950000-0000-7000-8000-000000000531', '01a2b39a-da32-70ef-a23a-c8475b04fa59', 10000, 'DEMO', 2612220001, 'demo-repay-2612220001', NULL, '2026-12-22 02:15:00+00', 'paid', 10000, 10000, '2026-12-22 02:00:00+00');


--
-- Name: migrations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.migrations_id_seq', 20, true);


--
-- Name: wallet_entry_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.wallet_entry_id_seq', 4, true);


--
-- Name: account PK_54115ee388cdb6d86bb4bf5b2ea; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT "PK_54115ee388cdb6d86bb4bf5b2ea" PRIMARY KEY (id);


--
-- Name: migrations PK_8c82d7f526340ab734260ea46be; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.migrations
    ADD CONSTRAINT "PK_8c82d7f526340ab734260ea46be" PRIMARY KEY (id);


--
-- Name: provider_availability PK_b71cd0a5d4be0a7c6851c51a7b3; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_availability
    ADD CONSTRAINT "PK_b71cd0a5d4be0a7c6851c51a7b3" PRIMARY KEY (id);


--
-- Name: booking PK_booking; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT "PK_booking" PRIMARY KEY (id);


--
-- Name: booking_status_history PK_booking_status_history; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_status_history
    ADD CONSTRAINT "PK_booking_status_history" PRIMARY KEY (id);


--
-- Name: user PK_cace4a159ff9f2512dd42373760; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "PK_cace4a159ff9f2512dd42373760" PRIMARY KEY (id);


--
-- Name: commission_policy PK_commission_policy; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.commission_policy
    ADD CONSTRAINT "PK_commission_policy" PRIMARY KEY (id);


--
-- Name: conversation PK_conversation; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation
    ADD CONSTRAINT "PK_conversation" PRIMARY KEY (id);


--
-- Name: conversation_participant PK_conversation_participant; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation_participant
    ADD CONSTRAINT "PK_conversation_participant" PRIMARY KEY (id);


--
-- Name: address PK_d92de1f82754668b5f5f5dd4fd5; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.address
    ADD CONSTRAINT "PK_d92de1f82754668b5f5f5dd4fd5" PRIMARY KEY (id);


--
-- Name: session PK_f55da76ac1c3ac420f444d2ff11; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT "PK_f55da76ac1c3ac420f444d2ff11" PRIMARY KEY (id);


--
-- Name: verification PK_f7e3a90ca384e71d6e2e93bb340; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.verification
    ADD CONSTRAINT "PK_f7e3a90ca384e71d6e2e93bb340" PRIMARY KEY (id);


--
-- Name: provider_time_off PK_fabceb5782b8e7526293438750e; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_time_off
    ADD CONSTRAINT "PK_fabceb5782b8e7526293438750e" PRIMARY KEY (id);


--
-- Name: message PK_message; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message
    ADD CONSTRAINT "PK_message" PRIMARY KEY (id);


--
-- Name: notification PK_notification; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT "PK_notification" PRIMARY KEY (id);


--
-- Name: payment PK_payment; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT "PK_payment" PRIMARY KEY (id);


--
-- Name: payment_refund PK_payment_refund; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_refund
    ADD CONSTRAINT "PK_payment_refund" PRIMARY KEY (id);


--
-- Name: provider_document PK_provider_document; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_document
    ADD CONSTRAINT "PK_provider_document" PRIMARY KEY (id);


--
-- Name: provider_profile PK_provider_profile; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_profile
    ADD CONSTRAINT "PK_provider_profile" PRIMARY KEY (id);


--
-- Name: provider_service_area PK_provider_service_area; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_service_area
    ADD CONSTRAINT "PK_provider_service_area" PRIMARY KEY (id);


--
-- Name: provider_settlement PK_provider_settlement; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_settlement
    ADD CONSTRAINT "PK_provider_settlement" PRIMARY KEY (id);


--
-- Name: report PK_report; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report
    ADD CONSTRAINT "PK_report" PRIMARY KEY (id);


--
-- Name: review PK_review; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review
    ADD CONSTRAINT "PK_review" PRIMARY KEY (id);


--
-- Name: service PK_service; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service
    ADD CONSTRAINT "PK_service" PRIMARY KEY (id);


--
-- Name: service_category PK_service_category; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_category
    ADD CONSTRAINT "PK_service_category" PRIMARY KEY (id);


--
-- Name: session UQ_232f8e85d7633bd6ddfad421696; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT "UQ_232f8e85d7633bd6ddfad421696" UNIQUE (token);


--
-- Name: booking UQ_booking_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT "UQ_booking_code" UNIQUE (booking_code);


--
-- Name: conversation UQ_conversation_booking_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation
    ADD CONSTRAINT "UQ_conversation_booking_id" UNIQUE (booking_id);


--
-- Name: user UQ_e12875dfb3b1d92d7d7c5377e22; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public."user"
    ADD CONSTRAINT "UQ_e12875dfb3b1d92d7d7c5377e22" UNIQUE (email);


--
-- Name: provider_profile UQ_provider_profile_user_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_profile
    ADD CONSTRAINT "UQ_provider_profile_user_id" UNIQUE (user_id);


--
-- Name: review UQ_review_booking; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review
    ADD CONSTRAINT "UQ_review_booking" UNIQUE (booking_id);


--
-- Name: service_category UQ_service_category_slug; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_category
    ADD CONSTRAINT "UQ_service_category_slug" UNIQUE (slug);


--
-- Name: booking_case booking_case_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_case
    ADD CONSTRAINT booking_case_pkey PRIMARY KEY (id);


--
-- Name: booking_inspection_revision booking_inspection_revision_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_inspection_revision
    ADD CONSTRAINT booking_inspection_revision_pkey PRIMARY KEY (booking_id, revision);


--
-- Name: booking excl_booking_provider_slot_active; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT excl_booking_provider_slot_active EXCLUDE USING gist (provider_id WITH =, tstzrange(scheduled_start_at, scheduled_end_at, '[)'::text) WITH &&) WHERE ((status = ANY (ARRAY['PENDING'::public.booking_status, 'CONFIRMED'::public.booking_status, 'IN_PROGRESS'::public.booking_status])));


--
-- Name: lifecycle_notice lifecycle_notice_event_key_user_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lifecycle_notice
    ADD CONSTRAINT lifecycle_notice_event_key_user_id_key UNIQUE (event_key, user_id);


--
-- Name: lifecycle_notice lifecycle_notice_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lifecycle_notice
    ADD CONSTRAINT lifecycle_notice_pkey PRIMARY KEY (id);


--
-- Name: provider_wallet provider_wallet_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_wallet
    ADD CONSTRAINT provider_wallet_pkey PRIMARY KEY (provider_id);


--
-- Name: payment uq_payment_link_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT uq_payment_link_id UNIQUE (payment_link_id);


--
-- Name: payment uq_payment_payos_order_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT uq_payment_payos_order_code UNIQUE (payos_order_code);


--
-- Name: payment uq_payment_transaction_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT uq_payment_transaction_id UNIQUE (transaction_id);


--
-- Name: provider_settlement uq_provider_settlement_booking; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_settlement
    ADD CONSTRAINT uq_provider_settlement_booking UNIQUE (booking_id);


--
-- Name: service uq_service_provider_id; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service
    ADD CONSTRAINT uq_service_provider_id UNIQUE (provider_id, id);


--
-- Name: wallet_cod wallet_cod_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_cod
    ADD CONSTRAINT wallet_cod_pkey PRIMARY KEY (booking_id);


--
-- Name: wallet_entry wallet_entry_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_entry
    ADD CONSTRAINT wallet_entry_pkey PRIMARY KEY (id);


--
-- Name: wallet_entry wallet_entry_provider_id_request_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_entry
    ADD CONSTRAINT wallet_entry_provider_id_request_id_key UNIQUE (provider_id, request_id);


--
-- Name: wallet_repayment wallet_repayment_link_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_repayment
    ADD CONSTRAINT wallet_repayment_link_id_key UNIQUE (link_id);


--
-- Name: wallet_repayment wallet_repayment_order_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_repayment
    ADD CONSTRAINT wallet_repayment_order_code_key UNIQUE (order_code);


--
-- Name: wallet_repayment wallet_repayment_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_repayment
    ADD CONSTRAINT wallet_repayment_pkey PRIMARY KEY (id);


--
-- Name: IDX_30e98e8746699fb9af235410af; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_30e98e8746699fb9af235410af" ON public.session USING btree (user_id);


--
-- Name: IDX_4c4acfbdf57f81c65a880439e3; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX "IDX_4c4acfbdf57f81c65a880439e3" ON public.account USING btree (provider_id, account_id);


--
-- Name: IDX_efef1e5fdbe318a379c06678c5; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX "IDX_efef1e5fdbe318a379c06678c5" ON public.account USING btree (user_id);


--
-- Name: idx_address_user_list; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_address_user_list ON public.address USING btree (user_id);


--
-- Name: idx_availability_provider_day; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_availability_provider_day ON public.provider_availability USING btree (provider_id, day_of_week, start_time);


--
-- Name: idx_booking_accept_deadline; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_accept_deadline ON public.booking USING btree (accept_deadline_at) WHERE (status = 'PENDING'::public.booking_status);


--
-- Name: idx_booking_address; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_address ON public.booking USING btree (address_id);


--
-- Name: idx_booking_case_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_case_booking ON public.booking_case USING btree (booking_id);


--
-- Name: idx_booking_case_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_case_due ON public.booking_case USING btree (due_at) WHERE ((status)::text = 'OPEN'::text);


--
-- Name: idx_booking_customer_recent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_customer_recent ON public.booking USING btree (customer_id, created_at DESC);


--
-- Name: idx_booking_provider_open; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_provider_open ON public.booking USING btree (provider_id, scheduled_start_at, id) WHERE (status = ANY (ARRAY['PENDING'::public.booking_status, 'CONFIRMED'::public.booking_status, 'IN_PROGRESS'::public.booking_status]));


--
-- Name: idx_booking_provider_recent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_provider_recent ON public.booking USING btree (provider_id, created_at DESC);


--
-- Name: idx_booking_provider_schedule; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_provider_schedule ON public.booking USING btree (provider_id, scheduled_start_at);


--
-- Name: idx_booking_service; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_service ON public.booking USING btree (service_id);


--
-- Name: idx_booking_settlement_due; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_settlement_due ON public.booking USING btree (settlement_due_at) WHERE (status = 'COMPLETED'::public.booking_status);


--
-- Name: idx_booking_start_deadline; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_start_deadline ON public.booking USING btree (start_deadline_at) WHERE (status = 'CONFIRMED'::public.booking_status);


--
-- Name: idx_booking_status_timeline; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_status_timeline ON public.booking_status_history USING btree (booking_id, created_at);


--
-- Name: idx_booking_work_deadline; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_booking_work_deadline ON public.booking USING btree (evidence_deadline_at, acceptance_deadline_at) WHERE (status = 'IN_PROGRESS'::public.booking_status);


--
-- Name: idx_commission_policy_effective; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_commission_policy_effective ON public.commission_policy USING btree (effective_at, published_at);


--
-- Name: idx_lifecycle_notice_unsent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lifecycle_notice_unsent ON public.lifecycle_notice USING btree (created_at) WHERE (sent_at IS NULL);


--
-- Name: idx_message_conversation_cursor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_message_conversation_cursor ON public.message USING btree (conversation_id, created_at, id);


--
-- Name: idx_notification_unread_feed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notification_unread_feed ON public.notification USING btree (user_id, created_at DESC, id) WHERE (read_at IS NULL);


--
-- Name: idx_notification_user_feed; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notification_user_feed ON public.notification USING btree (user_id, created_at DESC, id);


--
-- Name: idx_participant_user_conversation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_participant_user_conversation ON public.conversation_participant USING btree (user_id, conversation_id);


--
-- Name: idx_payment_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_booking ON public.payment USING btree (booking_id, created_at);


--
-- Name: idx_payment_refund_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_refund_booking ON public.payment_refund USING btree (booking_id, created_at);


--
-- Name: idx_payment_refund_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_refund_status ON public.payment_refund USING btree (status, created_at);


--
-- Name: idx_payment_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payment_status ON public.payment USING btree (status, created_at);


--
-- Name: idx_provider_document_list; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_provider_document_list ON public.provider_document USING btree (provider_id);


--
-- Name: idx_provider_review_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_provider_review_queue ON public.provider_profile USING btree (verification_status, created_at);


--
-- Name: idx_provider_settlement_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_provider_settlement_provider ON public.provider_settlement USING btree (provider_id, created_at);


--
-- Name: idx_report_admin_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_admin_queue ON public.report USING btree (status);


--
-- Name: idx_report_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_booking ON public.report USING btree (booking_id);


--
-- Name: idx_report_open_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_open_queue ON public.report USING btree (created_at, id) WHERE (status = ANY (ARRAY['OPEN'::public.report_status, 'REVIEWING'::public.report_status]));


--
-- Name: idx_report_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_provider ON public.report USING btree (reported_provider_id);


--
-- Name: idx_report_reporter_recent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_reporter_recent ON public.report USING btree (reporter_id, created_at);


--
-- Name: idx_review_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_review_created_at ON public.review USING btree (created_at DESC);


--
-- Name: idx_service_area_provider_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_service_area_provider_active ON public.provider_service_area USING btree (provider_id, is_active);


--
-- Name: idx_service_category_parent_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_service_category_parent_id ON public.service_category USING btree (parent_id);


--
-- Name: idx_service_category_status_date; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_service_category_status_date ON public.service USING btree (category_id, status, created_at);


--
-- Name: idx_service_provider_list; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_service_provider_list ON public.service USING btree (provider_id);


--
-- Name: idx_session_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_session_expires ON public.session USING btree (expires_at);


--
-- Name: idx_time_off_provider_start; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_time_off_provider_start ON public.provider_time_off USING btree (provider_id, start_at);


--
-- Name: idx_verification_expires; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verification_expires ON public.verification USING btree (expires_at);


--
-- Name: idx_verification_identifier; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_verification_identifier ON public.verification USING btree (identifier);


--
-- Name: uq_address_default_active; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_address_default_active ON public.address USING btree (user_id) WHERE ((is_default = true) AND (deleted_at IS NULL));


--
-- Name: uq_booking_case_open; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_booking_case_open ON public.booking_case USING btree (booking_id, code) WHERE ((status)::text = 'OPEN'::text);


--
-- Name: uq_conversation_participant; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_conversation_participant ON public.conversation_participant USING btree (conversation_id, user_id);


--
-- Name: uq_payment_booking_completed; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_payment_booking_completed ON public.payment USING btree (booking_id) WHERE ((status = 'completed'::public.payment_status_detail_enum) AND (manual_review_required = false));


--
-- Name: uq_payment_refund_approved_payment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_payment_refund_approved_payment ON public.payment_refund USING btree (payment_id) WHERE (status = 'approved_simulated'::public.refund_request_status_enum);


--
-- Name: uq_payment_refund_open_booking; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_payment_refund_open_booking ON public.payment_refund USING btree (booking_id) WHERE (status = 'requested'::public.refund_request_status_enum);


--
-- Name: wallet_cod_provider; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wallet_cod_provider ON public.wallet_cod USING btree (provider_id, state, charged_at);


--
-- Name: wallet_history; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX wallet_history ON public.wallet_entry USING btree (provider_id, id DESC);


--
-- Name: wallet_pending; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX wallet_pending ON public.wallet_repayment USING btree (provider_id) WHERE (status = 'pending'::text);


--
-- Name: wallet_single_event; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX wallet_single_event ON public.wallet_entry USING btree (booking_id, kind) WHERE (kind = ANY (ARRAY['settlement'::text, 'charge'::text, 'refund'::text]));


--
-- Name: provider_profile provider_wallet_init; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER provider_wallet_init AFTER INSERT ON public.provider_profile FOR EACH ROW EXECUTE FUNCTION public.init_provider_wallet();


--
-- Name: session FK_30e98e8746699fb9af235410aff; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.session
    ADD CONSTRAINT "FK_30e98e8746699fb9af235410aff" FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: address FK_35cd6c3fafec0bb5d072e24ea20; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.address
    ADD CONSTRAINT "FK_35cd6c3fafec0bb5d072e24ea20" FOREIGN KEY (user_id) REFERENCES public."user"(id);


--
-- Name: booking FK_booking_address; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT "FK_booking_address" FOREIGN KEY (address_id) REFERENCES public.address(id) ON DELETE RESTRICT;


--
-- Name: booking FK_booking_cancelled_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT "FK_booking_cancelled_by" FOREIGN KEY (cancelled_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: booking FK_booking_customer; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT "FK_booking_customer" FOREIGN KEY (customer_id) REFERENCES public."user"(id) ON DELETE RESTRICT;


--
-- Name: booking FK_booking_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT "FK_booking_provider" FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE RESTRICT;


--
-- Name: booking FK_booking_provider_service; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT "FK_booking_provider_service" FOREIGN KEY (provider_id, service_id) REFERENCES public.service(provider_id, id) ON DELETE RESTRICT;


--
-- Name: booking_status_history FK_booking_status_history_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_status_history
    ADD CONSTRAINT "FK_booking_status_history_booking" FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE CASCADE;


--
-- Name: booking_status_history FK_booking_status_history_changed_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_status_history
    ADD CONSTRAINT "FK_booking_status_history_changed_by" FOREIGN KEY (changed_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: commission_policy FK_commission_policy_published_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.commission_policy
    ADD CONSTRAINT "FK_commission_policy_published_by" FOREIGN KEY (published_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: conversation FK_conversation_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation
    ADD CONSTRAINT "FK_conversation_booking" FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE SET NULL;


--
-- Name: conversation_participant FK_conversation_participant_conversation; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation_participant
    ADD CONSTRAINT "FK_conversation_participant_conversation" FOREIGN KEY (conversation_id) REFERENCES public.conversation(id) ON DELETE CASCADE;


--
-- Name: conversation_participant FK_conversation_participant_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.conversation_participant
    ADD CONSTRAINT "FK_conversation_participant_user" FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: account FK_efef1e5fdbe318a379c06678c51; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account
    ADD CONSTRAINT "FK_efef1e5fdbe318a379c06678c51" FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: message FK_message_conversation; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message
    ADD CONSTRAINT "FK_message_conversation" FOREIGN KEY (conversation_id) REFERENCES public.conversation(id) ON DELETE CASCADE;


--
-- Name: message FK_message_sender; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.message
    ADD CONSTRAINT "FK_message_sender" FOREIGN KEY (sender_id) REFERENCES public."user"(id) ON DELETE RESTRICT;


--
-- Name: notification FK_notification_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notification
    ADD CONSTRAINT "FK_notification_user" FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: payment FK_payment_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment
    ADD CONSTRAINT "FK_payment_booking" FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE RESTRICT;


--
-- Name: payment_refund FK_payment_refund_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_refund
    ADD CONSTRAINT "FK_payment_refund_booking" FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE RESTRICT;


--
-- Name: payment_refund FK_payment_refund_payment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_refund
    ADD CONSTRAINT "FK_payment_refund_payment" FOREIGN KEY (payment_id) REFERENCES public.payment(id) ON DELETE RESTRICT;


--
-- Name: payment_refund FK_payment_refund_requested_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_refund
    ADD CONSTRAINT "FK_payment_refund_requested_by" FOREIGN KEY (requested_by) REFERENCES public."user"(id) ON DELETE RESTRICT;


--
-- Name: payment_refund FK_payment_refund_reviewed_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_refund
    ADD CONSTRAINT "FK_payment_refund_reviewed_by" FOREIGN KEY (reviewed_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: provider_availability FK_provider_availability_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_availability
    ADD CONSTRAINT "FK_provider_availability_provider" FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE CASCADE;


--
-- Name: provider_document FK_provider_document_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_document
    ADD CONSTRAINT "FK_provider_document_provider" FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE CASCADE;


--
-- Name: provider_profile FK_provider_profile_user; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_profile
    ADD CONSTRAINT "FK_provider_profile_user" FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: provider_service_area FK_provider_service_area_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_service_area
    ADD CONSTRAINT "FK_provider_service_area_provider" FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE CASCADE;


--
-- Name: provider_settlement FK_provider_settlement_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_settlement
    ADD CONSTRAINT "FK_provider_settlement_booking" FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE RESTRICT;


--
-- Name: provider_settlement FK_provider_settlement_payment; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_settlement
    ADD CONSTRAINT "FK_provider_settlement_payment" FOREIGN KEY (payment_id) REFERENCES public.payment(id) ON DELETE RESTRICT;


--
-- Name: provider_settlement FK_provider_settlement_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_settlement
    ADD CONSTRAINT "FK_provider_settlement_provider" FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE RESTRICT;


--
-- Name: provider_settlement FK_provider_settlement_recorded_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_settlement
    ADD CONSTRAINT "FK_provider_settlement_recorded_by" FOREIGN KEY (recorded_by) REFERENCES public."user"(id) ON DELETE RESTRICT;


--
-- Name: provider_time_off FK_provider_time_off_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_time_off
    ADD CONSTRAINT "FK_provider_time_off_provider" FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE CASCADE;


--
-- Name: report FK_report_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report
    ADD CONSTRAINT "FK_report_booking" FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE SET NULL;


--
-- Name: report FK_report_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report
    ADD CONSTRAINT "FK_report_provider" FOREIGN KEY (reported_provider_id) REFERENCES public.provider_profile(id) ON DELETE SET NULL;


--
-- Name: report FK_report_reporter; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report
    ADD CONSTRAINT "FK_report_reporter" FOREIGN KEY (reporter_id) REFERENCES public."user"(id) ON DELETE RESTRICT;


--
-- Name: report FK_report_resolved_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.report
    ADD CONSTRAINT "FK_report_resolved_by" FOREIGN KEY (resolved_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: review FK_review_booking; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.review
    ADD CONSTRAINT "FK_review_booking" FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE CASCADE;


--
-- Name: service FK_service_category; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service
    ADD CONSTRAINT "FK_service_category" FOREIGN KEY (category_id) REFERENCES public.service_category(id) ON DELETE RESTRICT;


--
-- Name: service_category FK_service_category_parent; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service_category
    ADD CONSTRAINT "FK_service_category_parent" FOREIGN KEY (parent_id) REFERENCES public.service_category(id) ON DELETE SET NULL;


--
-- Name: service FK_service_provider; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.service
    ADD CONSTRAINT "FK_service_provider" FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE CASCADE;


--
-- Name: booking_case booking_case_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_case
    ADD CONSTRAINT booking_case_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE CASCADE;


--
-- Name: booking_case booking_case_resolved_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_case
    ADD CONSTRAINT booking_case_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: booking booking_cash_confirmed_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT booking_cash_confirmed_by_fkey FOREIGN KEY (cash_confirmed_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: booking_inspection_revision booking_inspection_revision_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_inspection_revision
    ADD CONSTRAINT booking_inspection_revision_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE CASCADE;


--
-- Name: booking_inspection_revision booking_inspection_revision_submitted_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking_inspection_revision
    ADD CONSTRAINT booking_inspection_revision_submitted_by_fkey FOREIGN KEY (submitted_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: booking booking_work_reported_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.booking
    ADD CONSTRAINT booking_work_reported_by_fkey FOREIGN KEY (work_reported_by) REFERENCES public."user"(id) ON DELETE SET NULL;


--
-- Name: lifecycle_notice lifecycle_notice_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.lifecycle_notice
    ADD CONSTRAINT lifecycle_notice_user_id_fkey FOREIGN KEY (user_id) REFERENCES public."user"(id) ON DELETE CASCADE;


--
-- Name: provider_wallet provider_wallet_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.provider_wallet
    ADD CONSTRAINT provider_wallet_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.provider_profile(id) ON DELETE CASCADE;


--
-- Name: wallet_cod wallet_cod_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_cod
    ADD CONSTRAINT wallet_cod_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE CASCADE;


--
-- Name: wallet_cod wallet_cod_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_cod
    ADD CONSTRAINT wallet_cod_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.provider_wallet(provider_id) ON DELETE CASCADE;


--
-- Name: wallet_entry wallet_entry_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_entry
    ADD CONSTRAINT wallet_entry_booking_id_fkey FOREIGN KEY (booking_id) REFERENCES public.booking(id) ON DELETE SET NULL;


--
-- Name: wallet_entry wallet_entry_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_entry
    ADD CONSTRAINT wallet_entry_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.provider_wallet(provider_id) ON DELETE CASCADE;


--
-- Name: wallet_repayment wallet_repayment_provider_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.wallet_repayment
    ADD CONSTRAINT wallet_repayment_provider_id_fkey FOREIGN KEY (provider_id) REFERENCES public.provider_wallet(provider_id) ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--


-- =============================================================================
-- Khóa quyền truy cập PostgREST (anon / authenticated) khi triển khai trên Supabase
-- (Trên PostgreSQL cài đặt cục bộ không có 2 role này thì khối lệnh tự động bỏ qua)
-- =============================================================================
DO $$
DECLARE
  api_role text;
BEGIN
  FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = api_role) THEN
      EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM %I', api_role);
      EXECUTE format('REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON SEQUENCES FROM %I', api_role);
      EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON FUNCTIONS FROM %I', api_role);
    END IF;
  END LOOP;
END
$$;
