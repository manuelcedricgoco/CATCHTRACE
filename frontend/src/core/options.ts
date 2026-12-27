/** Wording for stored values. Keys match app/Support/Options.php on the server. */
export const LABELS: Record<string, string> = {
  individual: 'Individual fisher', cooperative: 'Cooperative or group', company: 'Company',
  non_motorized: 'Non-motorized', motorized: 'Motorized', commercial: 'Commercial',
  catch_area: 'Catch area', landing_site: 'Landing site', storage: 'Storage', delivery_destination: 'Delivery destination',
  ice_box: 'Ice box', chiller: 'Chiller', cold_room: 'Cold room', freezer: 'Freezer',
  fresh_chilled: 'Fresh, chilled', frozen: 'Frozen',
  product_core: 'Inside the fish', storage_air: 'Storage air', transport_air: 'Vehicle air',
  manual: 'Manual', sensor: 'Sensor',
  icing: 'Icing', re_icing: 'Re-icing', washing: 'Washing', sorting: 'Sorting', gutting: 'Gutting', packing: 'Packing', freezing: 'Freezing', thawing: 'Thawing', loading: 'Loading', unloading: 'Unloading', other: 'Other',
  satisfactory: 'Satisfactory', needs_attention: 'Needs attention',
  good: 'Good', acceptable: 'Acceptable', poor: 'Poor', rejected: 'Rejected',
  fresh: 'Fresh', slightly_changed: 'Slightly changed', deteriorated: 'Deteriorated',
  registration: 'Registered', landing: 'Landing', transfer: 'Transfer', dispatch: 'Dispatch', delivery: 'Delivery', return: 'Return',
  registered: 'Registered', landed: 'Landed', in_storage: 'In storage', in_transit: 'In transit', partially_delivered: 'Partly delivered', delivered: 'Delivered',
  scheduled: 'Scheduled', returned: 'Returned', cancelled: 'Cancelled',
  within: 'Within reference', warning: 'Warning', critical: 'Critical', no_reference: 'No reference',
  low: 'Low', moderate: 'Moderate', high: 'High',
  rule_based: 'Rule-based', machine_learning: 'Machine learning',
  administrator: 'Administrator', operator: 'Operator', field_inspector: 'Field Inspector',
  synced: 'Synchronized', pending: 'Waiting to sync', failed: 'Not accepted', conflict: 'Conflict',
};

export const label = (value: string | null | undefined): string => (value ? (LABELS[value] ?? value.replace(/_/g, ' ')) : '');

const list = (...values: string[]) => values.map((value) => ({ value, label: label(value) }));

export const OPTIONS = {
  operatorTypes: list('individual', 'cooperative', 'company'),
  vesselTypes: list('non_motorized', 'motorized', 'commercial'),
  locationTypes: list('catch_area', 'landing_site', 'storage', 'delivery_destination'),
  storageTypes: list('ice_box', 'chiller', 'cold_room', 'freezer'),
  conditions: list('fresh_chilled', 'frozen'),
  measurementPoints: list('product_core', 'storage_air', 'transport_air'),
  methods: list('manual', 'sensor'),
  activities: list('icing', 're_icing', 'washing', 'sorting', 'gutting', 'packing', 'freezing', 'thawing', 'loading', 'unloading', 'other'),
  handlingConditions: list('satisfactory', 'needs_attention'),
  grades: list('good', 'acceptable', 'poor', 'rejected'),
  sensory: list('fresh', 'slightly_changed', 'deteriorated'),
  roles: list('administrator', 'operator', 'field_inspector'),
  batchStatuses: list('registered', 'landed', 'in_storage', 'in_transit', 'partially_delivered', 'delivered'),
  deliveryStatuses: list('scheduled', 'in_transit', 'delivered', 'returned', 'cancelled'),
};
