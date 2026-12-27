import { ArrowLeftRight, ClipboardCheck, Fish, Gauge, History, LayoutDashboard, type LucideIcon, Map as MapIcon, Package, RefreshCw, ScanLine, Settings, Ship, FileText, Thermometer, Truck, Users, UserCog, Warehouse } from 'lucide-react-native';
import type { Permission } from '@/core/permissions';

export interface NavItem { href: string; label: string; icon: LucideIcon; needs?: Permission; hint?: string }

export const NAV: { title: string; items: NavItem[] }[] = [
  { title: '', items: [{ href: '/', label: 'Dashboard', icon: LayoutDashboard }] },
  {
    title: 'Traceability',
    items: [
      { href: '/batches', label: 'Catch batches', icon: Package, hint: 'Register and trace catches' },
      { href: '/scan', label: 'Scan QR code', icon: ScanLine, hint: 'Open a batch from its label' },
      { href: '/movements', label: 'Movements', icon: ArrowLeftRight, hint: 'Landing, storage and transfers' },
      { href: '/deliveries', label: 'Deliveries', icon: Truck, hint: 'Dispatch and confirm' },
      { href: '/map', label: 'Map', icon: MapIcon, hint: 'Locations and where fish is' },
    ],
  },
  {
    title: 'Monitoring',
    items: [
      { href: '/temperatures', label: 'Temperatures', icon: Thermometer, hint: 'Cold-chain readings' },
      { href: '/inspections', label: 'Inspections', icon: ClipboardCheck, hint: 'Quality checks and handling' },
      { href: '/risk', label: 'Risk', icon: Gauge, hint: 'Batches that need attention' },
    ],
  },
  {
    title: 'Records',
    items: [
      { href: '/operators', label: 'Operators', icon: Users, hint: 'Fishers and groups' },
      { href: '/vessels', label: 'Vessels', icon: Ship, hint: 'Boats and their operators' },
      { href: '/species', label: 'Species', icon: Fish, hint: 'Species and temperature references' },
      { href: '/facilities', label: 'Facilities', icon: Warehouse, hint: 'Storage and other locations' },
      { href: '/reports', label: 'Reports', icon: FileText, needs: 'reports.view', hint: 'View, print and export' },
    ],
  },
  {
    title: 'System',
    items: [
      { href: '/sync', label: 'Synchronization', icon: RefreshCw, hint: 'Waiting changes and conflicts' },
      { href: '/accounts', label: 'Accounts', icon: UserCog, needs: 'accounts.manage', hint: 'Up to three people' },
      { href: '/settings', label: 'Settings', icon: Settings, needs: 'settings.manage', hint: 'Organization and risk rules' },
      { href: '/audit', label: 'Audit log', icon: History, needs: 'audit.view', hint: 'Who changed what' },
    ],
  },
];
