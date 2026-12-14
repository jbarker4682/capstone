import { INSTANCE } from '../constants.ts';
import { styleSheets } from '../state/style-sheets.ts';
import { scoped } from './scoped.ts';

export function acquireStyle(id: string, css: string): void {
  const sheet = styleSheets.get(id);

  if (sheet) {
    sheet.users += 1;

    return;
  }

  const element = document.createElement('style');
  element.dataset['dsStyle'] = `${INSTANCE}:${id}`;
  element.textContent = scoped(css);
  document.head.append(element);
  styleSheets.set(id, { element, users: 1 });
}
