import { resolve } from 'node:path';

// Next to Playwright's e2e output folder, not inside it: Playwright empties that folder when a run starts
export const E2E_CDN = resolve(import.meta.dirname, '../../../../../../dist/reports/apps/web/ui/host/e2e/cdn');
