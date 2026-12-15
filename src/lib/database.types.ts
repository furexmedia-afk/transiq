/**
 * Hand-written types for the app schema (kept in sync with
 * supabase/migrations/). Regenerate from a live project if desired with:
 *   supabase gen types typescript --linked > src/lib/database.types.ts
 */

export type AppRole = 'owner' | 'dispatch' | 'billing'
export type LoadStatus = 'booked' | 'in_transit' | 'delivered'
export type StopLeg = 'outbound' | 'return'
export type StopType = 'pickup' | 'delivery'
export type DocumentType = 'bol' | 'pod' | 'ratecon' | 'master_agreement' | 'other' | 'w9' | 'insurance_certificate'
export type ReviewStatus = 'pending' | 'reviewed' | 'rejected'
export type AgreementStatus = 'draft' | 'sent' | 'signed' | 'voided'
export type RateconStatus = 'draft' | 'issued' | 'signed' | 'superseded' | 'voided'
export type DocumentTemplateType = 'master_agreement' | 'ratecon'

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string | null
          full_name: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          email?: string | null
          full_name?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          email?: string | null
          full_name?: string
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: number
          user_id: string
          role: AppRole
          created_at: string
        }
        Insert: {
          id?: number
          user_id: string
          role: AppRole
          created_at?: string
        }
        Update: {
          role?: AppRole
        }
        Relationships: []
      }
      carriers: {
        Row: {
          id: string
          legal_name: string
          mc_number: string | null
          dot_number: string | null
          address: string | null
          phone: string | null
          email: string | null
          contact_name: string | null
          insurance_expiry: string | null
          created_at: string
        }
        Insert: {
          id?: string
          legal_name: string
          mc_number?: string | null
          dot_number?: string | null
          address?: string | null
          phone?: string | null
          email?: string | null
          contact_name?: string | null
          insurance_expiry?: string | null
          created_at?: string
        }
        Update: Partial<Database['public']['Tables']['carriers']['Insert']>
        Relationships: []
      }
      drivers: {
        Row: {
          id: string
          carrier_id: string
          name: string
          phone: string | null
          license_info: string | null
        }
        Insert: {
          id?: string
          carrier_id: string
          name: string
          phone?: string | null
          license_info?: string | null
        }
        Update: Partial<Database['public']['Tables']['drivers']['Insert']>
        Relationships: []
      }
      equipment: {
        Row: {
          id: string
          carrier_id: string
          truck_number: string | null
          trailer_number: string | null
          equipment_type: string | null
        }
        Insert: {
          id?: string
          carrier_id: string
          truck_number?: string | null
          trailer_number?: string | null
          equipment_type?: string | null
        }
        Update: Partial<Database['public']['Tables']['equipment']['Insert']>
        Relationships: []
      }
      loads: {
        Row: {
          id: string
          tracking_id: string
          pro_number: string | null
          status: LoadStatus
          carrier_id: string | null
          driver_id: string | null
          equipment_id: string | null
          dot_number: string | null
          cargo_description: string | null
          cargo_weight: number | null
          start_date: string | null
          trips_per_week: number | null
          round_trip_rate_cents: number
          slot_fee_cents: number | null
          contract_details: string | null
          notes: string | null
          carrier_name: string | null
          driver_name: string | null
          truck_number: string | null
          outbound_route: string | null
          return_route: string | null
          pickup_address: string | null
          delivery_address: string | null
          miles_per_side: string | null
          round_trip_miles: string | null
          outbound_weight: string | null
          backhaul_weight: string | null
          contract_type: string | null
          contract_purpose: string | null
          refundable_status: string | null
          applies_toward_contract: string | null
          slot_fee_status: string | null
          trips_per_week_text: string | null
          round_trip_rate_text: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          tracking_id?: string
          pro_number?: string | null
          status?: LoadStatus
          carrier_id?: string | null
          driver_id?: string | null
          equipment_id?: string | null
          dot_number?: string | null
          cargo_description?: string | null
          cargo_weight?: number | null
          start_date?: string | null
          trips_per_week?: number | null
          round_trip_rate_cents?: number
          slot_fee_cents?: number | null
          contract_details?: string | null
          notes?: string | null
          carrier_name?: string | null
          driver_name?: string | null
          truck_number?: string | null
          outbound_route?: string | null
          return_route?: string | null
          pickup_address?: string | null
          delivery_address?: string | null
          miles_per_side?: string | null
          round_trip_miles?: string | null
          outbound_weight?: string | null
          backhaul_weight?: string | null
          contract_type?: string | null
          contract_purpose?: string | null
          refundable_status?: string | null
          applies_toward_contract?: string | null
          slot_fee_status?: string | null
          trips_per_week_text?: string | null
          round_trip_rate_text?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Database['public']['Tables']['loads']['Insert']>
        Relationships: []
      }
      load_stops: {
        Row: {
          id: number
          load_id: string
          leg: StopLeg
          stop_order: number
          stop_type: StopType
          facility_name: string | null
          address: string | null
          city: string | null
          state: string | null
          zip: string | null
          appointment_start: string | null
          appointment_end: string | null
          mileage: number | null
        }
        Insert: {
          id?: number
          load_id: string
          leg: StopLeg
          stop_order: number
          stop_type: StopType
          facility_name?: string | null
          address?: string | null
          city?: string | null
          state?: string | null
          zip?: string | null
          appointment_start?: string | null
          appointment_end?: string | null
          mileage?: number | null
        }
        Update: Partial<Database['public']['Tables']['load_stops']['Insert']>
        Relationships: []
      }
      tracking_events: {
        Row: {
          id: number
          load_id: string
          event_type: string
          status: string | null
          location_text: string | null
          note: string | null
          occurred_at: string
          is_public: boolean
          created_by: string | null
        }
        Insert: {
          id?: number
          load_id: string
          event_type: string
          status?: string | null
          location_text?: string | null
          note?: string | null
          occurred_at?: string
          is_public?: boolean
          created_by?: string | null
        }
        Update: {
          event_type?: string
          status?: string | null
          location_text?: string | null
          note?: string | null
          occurred_at?: string
          is_public?: boolean
        }
        Relationships: []
      }
      documents: {
        Row: {
          id: string
          load_id: string | null
          carrier_id: string | null
          doc_type: DocumentType
          version: number
          storage_path: string
          uploaded_by: string | null
          review_status: ReviewStatus
          created_at: string
        }
        Insert: {
          id?: string
          load_id?: string | null
          carrier_id?: string | null
          doc_type: DocumentType
          version?: number
          storage_path: string
          uploaded_by?: string | null
          review_status?: ReviewStatus
          created_at?: string
        }
        Update: {
          review_status?: ReviewStatus
          storage_path?: string
        }
        Relationships: []
      }
      carrier_upload_tokens: {
        Row: {
          id: string
          token: string
          load_id: string
          carrier_id: string
          expires_at: string
          created_by: string | null
          created_at: string
          revoked_at: string | null
        }
        Insert: {
          id?: string
          token: string
          load_id: string
          carrier_id: string
          expires_at: string
          created_by?: string | null
          created_at?: string
          revoked_at?: string | null
        }
        Update: {
          expires_at?: string
          revoked_at?: string | null
        }
        Relationships: []
      }
      document_templates: {
        Row: {
          id: string
          type: DocumentTemplateType
          name: string
          version: number
          body_html: string
          is_active: boolean
          created_by: string | null
          created_at: string
        }
        Insert: {
          id?: string
          type: DocumentTemplateType
          name: string
          version: number
          body_html: string
          is_active?: boolean
          created_by?: string | null
          created_at?: string
        }
        Update: {
          is_active?: boolean
          body_html?: string
          name?: string
        }
        Relationships: []
      }
      company_profile: {
        Row: {
          id: boolean
          legal_name: string
          address: string
          phone: string
          email: string
          updated_by: string | null
          updated_at: string
          email_phone_1: string
          email_phone_2: string
          email_onboarding: string
          email_billing: string
          dispatch_label: string
          dispatch_phone: string
          dispatch_email: string
          sign_link_ttl_days: number
        }
        Insert: {
          id?: boolean
          legal_name: string
          address: string
          phone?: string
          email?: string
          updated_by?: string | null
          updated_at?: string
          email_phone_1?: string
          email_phone_2?: string
          email_onboarding?: string
          email_billing?: string
          dispatch_label?: string
          dispatch_phone?: string
          dispatch_email?: string
          sign_link_ttl_days?: number
        }
        Update: {
          legal_name?: string
          address?: string
          phone?: string
          email?: string
          updated_by?: string | null
          updated_at?: string
          email_phone_1?: string
          email_phone_2?: string
          email_onboarding?: string
          email_billing?: string
          dispatch_label?: string
          dispatch_phone?: string
          dispatch_email?: string
          sign_link_ttl_days?: number
        }
        Relationships: []
      }
      agreements: {
        Row: {
          id: string
          carrier_id: string
          template_id: string
          template_version: number
          field_snapshot: Record<string, unknown>
          status: AgreementStatus
          sign_token: string | null
          token_expires_at: string | null
          pdf_path: string | null
          signed_pdf_path: string | null
          signed_name: string | null
          signed_title: string | null
          signed_at: string | null
          signed_ip: string | null
          signed_user_agent: string | null
          signed_sha256: string | null
          revision: number
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          carrier_id: string
          template_id: string
          template_version: number
          field_snapshot?: Record<string, unknown>
          status?: AgreementStatus
          sign_token?: string | null
          token_expires_at?: string | null
          pdf_path?: string | null
          signed_pdf_path?: string | null
          revision?: number
          created_by?: string | null
          created_at?: string
        }
        Update: {
          status?: AgreementStatus
          sign_token?: string | null
          token_expires_at?: string | null
          pdf_path?: string | null
          signed_pdf_path?: string | null
          revision?: number
        }
        Relationships: []
      }
      ratecons: {
        Row: {
          id: string
          load_id: string | null
          carrier_id: string | null
          pro_number: string | null
          revision: number
          template_version: number
          field_snapshot: Record<string, unknown>
          status: RateconStatus
          doc_id: string
          pdf_path: string | null
          signed_pdf_path: string | null
          sign_token: string | null
          token_expires_at: string | null
          sign_token_revision: number | null
          issued_at: string | null
          signed_at: string | null
          signer_name: string | null
          signer_ip: string | null
          signer_user_agent: string | null
          signature_image_path: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          load_id?: string | null
          carrier_id?: string | null
          pro_number?: string | null
          revision?: number
          template_version: number
          field_snapshot?: Record<string, unknown>
          status?: RateconStatus
          doc_id?: string
          pdf_path?: string | null
          signed_pdf_path?: string | null
          sign_token?: string | null
          token_expires_at?: string | null
          sign_token_revision?: number | null
          issued_at?: string | null
          signed_at?: string | null
          signer_name?: string | null
          signer_ip?: string | null
          signer_user_agent?: string | null
          signature_image_path?: string | null
          created_by?: string | null
          created_at?: string
        }
        Update: {
          pro_number?: string | null
          revision?: number
          template_version?: number
          field_snapshot?: Record<string, unknown>
          status?: RateconStatus
          pdf_path?: string | null
          signed_pdf_path?: string | null
          sign_token?: string | null
          token_expires_at?: string | null
          sign_token_revision?: number | null
          issued_at?: string | null
          signed_at?: string | null
          signer_name?: string | null
          signer_ip?: string | null
          signer_user_agent?: string | null
          signature_image_path?: string | null
        }
        Relationships: []
      }
      audit_events: {
        Row: {
          id: number
          actor_id: string | null
          entity_type: string
          entity_id: string
          action: string
          details: Record<string, unknown>
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      job_log: {
        Row: {
          id: number
          type: 'agreement_email' | 'ratecon_email' | 'signed_copy_email' | 'delivery_email'
          related_id: string | null
          related_type: string | null
          recipient: string | null
          status: 'pending' | 'succeeded' | 'failed' | 'missing_secret'
          attempts: number
          error: string | null
          idempotency_key: string | null
          meta: Record<string, unknown>
          actor: string | null
          created_at: string
          updated_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      test_checklist_results: {
        Row: {
          id: number
          step_key: string
          status: 'pending' | 'pass' | 'fail'
          notes: string
          checked_by: string | null
          checked_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          step_key: string
          status?: 'pending' | 'pass' | 'fail'
          notes?: string
          checked_by?: string | null
          checked_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: number
          step_key?: string
          status?: 'pending' | 'pass' | 'fail'
          notes?: string
          checked_by?: string | null
          checked_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'test_checklist_results_checked_by_fkey'
            columns: ['checked_by']
            isOneToOne: false
            referencedRelation: 'profiles'
            referencedColumns: ['id']
          },
        ]
      }
      rate_cons: {
        Row: {
          id: string
          load_id: string
          doc_id: string
          date_of_lines: string | null
          size_type: string | null
          pieces: number | null
          description: string | null
          load_weight_lbs: number | null
          hot_load: string
          line_haul_rate_cents: number | null
          total_rate_cents: number | null
          outbound_hours: string | null
          outbound_contact: string | null
          outbound_appointment_date: string | null
          outbound_appointment_time: string | null
          outbound_pieces: number | null
          outbound_weight_lbs: number | null
          dispatch_notes: string | null
          return_hours: string | null
          return_contact: string | null
          return_appointment_date: string | null
          return_appointment_time: string | null
          return_pieces: number | null
          return_weight_lbs: number | null
          special_instructions: string | null
          remarks: string | null
          signature_carrier: string | null
          signature_date: string | null
          recipient_email: string | null
          pdf_path: string | null
          payment_status: string
          paid_at: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          load_id: string
          doc_id?: string
          date_of_lines?: string | null
          size_type?: string | null
          pieces?: number | null
          description?: string | null
          load_weight_lbs?: number | null
          hot_load?: string
          line_haul_rate_cents?: number | null
          total_rate_cents?: number | null
          outbound_hours?: string | null
          outbound_contact?: string | null
          outbound_appointment_date?: string | null
          outbound_appointment_time?: string | null
          outbound_pieces?: number | null
          outbound_weight_lbs?: number | null
          dispatch_notes?: string | null
          return_hours?: string | null
          return_contact?: string | null
          return_appointment_date?: string | null
          return_appointment_time?: string | null
          return_pieces?: number | null
          return_weight_lbs?: number | null
          special_instructions?: string | null
          remarks?: string | null
          signature_carrier?: string | null
          signature_date?: string | null
          recipient_email?: string | null
          pdf_path?: string | null
          payment_status?: string
          paid_at?: string | null
          created_by?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Database['public']['Tables']['rate_cons']['Insert']>
        Relationships: []
      }
      contact_messages: {
        Row: {
          id: number
          name: string
          email: string
          phone: string
          subject: string
          message: string
          status: string
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: number
          name: string
          email: string
          phone: string
          subject?: string
          message: string
          status?: string
          created_at?: string
          updated_at?: string
        }
        Update: {
          subject?: string
          message?: string
          status?: string
        }
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      has_role: { Args: { user_id: string; role: AppRole }; Returns: boolean }
      is_staff: { Args: Record<string, never>; Returns: boolean }
      get_public_tracking: { Args: { p_identifier: string }; Returns: PublicTrackingPayload | null }
      set_load_rates: {
        Args: { p_load_id: string; p_round_trip_rate_cents: number; p_slot_fee_cents?: number | null }
        Returns: boolean
      }
      set_rate_con_payment_status: {
        Args: { p_rate_con_id: string; p_status: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: AppRole
      load_status: LoadStatus
      stop_leg: StopLeg
      stop_type: StopType
      document_type: DocumentType
      review_status: ReviewStatus
    }
    CompositeTypes: Record<string, never>
  }
}

/** Whitelist returned by public.get_public_tracking.
 *  2026-12-01: owner-approved full detail (legacy PHP parity). */
export interface PublicTrackingPayload {
  tracking_id: string
  status: LoadStatus
  start_date: string | null
  miles_total: number | null
  equipment_type: string | null
  bol_on_file: boolean
  carrier_name?: string | null
  dot_number?: string | null
  truck_number?: string | null
  outbound_route?: string | null
  return_route?: string | null
  pickup_address?: string | null
  delivery_address?: string | null
  miles_per_side?: string | null
  round_trip_miles?: string | null
  cargo_description?: string | null
  cargo_weight?: number | null
  outbound_weight?: string | null
  backhaul_weight?: string | null
  contract_type?: string | null
  contract_details?: string | null
  contract_purpose?: string | null
  refundable_status?: string | null
  applies_toward_contract?: string | null
  slot_fee_status?: string | null
  slot_fee_cents?: number | null
  trips_per_week?: number | null
  trips_per_week_text?: string | null
  round_trip_rate_cents?: number | null
  round_trip_rate_text?: string | null
  /** Stored coordinates, resolved server-side and cached — never geocoded in the browser. */
  pickup_coords?: { lat: number; lng: number } | null
  delivery_coords?: { lat: number; lng: number } | null
  stops: Array<{
    leg: StopLeg
    stop_order: number
    stop_type: StopType
    address?: string | null
    city: string | null
    state: string | null
    zip?: string | null
    appointment_start: string | null
    appointment_end: string | null
    mileage: number | null
  }>
  events: Array<{
    event_type: string
    status: string | null
    location_text: string | null
    occurred_at: string
  }>
}
