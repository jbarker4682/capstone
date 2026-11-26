import type { ReactNode } from 'react';
import { vars, type TokenId } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

type SpaceToken =Extract<TokenId, `space.${string}`>;

export interface StackProps {
  /** The space between children, a space token. */
  gap: SpaceToken;
  children: ReactNode;
}

const stackCss =`[data-ds] .ds-stack { display: flex; flex-direction: column; min-width: 0; }`;

// Vertical spacing between blocks, so a page sets gaps from tokens instead of margins on each child
export function Stack({ gap, children }: StackProps) {
  useStyles('stack', stackCss);
  return (
    <div className="ds-stack" style={{ gap: vars[gap] }}>
      {children}
    </div>
  );
}
