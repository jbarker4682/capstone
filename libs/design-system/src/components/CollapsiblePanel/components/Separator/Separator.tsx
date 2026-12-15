import { useEffect, useState } from 'react';
import { mergeProps, useFocusRing } from 'react-aria';
import { remPixels } from '../../../../functions/rem-pixels.ts';
import { DEFAULT_REM_PIXELS } from '../../constants.ts';
import { useResize } from '../../hooks/use-resize.ts';
import type { SeparatorProps } from './types.ts';

export function Separator({ label, controls, mark, ...resizing }: SeparatorProps) {
  const { props, moving } = useResize(resizing);
  const { focusProps, isFocusVisible } = useFocusRing();
  const [pixelsPerRem, setPixelsPerRem] = useState(DEFAULT_REM_PIXELS);

  useEffect(() => setPixelsPerRem(remPixels()), []);

  const pixels = (rem: number) => Math.round(rem * pixelsPerRem);

  return (
    // The APG window splitter: a focusable separator whose value is the panel's width
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={`Resize ${label}`}
      aria-controls={controls}
      aria-valuemin={0}
      aria-valuemax={pixels(resizing.bounds.max)}
      aria-valuenow={resizing.expanded ? pixels(resizing.width) : 0}
      tabIndex={0}
      className="ds-collapsible-separator"
      {...mark}
      {...(isFocusVisible && { 'data-focus-visible': '' })}
      {...(moving && { 'data-moving': '' })}
      {...mergeProps(props, focusProps)}
    />
  );
}
