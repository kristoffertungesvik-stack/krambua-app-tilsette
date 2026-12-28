export type Role = 'owner' | 'manager' | 'staff';
export type EntryStatus = 'open' | 'submitted' | 'approved' | 'rejected' | 'locked';
export type Geo = 'off' | 'inside' | 'outside' | 'uncertain' | 'unavailable';
export interface Org { id: string; name: string; timezone: string; breaks_paid: boolean; late_after_min: number; early_in_min: number; evening_from: string; gps_enabled: boolean; gps_assessment: string | null; gps_assessed_on: string | null; gps_max_accuracy_m: number }
export interface Member { id: string; organization_id: string; user_id: string | null; display_name: string; role: Role; status: 'active' | 'disabled' }
export interface Break { id: string; started_at: string; ended_at: string | null }
export interface Entry { id: string; member_id: string; shift_id: string | null; started_at: string; ended_at: string | null; manual_break_min: number; status: EntryStatus; source: 'clock' | 'manual' | 'import'; geo_in: Geo; geo_out: Geo | null; note: string | null; edited: boolean; decision_comment: string | null; decided_at: string | null; decided_by: string | null; self_approved: boolean; breaks: Break[] }
export interface Shift { id: string; member_id: string | null; starts_at: string; ends_at: string; note: string | null; published: boolean }
export interface Task { id: string; title: string; detail: string | null; weekday: number; part: 'day' | 'evening' | null; important: boolean; cleaning: boolean; sort: number }
export interface Done { id: string; task_id: string | null; title: string; day: string; member_id: string | null; done_by_name: string; completed_at: string }
export interface Invitation { id: string; member_id: string; email: string; expires_at: string; accepted_at: string | null; revoked_at: string | null }
export interface Location { id: string; name: string; address: string | null; lat: number | null; lng: number | null; radius_m: number; active: boolean }
