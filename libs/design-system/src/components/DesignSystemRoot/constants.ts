// The smallest window height a page fills; below it the page scrolls as a whole
const FULL_HEIGHT_MIN_HEIGHT = '30rem';

/**
 * The window size at which a page fills the screen and scrolls its areas on their own.
 * Below it (a phone, or 400% zoom) the page stacks and scrolls as a whole, so content never needs scrolling in two directions (WCAG 1.4.10).
 */
export const FULL_HEIGHT = `(min-width: 40rem) and (min-height: ${FULL_HEIGHT_MIN_HEIGHT})`;

/** A window too short to fill, whatever its width: the height half of `FULL_HEIGHT`, negated. */
export const SHORT_WINDOW = `(height < ${FULL_HEIGHT_MIN_HEIGHT})`;
