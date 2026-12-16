create extension if not exists pgcrypto;
create table if not exists "agreements" ("id" uuid primary key default gen_random_uuid(),"carrier_id" text,"template_id" text,"template_version" bigint,"field_snapshot" text,"status" text,"sign_token" text,"token_expires_at" timestamptz,"pdf_path" text,"signed_pdf_path" text,"signed_name" text,"signed_title" text,"signed_at" timestamptz,"signed_ip" text,"signed_user_agent" text,"signed_sha256" text,"revision" bigint,"created_by" text,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "audit_events" ("id" bigint generated always as identity primary key,"actor_id" text,"entity_type" text,"entity_id" text,"action" text,"details" text,"created_at" timestamptz);
create table if not exists "carrier_upload_tokens" ("id" uuid primary key default gen_random_uuid(),"token" text,"load_id" text,"carrier_id" text,"expires_at" timestamptz,"created_by" text,"created_at" timestamptz,"revoked_at" timestamptz);
create table if not exists "carriers" ("id" uuid primary key default gen_random_uuid(),"legal_name" text,"mc_number" text,"dot_number" text,"address" text,"phone" text,"email" text,"contact_name" text,"insurance_expiry" text,"created_at" timestamptz);
create table if not exists "company_profile" ("id" uuid primary key default gen_random_uuid(),"legal_name" text,"address" text,"phone" text,"email" text,"updated_by" text,"updated_at" timestamptz,"email_phone_1" text,"email_phone_2" text,"email_onboarding" text,"email_billing" text,"dispatch_label" text,"dispatch_phone" text,"dispatch_email" text,"sign_link_ttl_days" double precision);
create table if not exists "contact_messages" ("id" bigint generated always as identity primary key,"name" text,"email" text,"phone" text,"subject" text,"message" text,"status" text,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "document_templates" ("id" uuid primary key default gen_random_uuid(),"type" text,"name" text,"version" bigint,"body_html" text,"is_active" boolean,"created_by" text,"created_at" timestamptz);
create table if not exists "documents" ("id" uuid primary key default gen_random_uuid(),"load_id" text,"carrier_id" text,"doc_type" text,"version" bigint,"storage_path" text,"uploaded_by" text,"review_status" text,"created_at" timestamptz);
create table if not exists "drivers" ("id" uuid primary key default gen_random_uuid(),"carrier_id" text,"name" text,"phone" text,"license_info" text);
create table if not exists "equipment" ("id" uuid primary key default gen_random_uuid(),"carrier_id" text,"truck_number" text,"trailer_number" text,"equipment_type" text);
create table if not exists "job_log" ("id" bigint generated always as identity primary key,"type" text,"related_id" text,"related_type" text,"recipient" text,"status" text,"attempts" bigint,"error" text,"idempotency_key" text,"meta" text,"actor" text,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "load_stops" ("id" bigint generated always as identity primary key,"load_id" text,"leg" text,"stop_order" bigint,"stop_type" text,"facility_name" text,"address" text,"city" text,"state" text,"zip" text,"appointment_start" text,"appointment_end" text,"mileage" bigint);
create table if not exists "loads" ("id" uuid primary key default gen_random_uuid(),"tracking_id" text,"pro_number" text,"status" text,"carrier_id" text,"driver_id" text,"equipment_id" text,"dot_number" text,"cargo_description" text,"cargo_weight" bigint,"start_date" timestamptz,"trips_per_week" bigint,"round_trip_rate_cents" bigint,"slot_fee_cents" bigint,"contract_details" text,"notes" text,"carrier_name" text,"driver_name" text,"truck_number" text,"outbound_route" text,"return_route" text,"pickup_address" text,"delivery_address" text,"miles_per_side" text,"round_trip_miles" text,"outbound_weight" text,"backhaul_weight" text,"contract_type" text,"contract_purpose" text,"refundable_status" text,"applies_toward_contract" text,"slot_fee_status" text,"trips_per_week_text" text,"round_trip_rate_text" text,"created_by" text,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "profiles" ("id" uuid primary key default gen_random_uuid(),"email" text,"full_name" text,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "rate_cons" ("id" uuid primary key default gen_random_uuid(),"load_id" text,"doc_id" text,"date_of_lines" text,"size_type" text,"pieces" bigint,"description" text,"load_weight_lbs" bigint,"hot_load" text,"line_haul_rate_cents" bigint,"total_rate_cents" bigint,"outbound_hours" text,"outbound_contact" text,"outbound_appointment_date" timestamptz,"outbound_appointment_time" text,"outbound_pieces" bigint,"outbound_weight_lbs" bigint,"dispatch_notes" text,"return_hours" text,"return_contact" text,"return_appointment_date" timestamptz,"return_appointment_time" text,"return_pieces" bigint,"return_weight_lbs" bigint,"special_instructions" text,"remarks" text,"signature_carrier" text,"signature_date" timestamptz,"recipient_email" text,"pdf_path" text,"payment_status" text,"paid_at" timestamptz,"created_by" text,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "ratecons" ("id" uuid primary key default gen_random_uuid(),"load_id" text,"carrier_id" text,"pro_number" text,"revision" bigint,"template_version" bigint,"field_snapshot" text,"status" text,"doc_id" text,"pdf_path" text,"signed_pdf_path" text,"sign_token" text,"token_expires_at" timestamptz,"sign_token_revision" bigint,"issued_at" timestamptz,"signed_at" timestamptz,"signer_name" text,"signer_ip" text,"signer_user_agent" text,"signature_image_path" text,"created_by" text,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "test_checklist_results" ("id" bigint generated always as identity primary key,"step_key" text,"status" text,"notes" text,"checked_by" text,"checked_at" timestamptz,"created_at" timestamptz,"updated_at" timestamptz);
create table if not exists "tracking_events" ("id" bigint generated always as identity primary key,"load_id" text,"event_type" text,"status" text,"location_text" text,"note" text,"occurred_at" timestamptz,"is_public" boolean,"created_by" text);
create table if not exists "user_roles" ("id" bigint generated always as identity primary key,"user_id" text,"role" text,"created_at" timestamptz);
create table if not exists "dispatch_agreements" ("id" uuid primary key default gen_random_uuid(),"carrier_name" text not null,"load_example_amount" numeric default 0,"period_label" text,"selected_option" text default '3',"option1_description" text,"option1_total" text,"option1_fee" text,"option2_description" text,"option2_total" text,"option2_fee" text,"option3_description" text,"option3_total" text,"option3_fee" text,"notes" text,"status" text default 'draft',"recipient_email" text,"sign_token" text unique,"token_expires_at" timestamptz,"pdf_path" text,"signed_pdf_path" text,"signed_name" text,"signed_title" text,"signature_image_path" text,"signed_at" timestamptz,"signed_ip" text,"signed_user_agent" text,"email_status" text,"created_by" uuid,"created_at" timestamptz default now(),"updated_at" timestamptz default now());
create table if not exists "load_pro_aliases" ("id" bigint generated always as identity primary key,"load_id" uuid not null,"alias" text not null unique,"created_at" timestamptz default now());
create table if not exists "tracking_id_aliases" ("old_tracking_id" text primary key,"load_id" uuid not null,"created_at" timestamptz default now());
create table if not exists "public_track_lookup_hits" ("ip_hash" text not null,"minute_bucket" bigint not null, primary key (ip_hash, minute_bucket));
create table if not exists "geocode_cache" ("q" text primary key,"lat" double precision not null,"lng" double precision not null,"updated_at" timestamptz default now());
create table if not exists "email_guard" ("id" int primary key,"cooldown_until" timestamptz,"reason" text,"updated_at" timestamptz default now());
create table if not exists "keepalive" ("id" int primary key,"pinged_at" timestamptz);

do $$
declare t text;
begin
  foreach t in array array['agreements','audit_events','carrier_upload_tokens','carriers','company_profile','contact_messages','dispatch_agreements','document_templates','documents','drivers','email_guard','equipment','geocode_cache','job_log','keepalive','load_pro_aliases','load_stops','loads','profiles','public_track_lookup_hits','rate_cons','ratecons','test_checklist_results','tracking_events','tracking_id_aliases','user_roles'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_staff', t);
    execute format('create policy %I on %I for all to authenticated using (exists (select 1 from user_roles where user_roles.user_id = auth.uid())) with check (exists (select 1 from user_roles where user_roles.user_id = auth.uid()))', t || '_staff', t);
  end loop;
end $$;

drop policy if exists contact_messages_anon on contact_messages;create policy contact_messages_anon on contact_messages for insert to anon with check (true);
insert into storage.buckets (id, name, public) values ('documents','documents', false) on conflict (id) do nothing;
drop policy if exists documents_staff on storage.objects;create policy documents_staff on storage.objects for all to authenticated using (bucket_id = 'documents' and exists (select 1 from user_roles where user_roles.user_id = auth.uid())) with check (bucket_id = 'documents' and exists (select 1 from user_roles where user_roles.user_id = auth.uid()));

create or replace function audit_row() returns trigger language plpgsql as $fn$
begin
  insert into audit_events (actor_id, entity_type, entity_id, action)
  values (auth.uid(), tg_table_name, coalesce(new.id::text, old.id::text),
    case when tg_op = 'INSERT' then 'insert' when tg_op = 'UPDATE' then 'update' else 'delete' end);
  return coalesce(new, old);
end $fn$;
do $$
declare t text;
begin
  foreach t in array array['loads','carriers','drivers','equipment','documents','ratecons','rate_cons','agreements','dispatch_agreements','carrier_agreement_submissions','user_roles','company_profile'] loop
    execute format('drop trigger if exists %I on %I', t || '_audit', t);
    execute format('create trigger %I after insert or update or delete on %I for each row execute function audit_row()', t || '_audit', t);
  end loop;
end $$;


create or replace function get_public_tracking(p_identifier text) returns jsonb language plpgsql stable as $fn$
declare r record; o jsonb;
begin
  select l.*, c.legal_name as carrier_name, c.dot_number as carrier_dot, e.truck_number, e.equipment_type,
    (select count(*) from documents d where d.load_id = l.id and d.doc_type = 'bol') > 0 as bol_on_file
  into r from loads l left join carriers c on c.id = l.carrier_id left join equipment e on e.id = l.equipment_id
  where upper(l.tracking_id) = upper(p_identifier) or (l.pro_number is not null and upper(l.pro_number) = upper(p_identifier))
     or l.id in (select load_id from load_pro_aliases where upper(alias) = upper(p_identifier))
     or l.id in (select load_id from tracking_id_aliases where upper(old_tracking_id) = upper(p_identifier))
  limit 1;
  if r is null then return null; end if;
  select jsonb_build_object('tracking_id', r.tracking_id, 'status', r.status, 'start_date', r.start_date,
    'miles_total', r.miles, 'equipment_type', r.equipment_type, 'bol_on_file', r.bol_on_file,
    'carrier_name', r.carrier_name, 'dot_number', coalesce(r.carrier_dot, r.dot_number), 'truck_number', r.truck_number,
    'outbound_route', r.outbound_route, 'return_route', r.return_route, 'pickup_address', r.pickup_address,
    'delivery_address', r.delivery_address, 'miles_per_side', r.miles_per_side, 'round_trip_miles', r.round_trip_miles,
    'cargo_description', r.cargo_description, 'cargo_weight', r.cargo_weight, 'outbound_weight', r.outbound_weight,
    'backhaul_weight', r.backhaul_weight, 'contract_type', r.contract_type, 'contract_details', r.contract_details,
    'contract_purpose', r.contract_purpose, 'refundable_status', r.refundable_status,
    'applies_toward_contract', r.applies_toward_contract, 'slot_fee_status', r.slot_fee_status,
    'slot_fee_cents', r.slot_fee_cents, 'trips_per_week', r.trips_per_week, 'trips_per_week_text', r.trips_per_week_text,
    'round_trip_rate_cents', r.round_trip_rate_cents, 'round_trip_rate_text', r.round_trip_rate_text,
    'stops', coalesce((select jsonb_agg(jsonb_build_object('leg', s.leg,'stop_order', s.stop_order,'stop_type', s.stop_type,'address', s.address,'city', s.city,'state', s.state,'zip', s.zip,'appointment_start', s.appointment_start,'appointment_end', s.appointment_end,'mileage', s.mileage) order by s.leg, s.stop_order) from load_stops s where s.load_id = r.id), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object('event_type', coalesce(t.event_type,'status'),'status', t.status,'location_text', t.location_text,'occurred_at', t.occurred_at) order by t.occurred_at) from tracking_events t where t.load_id = r.id and t.is_public), '[]'::jsonb))
  into o;
  return o;
end $fn$;

create or replace function public_track_check_rate_limit(p_ip_hash text) returns boolean language plpgsql as $fn$
declare n int; b bigint := (extract(epoch from now())/60)::bigint;
begin
  select count(*) into n from public_track_lookup_hits where ip_hash = p_ip_hash and minute_bucket = b;
  if n > 30 then return false; end if;
  insert into public_track_lookup_hits (ip_hash, minute_bucket) values (p_ip_hash, b);
  return true;
end $fn$;

create or replace function claim_ratecon_generation(p_ratecon_id uuid) returns setof ratecons language sql as $fn$
  update ratecons set status = 'generating' where id = p_ratecon_id and status in ('draft','pending') returning * $fn$;
create or replace function claim_ratecon_send(p_ratecon_id uuid) returns setof ratecons language sql as $fn$
  update ratecons set status = 'sending' where id = p_ratecon_id and pdf_path is not null and status in ('ready','generated') returning * $fn$;
create or replace function claim_ratecon_signature(p_token text) returns setof ratecons language sql as $fn$
  update ratecons set status = 'signing' where sign_token = p_token and signed_at is null returning * $fn$;
create or replace function set_load_rates(p_load_id uuid, p_round_trip_rate_cents bigint, p_slot_fee_cents bigint default null) returns boolean language sql as $fn$
  update loads set round_trip_rate_cents = p_round_trip_rate_cents, slot_fee_cents = coalesce(p_slot_fee_cents, slot_fee_cents) where id = p_load_id; select true $fn$;
create or replace function set_rate_con_payment_status(p_rate_con_id uuid, p_status text) returns boolean language sql as $fn$
  update rate_cons set payment_status = p_status where id = p_rate_con_id; select true $fn$;
