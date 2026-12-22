import { Trophy, Users } from 'lucide-react';

/** Sub menu Data Customer (sama dengan sub menu di sidebar). */
export const CUSTOMER_TABS = [
  { href: '/customers', label: 'Semua Customer', icon: Users },
  { href: '/customers/top', label: 'Top Customer', icon: Trophy },
] as const;
