/*
 * The side drawer's entries, in the web's order (ksetaria-web
 * src/utils/sidebarNav.js TOP_NAV_ITEMS and FOOTER_NAV_ITEMS). The web's
 * lucide icons are matched with SF Symbols on iOS and Material Symbols on
 * Android.
 */

import type { ComponentProps } from 'react';

import type { Icon } from '@/components/ui';

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;

export type NavHref =
  '/' | '/daily-logs' | '/routines' | '/reminders' | '/notes' | '/calendar' | '/insights';

export type NavItem = IconNames & { label: string; href: NavHref };

export const TOP_NAV_ITEMS: NavItem[] = [
  { label: 'Home', href: '/', ios: 'house', android: 'home' },
  { label: 'Daily Logs', href: '/daily-logs', ios: 'checklist', android: 'checklist' },
  { label: 'Routines', href: '/routines', ios: 'repeat', android: 'repeat' },
  { label: 'Reminders', href: '/reminders', ios: 'bell', android: 'notifications' },
  { label: 'Notes', href: '/notes', ios: 'square.and.pencil', android: 'edit_note' },
  { label: 'Calendar', href: '/calendar', ios: 'calendar', android: 'calendar_month' },
  { label: 'Insights & Summary', href: '/insights', ios: 'chart.bar', android: 'bar_chart' },
];

/** The foot of the drawer: two open a card, the last signs out. */
export const FOOTER_NAV_ITEMS = [
  { key: 'pass', label: 'Adventurer Pass', ios: 'creditcard', android: 'credit_card' },
  { key: 'settings', label: 'Settings', ios: 'gearshape', android: 'settings' },
  {
    key: 'sign-out',
    label: 'Sign Out',
    ios: 'rectangle.portrait.and.arrow.right',
    android: 'logout',
  },
] as const satisfies readonly (IconNames & { key: string; label: string })[];

export type FooterKey = (typeof FOOTER_NAV_ITEMS)[number]['key'];
