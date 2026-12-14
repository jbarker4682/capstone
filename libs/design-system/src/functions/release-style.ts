import { styleSheets } from '../state/style-sheets.ts';

export function releaseStyle(id: string): void {
  const sheet = styleSheets.get(id);

  if (!sheet) {
    return;
  }

  sheet.users -= 1;

  if (sheet.users > 0) {
    return;
  }

  sheet.element.remove();
  styleSheets.delete(id);
}
