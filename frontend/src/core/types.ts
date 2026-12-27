export type Role = 'administrator' | 'operator' | 'field_inspector';

export interface Session {
  uuid: string;
  name: string;
  email: string;
  role: Role;
}

export type SyncStatus = 'synced' | 'pending' | 'failed' | 'conflict';

export interface BaseRecord {
  uuid: string;
  server_id: number | null;
  version: number;
  sync_status: SyncStatus;
  sync_error: string | null;
  created_by_uuid: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export type LocationType = 'catch_area' | 'landing_site' | 'storage' | 'delivery_destination';
export type MovementType = 'registration' | 'landing' | 'storage' | 'transfer' | 'dispatch' | 'delivery' | 'return';
export type BatchStatus = 'registered' | 'landed' | 'in_storage' | 'in_transit' | 'partially_delivered' | 'delivered';
export type DeliveryStatus = 'scheduled' | 'in_transit' | 'delivered' | 'returned' | 'cancelled';
export type Evaluation = 'within' | 'warning' | 'critical' | 'no_reference';
export type RiskLevel = 'low' | 'moderate' | 'high';

export interface Operator extends BaseRecord { name: string; operator_type: string; registration_number: string | null; contact_number: string | null; address: string | null; is_active: number; remarks: string | null }
export interface Vessel extends BaseRecord { operator_uuid: string; name: string; registration_number: string | null; vessel_type: string; fishing_gear: string | null; gross_tonnage: number | null; is_active: number; remarks: string | null }
export interface Species extends BaseRecord { common_name: string; local_name: string | null; scientific_name: string; description: string | null; histamine_forming: number; ice_shelf_life_days: number | null; is_active: number }
export interface Threshold extends BaseRecord { species_uuid: string | null; product_condition: string; min_celsius: number | null; max_celsius: number; critical_celsius: number | null; source_reference: string; is_active: number }
export interface Location extends BaseRecord { name: string; type: LocationType; latitude: number; longitude: number; accuracy_m: number | null; address: string | null; is_active: number; remarks: string | null }
export interface Facility extends BaseRecord { code: string; name: string; location_uuid: string; storage_type: string; capacity_kg: number; is_active: number; remarks: string | null }
export interface Batch extends BaseRecord { batch_code: string; species_uuid: string; operator_uuid: string; vessel_uuid: string | null; caught_at: string; quantity_kg: number; origin_location_uuid: string; landing_location_uuid: string; product_condition: string; status: BatchStatus; remarks: string | null }
export interface Delivery extends BaseRecord { delivery_code: string; recipient_name: string; recipient_contact: string | null; destination_location_uuid: string; vehicle: string | null; status: DeliveryStatus; scheduled_at: string; dispatched_at: string | null; delivered_at: string | null; received_by: string | null; remarks: string | null }
export interface DeliveryItem extends BaseRecord { delivery_uuid: string; batch_uuid: string; source_location_uuid: string; quantity_kg: number; delivered_quantity_kg: number | null }
export interface Movement extends BaseRecord { batch_uuid: string; type: MovementType; source_location_uuid: string | null; destination_location_uuid: string; delivery_item_uuid: string | null; quantity_kg: number; moved_at: string; capacity_override: number; override_reason: string | null; remarks: string | null }
export interface TemperatureLog extends BaseRecord { batch_uuid: string | null; facility_uuid: string | null; celsius: number; measurement_point: string; method: string; instrument: string | null; measured_at: string; threshold_min: number | null; threshold_max: number | null; threshold_critical: number | null; evaluation: Evaluation; remarks: string | null }
export interface HandlingLog extends BaseRecord { batch_uuid: string; activity: string; condition: string; handled_at: string; location_uuid: string | null; remarks: string | null }
export interface Inspection extends BaseRecord { batch_uuid: string | null; facility_uuid: string | null; inspected_at: string; grade: string; odor: string | null; eyes: string | null; gills: string | null; texture: string | null; latitude: number | null; longitude: number | null; remarks: string | null; verified_at: string | null }
export interface Attachment extends BaseRecord { subject_type: string; subject_uuid: string; mime_type: string; size_bytes: number; captured_at: string; local_uri: string | null }
export interface RiskFactor { key: string; label: string; detail: string; points?: number }
export interface RiskPrediction extends BaseRecord { batch_uuid: string; engine: string; model_version: string; risk_level: RiskLevel; score: number; probability: number | null; data_completeness: number; factors: string; inputs: string; predicted_at: string }
export interface Position { batch_uuid: string; location_uuid: string; state: 'on_hand' | 'in_transit' | 'delivered'; quantity_kg: number }

export interface OutboxRow {
  id: number;
  op_id: string;
  user_uuid: string;
  entity: string;
  action: string;
  uuid: string;
  label: string;
  payload: string;
  undo: string;
  base_version: number | null;
  status: 'pending' | 'sending' | 'failed' | 'conflict';
  attempts: number;
  error_code: string | null;
  error_message: string | null;
  conflict_uuid: string | null;
  server_snapshot: string | null;
  created_at: string;
}

/** A broken business rule, worded for the person using the app. */
export class RuleError extends Error {
  constructor(readonly code: string, message: string, readonly field?: string) {
    super(message);
  }
}
