import type { ComponentProps } from 'react';

import type { Icon } from '@/components/ui';
import type { DailyLogCategory } from '@/lib/types';

type IconNames = Pick<ComponentProps<typeof Icon>, 'ios' | 'android'>;

/**
 * The web's category icons (lucide Briefcase, GraduationCap, User) and their
 * Noir tones (themes/noir/dailyLog-table.css .tasks-table-task-category-icon).
 */
export const CATEGORY_ICON: Record<DailyLogCategory, IconNames & { color: string }> = {
  work_tasks: { ios: 'briefcase', android: 'work', color: '#a16207' },
  school_tasks: { ios: 'graduationcap', android: 'school', color: '#60a5fa' },
  personal_tasks: { ios: 'person', android: 'person', color: '#c084fc' },
};
