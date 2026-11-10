import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DesignSystemRoot } from 'design-system';
import type { MicroFrontendModule } from 'federation-core';
import { ChatPage } from 'chat-page';

// The app only mounts its page in the host; its UI and features live in chat-page
const roots = new Map<Element, Root>();

// Mounting an already mounted container re-renders it in place (e.g. a new path)
export const mount: MicroFrontendModule['mount'] = (container, props) => {
  let root = roots.get(container);
  if (!root) {
    root = createRoot(container);
    roots.set(container, root);
  }
  root.render(
    <StrictMode>
      <DesignSystemRoot>
        <ChatPage basePath={props.basePath} />
      </DesignSystemRoot>
    </StrictMode>,
  );
};

export const unmount: MicroFrontendModule['unmount'] = (container) => {
  roots.get(container)?.unmount();
  roots.delete(container);
};
