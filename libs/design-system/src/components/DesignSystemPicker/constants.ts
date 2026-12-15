import { DESIGN_SYSTEMS } from '../../constants.ts';
import type { SelectItem } from '../Select/types.ts';

// The choices come from the design system's option registry; no page names any of them
export const ITEMS: SelectItem[] = Object.entries(DESIGN_SYSTEMS).map(([id, { label }]) => ({ id, label }));
