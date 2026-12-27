import type { Role } from './types';

const ALL: Role[] = ['administrator', 'operator', 'field_inspector'];
const STAFF: Role[] = ['administrator', 'operator'];
const ADMIN: Role[] = ['administrator'];

/** What to show. The server checks every action again, so hiding a button is never the protection. */
const RULES = {
  'operators.write': STAFF, 'vessels.write': STAFF, 'batches.write': STAFF, 'movements.create': STAFF, 'deliveries.write': STAFF,
  'species.write': ADMIN, 'facilities.write': ADMIN, 'records.delete': ADMIN, 'capacity.override': ADMIN,
  'locations.create': ALL, 'locations.edit': STAFF, 'temperatures.create': ALL, 'handling.create': ALL,
  'inspections.create': ['administrator', 'field_inspector'] as Role[], 'inspections.verify': ADMIN,
  'reports.view': STAFF, 'accounts.manage': ADMIN, 'settings.manage': ADMIN, 'audit.view': ADMIN,
} satisfies Record<string, Role[]>;

export type Permission = keyof typeof RULES;

export const can = (role: Role | undefined, permission: Permission): boolean => role !== undefined && RULES[permission].includes(role);
