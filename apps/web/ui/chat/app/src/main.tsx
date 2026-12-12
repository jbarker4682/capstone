import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { DesignSystemRoot } from 'design-system';
import type { MicroFrontendModule } from 'federation-core';
import { ChatPage } from 'chat-page';

// The app only mounts its page in the host; its UI and features live in chat-page
const roots = new Map<Element, Root>();

// The welcome's questions: this app's data is the signed-in person's expenses, which the page itself never names
const SUGGESTED_QUESTIONS: readonly string[] = ['What did I spend this past week?', 'Which categories cost the most this year?', 'Show my expenses by month'];

/**
 * The chat API's address from the registry entry's `config` (spec 012 contracts/federation-config.md): a same-origin
 * path, or an http(s) URL. A `//` path names another host, so it is refused like any other value.
 */
export function apiUrlOf(config: Readonly<Record<string, string>>): string | undefined {
  const value = config['apiUrl'];

  if (value === undefined) {
    return undefined;
  } else if (value.startsWith('/')) {
    return value.startsWith('//')
      ? undefined
      : value;
  }

  try {
    const url = new URL(value);

    return url.protocol === 'http:' || url.protocol === 'https:'
      ? value
      : undefined;
  } catch {
    return undefined;
  }
}

// Mounting an already mounted container re-renders it in place (e.g. a new path)
export const mount: MicroFrontendModule['mount'] = (container, props) => {
  const apiUrl = apiUrlOf(props.config);
  if (apiUrl === undefined) {
    props.onError(new Error('chat-app: config.apiUrl must be a path or an http(s) URL'));
    return;
  }

  let root = roots.get(container);
  if (!root) {
    root = createRoot(container);
    roots.set(container, root);
  }

  root.render(
    <StrictMode>
      {/* fill: the chat page fills the area the host gives it, so its panel and answers scroll on their own */}
      <DesignSystemRoot fill>
        {/*
          Called on props, as the method it is declared as; a host with no sign-in passes none, so nothing happens
        */}
        <ChatPage
          basePath={props.basePath}
          path={props.path}
          apiUrl={apiUrl}
          onUnauthorized={() => props.onUnauthorized?.()}
          suggestions={SUGGESTED_QUESTIONS}
        />
      </DesignSystemRoot>
    </StrictMode>,
  );
};

export const unmount: MicroFrontendModule['unmount'] = (container) => {
  roots.get(container)?.unmount();
  roots.delete(container);
};
