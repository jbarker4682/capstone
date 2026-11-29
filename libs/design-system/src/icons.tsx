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

export function InfoIcon() {
  return <Icon path="M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M8 7.25v3.5M8 4.75v.01" />;
}

export function WarningIcon() {
  return <Icon path="M8 2l6.5 11.5h-13zM8 6.5v3M8 11.5v.01" />;
}

export function ErrorIcon() {
  return <Icon path="M8 1.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5" />;
}

export function TrashIcon() {
  return <Icon path="M2.5 4h11M6.5 4V2.5h3V4M4 4l.75 9.5h6.5L12 4M6.75 6.5v4.5M9.25 6.5v4.5" />;
}

export function PlusIcon() {
  return <Icon path="M8 3v10M3 8h10" />;
}

export function ChevronLeftIcon() {
  return <Icon path="M10 4l-4 4 4 4" />;
}

export function ChevronRightIcon() {
  return <Icon path="M6 4l4 4-4 4" />;
}
