import { vars } from '../../generated/tokens.ts';
import { useStyles } from '../../hooks/use-styles.ts';
import { COLUMN_CSS } from './styles.ts';
import type { ColumnProps } from './types.ts';

// Vertical column layout separating children by a spacing token
export function Column({ gap, children }: ColumnProps) {
  useStyles('column', COLUMN_CSS);

  return (
    <div className="ds-column" style={{ gap: vars[gap] }}>
      {children}
    </div>
  );
}
