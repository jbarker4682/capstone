import { remPixels } from '../../../functions/rem-pixels.ts';

// Sizes the text area to its text: back to one line first, so it shrinks when text is deleted, then its content
// height plus its borders (scrollHeight leaves them out, and the height is border-box), in rem
export function fitToText(element: HTMLTextAreaElement): void {
  element.style.height = 'auto';

  // Under an ancestor with display: none (a suspended route, a closed panel) there is no layout and scrollHeight is 0;
  // writing that would keep the field 0 tall once it shows, so `auto` over its one row stands until the next fit
  if (element.scrollHeight === 0) {
    return;
  }

  const style = getComputedStyle(element);
  const borders = Number.parseFloat(style.borderTopWidth) + Number.parseFloat(style.borderBottomWidth);
  element.style.height = `${(element.scrollHeight + borders) / remPixels()}rem`;
}
