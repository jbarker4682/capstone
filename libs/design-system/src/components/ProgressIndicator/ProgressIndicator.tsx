import { Label, ProgressBar } from 'react-aria-components';
import { useStyles } from '../../hooks/use-styles.ts';
import { PROGRESS_CSS } from './styles.ts';
import type { ProgressIndicatorProps } from './types.ts';

/** An indeterminate progress bar with a visible label; under reduced motion the bar stays still. */
export function ProgressIndicator({ label }: ProgressIndicatorProps) {
  useStyles('progress', PROGRESS_CSS);

  return (
    <ProgressBar isIndeterminate className="ds-progress">
      <Label className="ds-progress-label">{label}</Label>
      <div className="ds-progress-track">
        <div className="ds-progress-bar" />
      </div>
    </ProgressBar>
  );
}
