import { useNavigate } from '@tanstack/react-router';
import type { MicroFrontendModule } from 'federation-core';
import { useEffect, useRef, useState } from 'react';

export interface SlotProps {
  module: MicroFrontendModule;
  /** The entry's display name, for error reports. */
  name: string;
  basePath: string;
  /** The current path; read at mount time only. */
  path: string;
  /** The entry's registry config, passed to `mount` as is. */
  config: Readonly<Record<string, string>>;
  /** The host's sign-out, for a `401` the micro-frontend sees; absent when no one is signed in. */
  onUnauthorized?: () => void;
}

// A failing unmount must not block the navigation that caused it; the container is removed regardless
function safeUnmount(module: MicroFrontendModule, element: HTMLElement, name: string): void {
  try {
    module.unmount(element);
  } catch (error) {
    console.error(`${name}: unmount failed`, error);
  }
}

/** Mounts one micro-frontend into its own container; render with `key={entry.id}`. */
export function Slot({ module, name, basePath, path, config, onUnauthorized }: SlotProps) {
  const container = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // useNavigate changes identity per render; the mount effect must not depend on it (it would remount)
  const latest = useRef({ navigate, path, onUnauthorized });
  const [failure, setFailure] = useState<{ error: unknown }>();
  // Read at mount: a host without sign-in passes no onUnauthorized at all (MountProps)
  const signsOut = onUnauthorized !== undefined;

  useEffect(() => {
    latest.current = { navigate, path, onUnauthorized };
  });

  useEffect(() => {
    const element = container.current;
    if (!element) return undefined;
    try {
      module.mount(element, {
        basePath,
        path: latest.current.path,
        navigate: (to) => void latest.current.navigate({ to }),
        onError: (error) => setFailure({ error }),
        config,
        ...(signsOut && { onUnauthorized: () => latest.current.onUnauthorized?.() }),
      });
    } catch (error) {
      // Let the micro-frontend release whatever it set up before failing; unmounting a never-mounted container is a no-op
      safeUnmount(module, element, name);
      setFailure({ error });
      return undefined;
    }
    return () => safeUnmount(module, element, name);
  }, [module, basePath, name, config, signsOut]);

  // Error boundaries do not see errors raised in effects or callbacks; rethrowing while rendering hands them to the route's error view
  if (failure) throw failure.error instanceof Error ? failure.error : new Error(String(failure.error));

  // The page fills main (micro-frontend contract): a column its root fills with DesignSystemRoot's fill
  return <div ref={container} data-mfe-container="" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }} />;
}
