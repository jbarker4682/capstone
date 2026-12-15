import { useRef, useState, type KeyboardEvent } from 'react';
import { mergeProps, useMove, type MoveResult } from 'react-aria';
import { remPixels } from '../../../functions/rem-pixels.ts';
import { KEY_STEP_REM, RAIL_REM } from '../constants.ts';
import type { Resizing } from '../types.ts';

// The width a move asks for: a key moves one step and reopens a closed panel at its minimum; a drag follows the
// pointer from where it started, so dragging back out of the rail reopens the panel once it passes the minimum
export function useResize({ expanded, setExpanded, width, setWidth, bounds }: Resizing): {
  props: MoveResult['moveProps'];
  moving: boolean;
} {
  const dragged = useRef(width);
  const [moving, setMoving] = useState(false);

  const apply = (next: number) => {
    dragged.current = Math.min(bounds.max, next);

    if (next < bounds.min) {
      setExpanded(false);
      return;
    }

    setExpanded(true);
    setWidth(dragged.current);
  };

  const { moveProps } = useMove({
    onMoveStart: () => {
      dragged.current = expanded ? width : RAIL_REM;
      setMoving(true);
    },
    onMove: ({ deltaX, pointerType }) => {
      if (pointerType !== 'keyboard') {
        apply(dragged.current + deltaX / remPixels());
        return;
      }

      const step = Math.sign(deltaX) * KEY_STEP_REM;
      apply(!expanded && step > 0 ? bounds.min : dragged.current + step);
    },
    onMoveEnd: () => setMoving(false),
  });

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter') {
      return;
    }

    event.preventDefault();
    setExpanded(!expanded);
  };

  return { props: mergeProps(moveProps, { onKeyDown }), moving };
}
