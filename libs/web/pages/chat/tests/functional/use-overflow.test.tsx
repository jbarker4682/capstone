import { randomSource } from 'tools-test-isolated/generate';
import { render } from 'tools-test-isolated/react';
import { useOverflow } from '../../src/features/layout/use-overflow.ts';

// The hook on its own, in real Chromium, over generated content: a scrolling box of a fixed width around one child,
// whose width or text the test changes after the first render

const SEED = 1;
const BOX_REM = 10;

/** A box that says whether its content overflows it, around one child of the given width and text. */
function Box({ label, width, text }: { label: string; width: string; text: string }) {
  const [ref, overflows] = useOverflow();
  return (
    <div ref={ref} role="group" aria-label={label} data-overflows={String(overflows)} style={{ width: `${BOX_REM}rem`, overflow: 'auto' }}>
      <div style={{ width }}>{text}</div>
    </div>
  );
}

describe(`useOverflow (seed ${SEED})`, () => {
  const random = randomSource(SEED);
  const label = random.word(3, 8);
  // A short word, which fits half the box
  const text = random.word(3, 5);
  const narrow = `${BOX_REM / 2}rem`;

  test('is false while the content fits, true once its child grows wider than the box, and false again once it shrinks', async () => {
    const screen = await render(<Box label={label} width={narrow} text={text} />);
    const box = screen.getByRole('group', { name: label, exact: true });
    await expect.element(box).toHaveAttribute('data-overflows', 'false');

    await screen.rerender(<Box label={label} width={`${BOX_REM * 2}rem`} text={text} />);
    await expect.element(box).toHaveAttribute('data-overflows', 'true');

    await screen.rerender(<Box label={label} width={narrow} text={text} />);
    await expect.element(box).toHaveAttribute('data-overflows', 'false');
  });

  test('is true once text that cannot wrap replaces the content after the first render, while the child keeps its size', async () => {
    const screen = await render(<Box label={label} width={narrow} text={text} />);
    const box = screen.getByRole('group', { name: label, exact: true });
    await expect.element(box).toHaveAttribute('data-overflows', 'false');

    // One unbroken word, far wider than the box at any font size
    await screen.rerender(<Box label={label} width={narrow} text={random.word(200, 200)} />);
    await expect.element(box).toHaveAttribute('data-overflows', 'true');
  });
});
