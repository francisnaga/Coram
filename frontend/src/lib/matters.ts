import type { MatterStatus } from '@/types/api';

export const matterStatusLabels: Record<MatterStatus, string> = {
  open: 'Open', on_hold: 'On hold', completed: 'Completed', archived: 'Archived',
};
