import { INSTANCE, STYLE_SHEETS_MAP } from '../constants.ts';

import { scoped } from './scoped.ts';

export function acquireStyle(id: string, css: string): void {
  const sheet = STYLE_SHEETS_MAP.get(id);

  if (sheet) {
    sheet.users += 1;
    return;
  }

  const element = document.createElement('style');
  element.dataset['dsStyle'] = `${INSTANCE}:${id}`;
  element.textContent = scoped(css);
  document.head.append(element);
  
  STYLE_SHEETS_MAP.set(id, { element, users: 1 });
}
