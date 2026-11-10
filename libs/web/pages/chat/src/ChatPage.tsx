import { vars } from 'design-system';

export interface ChatPageProps {
  /** The path the host gives the app, e.g. "/capstone/chat"; the base for the page's own routes. */
  basePath: string;
}

// The host already shows the app name as the page's h1, so the page starts at h2
export function ChatPage({ basePath }: ChatPageProps) {
  return (
    <div style={{ padding: vars['space.4'] }}>
      <h2>{"Chat"}</h2>
      <p style={{ color: vars['theme.text-muted'] }}>Base path: {basePath}</p>
    </div>
  );
}
