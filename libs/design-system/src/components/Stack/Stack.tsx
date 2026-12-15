import { vars } from '../../generated/tokens.ts';
import { useStyles } from '../../hooks/use-styles.ts';
import { STACK_CSS } from './styles.ts';
import type { StackProps } from './types.ts';

// Vertical spacing between blocks, so a page sets gaps from tokens instead of margins on each child
export function Stack({ gap, children }: StackProps) {
  useStyles('stack', STACK_CSS);

  return (
    <div className="ds-stack" style={{ gap: vars[gap] }}>
      {children}
    </div>
  );
}
