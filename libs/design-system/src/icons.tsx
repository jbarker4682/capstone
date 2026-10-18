import { vars } from './generated/tokens.ts';
import { useStyles } from './styles.ts';

// Decorative icons as SVG: no text content and hidden from assistive technology, so a component's
// text and accessible name stay exactly its label
export const iconCss = `[data-ds] .ds-icon { width: ${vars['space.4']}; height: ${vars['space.4']}; flex: none; }`;

function Icon({ path }: { path: string }) {
  useStyles('icon', iconCss);
  return (
    <svg className="ds-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
      <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ChevronDown() {
  return <Icon path="M4 6l4 4 4-4" />;
}

export function Check() {
  return <Icon path="M3.5 8.5l3 3 6-7" />;
}

export function Dash() {
  return <Icon path="M4 8h8" />;
}
