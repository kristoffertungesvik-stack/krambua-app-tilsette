export type Role = 'owner' | 'manager' | 'staff';
export type EntryStatus = 'open' | 'submitted' | 'approved' | 'rejected' | 'locked';
export type Geo = 'off' | 'inside' | 'outside' | 'uncertain' | 'unavailable';
export interface Org { id: string; name: string; timezone: string; breaks_paid: boolean; use_breaks: boolean; late_after_min: number; early_in_min: number; evening_from: string; gps_enabled: boolean; gps_assessment: string | null; gps_assessed_on: string | null; gps_max_accuracy_m: number }
export interface Member { id: string; organization_id: string; user_id: string | null; display_name: string; role: Role; status: 'active' | 'disabled' }
export interface Break { id: string; started_at: string; ended_at: string | null }
export interface Entry { id: string; member_id: string; shift_id: string | null; started_at: string; ended_at: string | null; manual_break_min: number; status: EntryStatus; source: 'clock' | 'manual' | 'import'; geo_in: Geo; geo_out: Geo | null; note: string | null; edited: boolean; decision_comment: string | null; decided_at: string | null; decided_by: string | null; self_approved: boolean; breaks: Break[] }
export interface Shift { id: string; member_id: string | null; starts_at: string; ends_at: string; note: string | null; published: boolean }
export interface Task { id: string; title: string; detail: string | null; weekday: number; part: 'day' | 'evening' | null; important: boolean; cleaning: boolean; sort: number }
export interface Done { id: string; task_id: string | null; title: string; day: string; member_id: string | null; done_by_name: string; completed_at: string }
export interface Invitation { id: string; member_id: string; email: string; expires_at: string; accepted_at: string | null; revoked_at: string | null }
export interface Location { id: string; name: string; address: string | null; lat: number | null; lng: number | null; radius_m: number; active: boolean }
export type SwapStatus = 'offered' | 'asked' | 'waiting' | 'approved' | 'declined' | 'rejected' | 'cancelled';
export interface Swap { id: string; status: SwapStatus; to_all: boolean; from_member: string | null; to_member: string | null; comment: string | null; updated_at: string; shift_id: string; s_from: string; s_to: string; return_shift_id: string | null; r_from: string | null; r_to: string | null }
export interface Room { room_id: string; kind: 'group' | 'direct'; other_id: string | null; last_body: string | null; last_at: string | null; last_by: string | null; last_deleted: boolean | null; unread: number }
export interface Msg { id: string; member_id: string; body: string; important: boolean; created_at: string; deleted_at: string | null }
export interface Order { id: string; name: string; ean: string | null; added_by: string | null; added_by_name: string; added_at: string; ordered_by_name: string | null; ordered_at: string | null }
