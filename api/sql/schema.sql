-- ============================================================
-- Self-hosted MySQL schema (ported from the Postgres migrations).
-- ============================================================
SET NAMES utf8mb4;
SET time_zone = '+00:00';

CREATE TABLE IF NOT EXISTS `auth_users` (
  `id` char(36) PRIMARY KEY,
  `email` varchar(255) UNIQUE,
  `password_hash` varchar(255) NOT NULL DEFAULT '',
  `created_at` datetime NOT NULL DEFAULT current_timestamp,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp
);


-- from 20261130170000_staff_auth.sql
CREATE TABLE IF NOT EXISTS `profiles` (

  id          char(36)        primary key references auth_users (id) on delete cascade,
  email       text        unique,
  full_name   text        not null default '',
  created_at  datetime not null default current_timestamp,
  updated_at  datetime not null default current_timestamp
);

-- from 20261130170000_staff_auth.sql
CREATE TABLE IF NOT EXISTS `user_roles` (

  id          bigint      generated always as identity primary key,
  user_id     char(36)        not null references profiles (id) on delete cascade,
  role        varchar(20) not null,
  created_at  datetime not null default current_timestamp,
  unique (user_id, role)
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `carriers` (

  id               char(36) primary key default uuid(),
  legal_name       text not null check (length(btrim(legal_name)) >= 2),
  mc_number        text,
  dot_number       text,
  address          text,
  phone            text,
  email            text check (email is null or (length(email) <= 320 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  contact_name     text,
  insurance_expiry date,
  created_at       datetime not null default current_timestamp
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `drivers` (

  id          char(36) primary key default uuid(),
  carrier_id  char(36) not null references carriers (id) on delete cascade,
  name        text not null check (length(btrim(name)) >= 2),
  phone       text,
  license_info text
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `equipment` (

  id             char(36) primary key default uuid(),
  carrier_id     char(36) not null references carriers (id) on delete cascade,
  truck_number   text,
  trailer_number text,
  equipment_type text
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `loads` (

  id                  char(36) primary key default uuid(),
  tracking_id         text not null unique default '',
  pro_number          text unique,
  status              varchar(20) not null default 'booked',
  carrier_id          char(36) references carriers (id) on delete set null,
  driver_id           char(36) references drivers (id) on delete set null,
  equipment_id        char(36) references equipment (id) on delete set null,
  dot_number          text,                       -- snapshot; falls back to carrier DOT
  cargo_description   text,
  cargo_weight        integer check (cargo_weight is null or cargo_weight >= 0),  -- lbs
  start_date          date,
  trips_per_week      integer check (trips_per_week is null or trips_per_week >= 0),
  round_trip_rate_cents integer not null default 0 check (round_trip_rate_cents >= 0),
  slot_fee_cents      integer check (slot_fee_cents is null or slot_fee_cents >= 0),
  contract_details    text,
  notes               text,
  created_by          char(36) references auth_users (id) on delete set null,
  created_at          datetime not null default current_timestamp,
  updated_at          datetime not null default current_timestamp
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `load_stops` (

  id               bigint auto_increment primary key,
  load_id          char(36) not null references loads (id) on delete cascade,
  leg              varchar(20) not null,
  stop_order       integer not null check (stop_order >= 1),
  varchar(20)        varchar(20) not null,
  facility_name    text,
  address          text,
  city             text,
  state            text,
  zip              text,
  appointment_start datetime,
  appointment_end  datetime,
  mileage          integer check (mileage is null or mileage >= 0),
  unique (load_id, leg, stop_order),
  check (appointment_end is null or appointment_start is null or appointment_end >= appointment_start)
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `tracking_events` (

  id           bigint auto_increment primary key,
  load_id      char(36) not null references loads (id) on delete cascade,
  event_type   text not null check (length(btrim(event_type)) >= 2),
  status       text,
  location_text text,
  note         text,                      -- internal; never returned publicly
  occurred_at  datetime not null default current_timestamp,
  is_public    tinyint(1) not null default 0,
  created_by   char(36) references auth_users (id) on delete set null
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `documents` (

  id           char(36) primary key default uuid(),
  load_id      char(36) references loads (id) on delete cascade,
  carrier_id   char(36) references carriers (id) on delete set null,
  doc_type     varchar(20) not null,
  version      integer not null default 1 check (version >= 1),
  storage_path text not null,
  uploaded_by  char(36) references auth_users (id) on delete set null,
  varchar(20) varchar(20) not null default 'pending',
  created_at   datetime not null default current_timestamp,
  unique (load_id, doc_type, version)
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `audit_events` (

  id          bigint auto_increment primary key,
  actor_id    char(36) references auth_users (id) on delete set null,
  entity_type text not null,
  entity_id   text not null,
  action      text not null,               -- 'insert' | 'update' | 'delete'
  details     jsonb not null default '{}',
  created_at  datetime not null default current_timestamp
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `rate_cons` (

  id                char(36) primary key default uuid(),
  load_id           char(36) not null unique references loads (id) on delete cascade,
  doc_id            text not null unique
                    default ('DocID' || to_char(current_timestamp at time zone 'utc', 'YYYYMMDDHH24MISS')
                                      || lpad(floor(random() * 1000), 3, '0')),

  date_of_lines     date,
  size_type         text,
  pieces            integer check (pieces is null or pieces >= 0),
  description       text,
  load_weight_lbs   integer check (load_weight_lbs is null or load_weight_lbs >= 0),
  hot_load          text not null default 'No',

  line_haul_rate_cents integer check (line_haul_rate_cents is null or line_haul_rate_cents >= 0),
  total_rate_cents     integer check (total_rate_cents is null or total_rate_cents >= 0),

  outbound_hours            text,
  outbound_contact          text,
  outbound_appointment_date date,
  outbound_appointment_time text,
  outbound_pieces           integer check (outbound_pieces is null or outbound_pieces >= 0),
  outbound_weight_lbs       integer check (outbound_weight_lbs is null or outbound_weight_lbs >= 0),
  dispatch_notes            text,

  return_hours              text,
  return_contact            text,
  return_appointment_date   date,
  return_appointment_time   text,
  return_pieces             integer check (return_pieces is null or return_pieces >= 0),
  return_weight_lbs         integer check (return_weight_lbs is null or return_weight_lbs >= 0),

  special_instructions text,
  remarks              text,

  signature_carrier   text,
  signature_date      date,
  recipient_email     text,
  pdf_path            text,

  payment_status      text not null default 'pending',
  paid_at             datetime,

  created_by          char(36) references auth_users (id) on delete set null,
  created_at          datetime not null default current_timestamp,
  updated_at          datetime not null default current_timestamp
);

-- from 20261130180000_core_loads.sql
CREATE TABLE IF NOT EXISTS `contact_messages` (

  id          bigint auto_increment primary key,
  name        text not null check (length(btrim(name)) between 2 and 200),
  email       text not null check (length(email) <= 320 and email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone       text not null check (length(btrim(phone)) between 7 and 40),
  subject     text not null default 'Other Support' check (length(subject) <= 120),
  message     text not null check (length(btrim(message)) between 1 and 5000),
  status      text not null default 'new',
  created_at  datetime not null default current_timestamp,
  updated_at  datetime not null default current_timestamp
);

-- from 20261130230000_public_track.sql
CREATE TABLE IF NOT EXISTS `public_track_lookup_hits` (

  ip_hash       text   not null,
  minute_bucket bigint not null,
  hits          integer not null default 1 check (hits >= 1),
  primary key (ip_hash, minute_bucket)
);

-- from 20261201000000_master_agreements.sql
CREATE TABLE IF NOT EXISTS `document_templates` (

  id          char(36) primary key default uuid(),
  type        text not null check (type in ('master_agreement', 'ratecon')),
  name        text not null check (length(btrim(name)) >= 3),
  version     integer not null check (version >= 1),
  body_html   text not null check (length(btrim(body_html)) >= 100),
  is_active   tinyint(1) not null default 1,
  created_by  char(36) references auth_users (id) on delete set null,
  created_at  datetime not null default current_timestamp,
  unique (type, name, version)
);

-- from 20261201000000_master_agreements.sql
CREATE TABLE IF NOT EXISTS `agreements` (

  id                char(36) primary key default uuid(),
  carrier_id        char(36) not null references carriers (id) on delete cascade,
  template_id       char(36) not null references document_templates (id) on delete restrict,
  template_version  integer not null check (template_version >= 1),
  field_snapshot    jsonb not null default '{}',
  status            text not null default 'draft'
                    check (status in ('draft', 'sent', 'signed', 'voided')),
  sign_token        text unique,          -- NULL until sent; 256-bit hex when live
  token_expires_at  datetime,
  pdf_path          text,                 -- unsigned render (private bucket)
  signed_pdf_path   text,                 -- stamped render (private bucket)
  -- signature capture (written by the sign-agreement edge function)
  signed_name       text,
  signed_title      text,
  signed_at         datetime,
  signed_ip         text,
  signed_user_agent text,
  signed_sha256     text,                 -- SHA-256 of the unsigned PDF bytes
  revision          integer not null default 1 check (revision >= 1),
  created_by        char(36) references auth_users (id) on delete set null,
  created_at        datetime not null default current_timestamp,
  updated_at        datetime not null default current_timestamp
);

-- from 20261201020000_ratecons.sql
CREATE TABLE IF NOT EXISTS `ratecons` (

  id                    char(36) primary key default uuid(),
  load_id               char(36) references loads (id) on delete set null,
  carrier_id            char(36) references carriers (id) on delete set null,
  pro_number            text,
  revision              integer not null default 1 check (revision >= 1),
  template_version      integer not null check (template_version >= 1),
  field_snapshot        jsonb not null default '{}',
  status                text not null default 'draft'
                        check (status in ('draft', 'issued', 'signed', 'superseded', 'voided')),
  doc_id                text not null unique
                        default ('DocID' || to_char(current_timestamp at time zone 'utc', 'YYYYMMDDHH24MISS')
                                          || lpad(floor(random() * 1000), 3, '0')),
  pdf_path              text,
  signed_pdf_path       text,
  sign_token            text unique,          -- NULL until issued/sent
  token_expires_at      datetime,
  issued_at             datetime,
  signed_at             datetime,
  signer_name           text,
  signer_ip             text,
  signer_user_agent     text,
  signature_image_path  text,
  created_by            char(36) references auth_users (id) on delete set null,
  created_at            datetime not null default current_timestamp,
  updated_at            datetime not null default current_timestamp
);

-- from 20261201030000_company_profile.sql
CREATE TABLE IF NOT EXISTS `company_profile` (

  id          tinyint(1) primary key default 1 check (id = 1),
  legal_name  text not null check (length(btrim(legal_name)) >= 2),
  address     text not null check (length(btrim(address)) >= 5),
  phone       text not null default '',
  email       text not null default '',
  updated_by  char(36) references auth_users (id) on delete set null,
  updated_at  datetime not null default current_timestamp
);

-- from 20261201040000_ratecon_email.sql
CREATE TABLE IF NOT EXISTS `job_log` (

  id              bigint auto_increment primary key,
  type            text not null check (type in ('agreement_email', 'ratecon_email', 'signed_copy_email', 'delivery_email')),
  related_id      char(36),
  related_type    text check (related_type is null or length(btrim(related_type)) between 1 and 64),
  recipient       text,
  status          text not null default 'pending' check (status in ('pending', 'succeeded', 'failed', 'missing_secret')),
  attempts        integer not null default 0 check (attempts >= 0),
  error           text,
  idempotency_key text unique,
  meta            jsonb not null default '{}',
  actor           char(36) references auth_users (id) on delete set null,
  created_at      datetime not null default current_timestamp,
  updated_at      datetime not null default current_timestamp
);

-- from 20261201050000_carrier_upload_tokens.sql
CREATE TABLE IF NOT EXISTS `carrier_upload_tokens` (

  id          char(36) primary key default uuid(),
  token       text not null unique,
  load_id     char(36) not null references loads (id) on delete cascade,
  carrier_id  char(36) not null references carriers (id) on delete cascade,
  expires_at  datetime not null,
  created_by  char(36) references auth_users (id) on delete set null,
  created_at  datetime not null default current_timestamp,
  revoked_at  datetime
);

-- from 20261201070000_test_checklist.sql
CREATE TABLE IF NOT EXISTS `test_checklist_results` (

  id           bigint auto_increment primary key,
  step_key     text not null unique check (step_key ~ '^step_[1-9][0-9]*$'),
  status       text not null default 'pending' check (status in ('pending', 'pass', 'fail')),
  notes        text not null default '',
  checked_by   char(36) references profiles (id) on delete set null,
  checked_at   datetime,
  created_at   datetime not null default current_timestamp,
  updated_at   datetime not null default current_timestamp
);

-- from 20261206000000_company_identity_uwe.sql
CREATE TABLE IF NOT EXISTS `tracking_id_aliases` (

  old_tracking_id text primary key,
  load_id         char(36) not null references loads(id) on delete cascade,
  created_at      datetime not null default current_timestamp
);

-- from 20261207000000_keepalive.sql
CREATE TABLE IF NOT EXISTS `keepalive` (

  id        int primary key,
  pinged_at datetime
);

-- from 20261207180000_track_speed.sql
CREATE TABLE IF NOT EXISTS `geocode_cache` (

  q          text primary key,
  lat        double not null,
  lng        double not null,
  updated_at datetime not null default current_timestamp
);

-- from 20261207190000_quote_requests.sql
CREATE TABLE IF NOT EXISTS `quote_requests` (

  id char(36) primary key default uuid(),
  name text not null,
  email text not null,
  phone text not null,
  service text not null default 'General',
  message text not null,
  status text not null default 'new' check (status in ('new', 'contacted', 'closed')),
  source text,
  ip_hash text,
  created_at datetime not null default current_timestamp,
  updated_at datetime not null default current_timestamp,
  constraint quote_requests_name_len check (length(btrim(name)) between 2 and 120),
  constraint quote_requests_email_shape check (email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  constraint quote_requests_message_len check (length(btrim(message)) between 5 and 4000)
);

-- from 20261208000000_carrier_agreement_variants.sql
CREATE TABLE IF NOT EXISTS `carrier_agreement_submissions` (

  id              char(36) primary key default uuid(),
  created_at      datetime not null default current_timestamp,
  executed_at     datetime not null default current_timestamp,

  -- 'standard' = original URL ($500) · 'v2' = Agreement2 ($1,000)
  agreement_variant text not null default 'standard',
  -- Deposit the server resolved from the variant + lane option, in USD.
  deposit_amount  integer not null default 0,

  tier            text not null default 'option_established',

  carrier_name    text not null,
  company_name    text,
  carrier_mc      text,
  carrier_dot     text,
  license_number  text,
  truck_number    text,
  phone           text,
  email           text not null,

  payment_method  text,
  services        jsonb not null default '[]',
  signature       text,
  print_name      text,

  pdf_path        text,
  pdf_filename    text,
  email_status    text,
  submitted_ip    text,

  constraint carrier_agreement_submissions_variant_chk
    check (agreement_variant in ('standard', 'v2')),
  constraint carrier_agreement_submissions_tier_chk
    check (tier in ('option_established', 'option_new_authority')),
  constraint carrier_agreement_submissions_deposit_chk
    check (deposit_amount >= 0)
);

-- from 20261209120000_pro_number_tracking_and_async_ratecon.sql
CREATE TABLE IF NOT EXISTS `load_pro_aliases` (

  id         bigint auto_increment primary key,
  load_id    char(36) not null references loads (id) on delete cascade,
  alias      text not null,
  created_at datetime not null default current_timestamp
);

-- from 20261209160000_email_guard.sql
CREATE TABLE IF NOT EXISTS `email_guard` (

  id            int primary key default 1,
  cooldown_until datetime,
  reason        text,
  updated_at    datetime not null default current_timestamp
);

-- ── column deltas from later migrations ──
ALTER TABLE `ratecons` ADD COLUMN sign_token_revision integer;
ALTER TABLE `company_profile` ADD COLUMN email_phone_1    text not null default '(917) 633-6135',
  add column if not exists email_phone_2    text not null default '',
  add column if not exists email_onboarding text not null default 'onboarding@iqfreightinc.com',
  add column if not exists email_billing    text not null default 'billing@iqfreightinc.com',
  add column if not exists dispatch_label   text not null default 'Dispatch Team',
  add column if not exists dispatch_phone   text not null default '(917) 633-6135',
  add column if not exists dispatch_email   text not null default 'billing@iqfreightinc.com',
  add column if not exists sign_link_ttl_days integer not null default 7
    check (sign_link_ttl_days between 1 and 30);
ALTER TABLE `loads` ADD COLUMN carrier_name            text,
  add column if not exists driver_name             text,
  add column if not exists truck_number            text,
  add column if not exists outbound_route          text,
  add column if not exists return_route            text,
  add column if not exists pickup_address          text,
  add column if not exists delivery_address        text,
  add column if not exists miles_per_side          text,
  add column if not exists round_trip_miles        text,
  add column if not exists outbound_weight         text,
  add column if not exists backhaul_weight         text,
  add column if not exists contract_type           text,
  add column if not exists contract_purpose        text,
  add column if not exists refundable_status       text,
  add column if not exists applies_toward_contract text,
  add column if not exists slot_fee_status         text,
  add column if not exists trips_per_week_text     text,
  add column if not exists round_trip_rate_text    text;
ALTER TABLE `job_log` drop constraint if exists job_log_type_check;
ALTER TABLE `job_log` add constraint job_log_type_check
  check (type = any (array[
    'agreement_email',
    'ratecon_email',
    'signed_copy_email',
    'delivery_email',
    'quote_email']));
-- TODO alter: loads :: alter column tracking_id drop default
ALTER TABLE `ratecons` ADD COLUMN pdf_status text not null default 'none';
ALTER TABLE `ratecons` ADD COLUMN pdf_error text;
ALTER TABLE `ratecons` ADD COLUMN pdf_started_at datetime;
ALTER TABLE `ratecons` ADD COLUMN pdf_ready_at datetime;
ALTER TABLE `ratecons` ADD COLUMN signed_pdf_status text not null default 'none';
ALTER TABLE `ratecons` ADD COLUMN signed_pdf_error text;
ALTER TABLE `ratecons` add constraint ratecons_pdf_status_check
      check (pdf_status in ('none', 'generating', 'ready', 'failed'));
ALTER TABLE `ratecons` add constraint ratecons_signed_pdf_status_check
      check (signed_pdf_status in ('none', 'rendering', 'ready', 'failed'));
ALTER TABLE `job_log` drop constraint if exists job_log_type_check;
ALTER TABLE `job_log` add constraint job_log_type_check check (
  type = any (array[
    'agreement_email',
    'ratecon_email',
    'signed_copy_email',
    'delivery_email',
    'quote_email',
    'ratecon_pdf',
    'pipeline_alert'])
);
ALTER TABLE `ratecons` ADD COLUMN signed_pdf_ready_at datetime;
ALTER TABLE `ratecons` ADD COLUMN email_queued_at datetime;
ALTER TABLE `loads` MODIFY `tracking_id` NULL;

-- ── indexes ──
CREATE INDEX `user_roles_user_id_idx` ON `user_roles` (user_id);
CREATE INDEX `user_roles_role_idx` ON `user_roles` (role);
CREATE UNIQUE INDEX `carriers_mc_number_key` ON `carriers` (mc_number) where mc_number is not null;
CREATE UNIQUE INDEX `carriers_dot_number_key` ON `carriers` (dot_number) where dot_number is not null;
CREATE INDEX `drivers_carrier_idx` ON `drivers` (carrier_id);
CREATE INDEX `equipment_carrier_idx` ON `equipment` (carrier_id);
CREATE UNIQUE INDEX `loads_tracking_id_idx` ON `loads` (tracking_id);
CREATE UNIQUE INDEX `loads_pro_number_idx` ON `loads` (pro_number) where pro_number is not null;
CREATE INDEX `loads_status_idx` ON `loads` (status);
CREATE INDEX `loads_carrier_idx` ON `loads` (carrier_id);
CREATE INDEX `loads_driver_idx` ON `loads` (driver_id);
CREATE INDEX `loads_equipment_idx` ON `loads` (equipment_id);
CREATE INDEX `loads_start_date_idx` ON `loads` (start_date desc);
CREATE INDEX `load_stops_load_idx` ON `load_stops` (load_id, leg, stop_order);
CREATE INDEX `tracking_events_load_idx` ON `tracking_events` (load_id, occurred_at desc);
CREATE INDEX `tracking_events_public_idx` ON `tracking_events` (load_id) where is_public;
CREATE INDEX `documents_load_idx` ON `documents` (load_id);
CREATE INDEX `documents_carrier_idx` ON `documents` (carrier_id);
CREATE INDEX `documents_review_idx` ON `documents` (varchar(20));
CREATE INDEX `audit_events_entity_idx` ON `audit_events` (entity_type, entity_id, created_at desc);
CREATE INDEX `audit_events_actor_idx` ON `audit_events` (actor_id, created_at desc);
CREATE INDEX `rate_cons_payment_status_idx` ON `rate_cons` (payment_status);
CREATE INDEX `rate_cons_created_at_idx` ON `rate_cons` (created_at desc);
CREATE INDEX `contact_messages_status_idx` ON `contact_messages` (status, created_at desc);
CREATE UNIQUE INDEX `documents_carrier_doc_version_key` ON `documents` (carrier_id, doc_type, version)
  where load_id is null;
CREATE UNIQUE INDEX `document_templates_one_active` ON `document_templates` (type, name) where is_active;
CREATE INDEX `document_templates_type_idx` ON `document_templates` (type, is_active, created_at desc);
CREATE INDEX `agreements_carrier_idx` ON `agreements` (carrier_id, revision desc, created_at desc);
CREATE INDEX `agreements_status_idx` ON `agreements` (status, created_at desc);
CREATE INDEX `agreements_token_idx` ON `agreements` (sign_token) where sign_token is not null;
CREATE INDEX `ratecons_load_idx` ON `ratecons` (load_id, revision desc);
CREATE INDEX `ratecons_carrier_idx` ON `ratecons` (carrier_id, created_at desc);
CREATE INDEX `ratecons_status_idx` ON `ratecons` (status, created_at desc);
CREATE INDEX `ratecons_token_idx` ON `ratecons` (sign_token) where sign_token is not null;
CREATE INDEX `job_log_related_idx` ON `job_log` (related_type, related_id, created_at desc);
CREATE INDEX `job_log_failures_idx` ON `job_log` (status, created_at desc);
CREATE INDEX `job_log_type_idx` ON `job_log` (type, created_at desc);
CREATE INDEX `carrier_upload_tokens_load_idx` ON `carrier_upload_tokens` (load_id, created_at desc);
CREATE INDEX `carrier_upload_tokens_carrier_idx` ON `carrier_upload_tokens` (carrier_id);
CREATE INDEX `loads_tracking_id_key` ON `loads` (tracking_id);
CREATE INDEX `loads_pro_number_key` ON `loads` (pro_number);
CREATE INDEX `tracking_id_aliases_old_key` ON `tracking_id_aliases` (old_tracking_id);
CREATE INDEX `quote_requests_created_at_idx` ON `quote_requests` (created_at desc);
CREATE INDEX `quote_requests_status_idx` ON `quote_requests` (status);
CREATE INDEX `carrier_agreement_submissions_created_at_idx` ON `carrier_agreement_submissions` (created_at desc);
CREATE INDEX `carrier_agreement_submissions_variant_idx` ON `carrier_agreement_submissions` (agreement_variant);
CREATE UNIQUE INDEX `load_pro_aliases_alias_idx` ON `load_pro_aliases` (alias);
CREATE INDEX `load_pro_aliases_load_idx` ON `load_pro_aliases` (load_id);
CREATE INDEX `ratecons_pdf_status_idx` ON `ratecons` (pdf_status)
  where pdf_status in ('generating', 'failed');
-- ── Dispatch Service Agreement (staff-filled, client signs) ─────────────────
CREATE TABLE IF NOT EXISTS `dispatch_agreements` (
  `id` char(36) PRIMARY KEY,
  `carrier_name` varchar(255) NOT NULL,
  `load_example_amount` decimal(12,2) NOT NULL DEFAULT 0,
  `period_label` varchar(120) NOT NULL DEFAULT '4 months ≈ 120 days',
  `selected_option` varchar(20) NOT NULL DEFAULT '3',
  `option1_description` varchar(255) NOT NULL DEFAULT '5% per load',
  `option1_total` varchar(60) NOT NULL DEFAULT '$13,440',
  `option1_fee` varchar(60) NOT NULL DEFAULT '$800',
  `option2_description` varchar(255) NOT NULL DEFAULT '$250/week (17 weeks)',
  `option2_total` varchar(60) NOT NULL DEFAULT '$4,250',
  `option2_fee` varchar(60) NOT NULL DEFAULT '$1,000',
  `option3_description` varchar(255) NOT NULL DEFAULT 'One-time fee',
  `option3_total` varchar(60) NOT NULL DEFAULT '$2,000',
  `option3_fee` varchar(60) NOT NULL DEFAULT '$1,500',
  `notes` text,
  `status` varchar(20) NOT NULL DEFAULT 'draft',
  `recipient_email` varchar(255) DEFAULT NULL,
  `sign_token` char(64) UNIQUE DEFAULT NULL,
  `token_expires_at` datetime DEFAULT NULL,
  `pdf_path` varchar(512) DEFAULT NULL,
  `signed_pdf_path` varchar(512) DEFAULT NULL,
  `signed_name` varchar(255) DEFAULT NULL,
  `signed_title` varchar(255) DEFAULT NULL,
  `signature_image_path` varchar(512) DEFAULT NULL,
  `signed_at` datetime DEFAULT NULL,
  `signed_ip` varchar(64) DEFAULT NULL,
  `signed_user_agent` varchar(512) DEFAULT NULL,
  `email_status` varchar(20) DEFAULT NULL,
  `created_by` char(36) DEFAULT NULL,
  `created_at` datetime NOT NULL DEFAULT current_timestamp,
  `updated_at` datetime NOT NULL DEFAULT current_timestamp
);
CREATE INDEX `dispatch_agreements_status_idx` ON `dispatch_agreements` (`status`, `created_at` DESC);
CREATE INDEX `dispatch_agreements_sign_token_idx` ON `dispatch_agreements` (`sign_token`);

-- ── RateCon pipeline additions ──────────────────────────────────────────────
ALTER TABLE `ratecons` ADD COLUMN `render_payload` LONGTEXT DEFAULT NULL;
ALTER TABLE `ratecons` ADD COLUMN `pdf_status` varchar(20) DEFAULT NULL;
ALTER TABLE `ratecons` ADD COLUMN `signed_pdf_status` varchar(20) DEFAULT NULL;
ALTER TABLE `ratecons` ADD COLUMN `recipient_email` varchar(255) DEFAULT NULL;
ALTER TABLE `ratecons` ADD COLUMN `signed_title` varchar(255) DEFAULT NULL;
ALTER TABLE `ratecons` ADD COLUMN `signed_sha256` varchar(64) DEFAULT NULL;
