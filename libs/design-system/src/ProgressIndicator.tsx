import { Label, ProgressBar } from 'react-aria-components';
import { preferences } from './css.ts';
import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

export interface ProgressIndicatorProps {
  /** What is in progress, e.g. "Working on your answer"; shown and announced. */
  label: string;
}

const progress = '[data-ds] .ds-progress';

// The track is a tint of the text colour, not a surface colour, so it shows on the surface and on a raised block alike
export const progressCss = `${progress} { display: flex; flex-direction: column; gap: ${vars['space.1']}; font-family: ${vars['font.family.sans']}; font-size: ${vars['font.size.sm']}; color: ${vars['theme.text-muted']}; }
${progress}-track { position: relative; overflow: hidden; height: ${vars['space.1']}; border-radius: ${vars['radius.full']}; background: color-mix(in srgb, ${vars['theme.text']} 12%, transparent); }
${progress}-bar { position: absolute; inset-block: 0; width: 40%; border-radius: ${vars['radius.full']}; background: ${vars['theme.accent']}; animation: ds-progress-slide 1.4s ease-in-out infinite; }
@keyframes ds-progress-slide { from { left: -40%; } to { left: 100%; } }
${preferences(`${progress}-bar`)}`;

/** An indeterminate progress bar with a visible label; under reduced motion the bar stays still. */
export function ProgressIndicator({ label }: ProgressIndicatorProps) {
  useStyles('progress', progressCss);
  return (
    <ProgressBar isIndeterminate className="ds-progress">
      <Label className="ds-progress-label">{label}</Label>
      <div className="ds-progress-track">
        <div className="ds-progress-bar" />
      </div>
    </ProgressBar>
  );
}
