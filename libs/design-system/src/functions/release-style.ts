import { STYLE_SHEETS_MAP } from '../constants.ts';

export function releaseStyle(id: string): void {
  const sheet = STYLE_SHEETS_MAP.get(id);
  if (!sheet) {
    return;
  }

  sheet.users -= 1;
  if (sheet.users > 0) {
    return;
  }

  sheet.element.remove();
  STYLE_SHEETS_MAP.delete(id);
}
