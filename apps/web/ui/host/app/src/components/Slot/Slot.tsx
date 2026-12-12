import { useNavigate } from '@tanstack/react-router';
import type { MicroFrontendModule } from 'federation-core';
import { useEffect, useRef, useState } from 'react';

import type { SlotProps } from './types.ts';

// A failing unmount must not block the navigation that caused it; the container is removed regardless
function safeUnmount(module: MicroFrontendModule, element: HTMLElement, name: string): void {
  try {
    module.unmount(element);
  } catch (error) {
    console.error(`${name}: unmount failed`, error);
  }
}

/**
 * Mounts one micro-frontend into its own isolated container; render with `key={entry.id}`.
 */
export function Slot({ basePath, config, module, name, onUnauthorized, path }: SlotProps) {
  const container = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  // useNavigate changes identity per render; the mount effect must not depend on it (it would remount)
  const latest = useRef({
    navigate,
    onUnauthorized,
    path,
  });

  const [failure, setFailure] = useState<{ error: unknown }>();

  // Read at mount: a host without sign-in passes no onUnauthorized at all (MountProps)
  const signsOut = onUnauthorized !== undefined;

  useEffect(() => {
    latest.current = {
      navigate,
      onUnauthorized,
      path,
    };
  });

  useEffect(() => {
    const element = container.current;

    if (!element) {
      return undefined;
    }

    try {
      module.mount(element, {
        basePath,
        config,
        path: latest.current.path,
        navigate: (to) => {
          void latest.current.navigate({ to });
        },
        onError: (error) => {
          setFailure({ error });
        },
        ...(signsOut && {
          onUnauthorized: () => {
            latest.current.onUnauthorized?.();
          },
        }),
      });
    } catch (error) {
      // Let the micro-frontend release whatever it set up before failing; unmounting a never-mounted container is a no-op
      safeUnmount(module, element, name);
      setFailure({ error });

      return undefined;
    }

    return () => {
      safeUnmount(module, element, name);
    };
  }, [basePath, config, module, name, signsOut]);

  // Error boundaries do not see errors raised in effects or callbacks; rethrowing while rendering hands them to the route's error view
  if (failure) {
    throw failure.error instanceof Error
      ? failure.error
      : new Error(String(failure.error));
  }

  // The page fills main (micro-frontend contract): a column its root fills with DesignSystemRoot's fill
  return (
    <div
      data-mfe-container=""
      ref={container}
      style={{
        display: 'flex',
        flex: 1,
        flexDirection: 'column',
        minHeight: 0,
      }}
    />
  );
}
