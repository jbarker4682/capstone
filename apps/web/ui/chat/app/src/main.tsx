import { ChatPage } from 'chat-page';
import { DesignSystemRoot } from 'design-system';
import type { MicroFrontendModule } from 'federation-core';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

import { SUGGESTED_QUESTIONS } from './constants.ts';
import { apiUrlOf } from './functions/api-url-of.ts';

export { apiUrlOf };

// The app only mounts its page in the host; its UI and features live in chat-page
const roots = new Map<Element, Root>();

// Mounting an already mounted container re-renders it in place (e.g. a new path)
export const mount: MicroFrontendModule['mount'] = (container, props) => {
  const { basePath, config, path } = props;
  const apiUrl = apiUrlOf(config);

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
        {/* Called on props, as the method it is declared as; a host with no sign-in passes none, so nothing happens */}
        <ChatPage
          apiUrl={apiUrl}
          basePath={basePath}
          onUnauthorized={() => {
            props.onUnauthorized?.();
          }}
          path={path}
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
