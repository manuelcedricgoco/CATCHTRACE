import type { LocalDatabase } from './database';
import { formatCelsius, formatDateTime, formatKg } from './format';
import { label } from './options';

const NAMES: Record<string, string> = {
  name: 'Name', operator_type: 'Type', registration_number: 'Registration number', contact_number: 'Contact number', address: 'Address', is_active: 'Active', remarks: 'Remarks',
  operator_uuid: 'Operator', vessel_type: 'Type', fishing_gear: 'Fishing gear', gross_tonnage: 'Gross tonnage', common_name: 'Common name', local_name: 'Local name', scientific_name: 'Scientific name',
  description: 'Description', histamine_forming: 'Can form histamine', ice_shelf_life_days: 'Shelf life on ice (days)', species_uuid: 'Species', product_condition: 'Condition', min_celsius: 'Minimum', max_celsius: 'Maximum',
  critical_celsius: 'Critical above', source_reference: 'Source', type: 'Type', latitude: 'Latitude', longitude: 'Longitude', accuracy_m: 'Accuracy (m)', code: 'Code', location_uuid: 'Location', storage_type: 'Type',
  capacity_kg: 'Capacity', vessel_uuid: 'Vessel', caught_at: 'Caught on', quantity_kg: 'Weight', origin_location_uuid: 'Fishing area', landing_location_uuid: 'Landing site', recipient_name: 'Recipient', recipient_contact: 'Contact number',
  destination_location_uuid: 'Destination', vehicle: 'Vehicle', status: 'Status', scheduled_at: 'Scheduled', dispatched_at: 'Dispatched', delivered_at: 'Delivered', received_by: 'Received by', delivered_quantity_kg: 'Accepted',
};

export const fieldName = (key: string): string => NAMES[key] ?? key.replace(/_(uuid|id|kg|at)$/, '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());

const TABLES: Record<string, [string, string]> = {
  operator_uuid: ['operators', 'name'], vessel_uuid: ['vessels', 'name'], species_uuid: ['fish_species', 'common_name'], location_uuid: ['locations', 'name'], origin_location_uuid: ['locations', 'name'],
  landing_location_uuid: ['locations', 'name'], destination_location_uuid: ['locations', 'name'], source_location_uuid: ['locations', 'name'], batch_uuid: ['catch_batches', 'batch_code'], facility_uuid: ['storage_facilities', 'name'],
};
const YES_NO = ['is_active', 'histamine_forming', 'capacity_override'];

/** A stored value as a person would say it. */
export async function fieldValue(db: LocalDatabase, key: string, value: unknown): Promise<string> {
  if (value === null || value === undefined || value === '') return 'Empty';
  if (TABLES[key]) return (await db.first<{ name: string }>(`SELECT ${TABLES[key][1]} AS name FROM ${TABLES[key][0]} WHERE uuid = ?`, [String(value)]))?.name ?? 'Unknown record';
  if (YES_NO.includes(key)) return Number(value) ? 'Yes' : 'No';
  if (key.endsWith('_at')) return formatDateTime(String(value));
  if (key.endsWith('_kg')) return formatKg(Number(value));
  if (key.endsWith('celsius')) return formatCelsius(Number(value));
  return label(String(value));
}
