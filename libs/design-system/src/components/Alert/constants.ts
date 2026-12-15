import type { ReactNode } from 'react';
import { ErrorIcon } from '../icons/ErrorIcon.tsx';
import { InfoIcon } from '../icons/InfoIcon.tsx';
import { WarningIcon } from '../icons/WarningIcon.tsx';
import type { AlertTone } from './types.ts';

export const TONES: Record<AlertTone, { role: 'status' | 'alert'; word: string; icon: () => ReactNode }> = {
  info: { role: 'status', word: 'Information', icon: InfoIcon },
  warning: { role: 'status', word: 'Warning', icon: WarningIcon },
  error: { role: 'alert', word: 'Error', icon: ErrorIcon },
};
