import { useNavigate } from '@tanstack/react-router';
import type { MicroFrontendModule } from 'federation-core';
import { useEffect, useRef, useState } from 'react';

export interface SlotProps {
  module: MicroFrontendModule;
  basePath: string;
  /** The current path; read at mount time only. */
  path: string;
}

/** Mounts one micro-frontend into its own container; render with `key={entry.id}`. */
export function Slot({ module, basePath, path }: SlotProps) {
  const container = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // useNavigate changes identity per render; the mount effect must not depend on it (it would remount)
  const latest = useRef({ navigate, path });
  const [failure, setFailure] = useState<{ error: unknown }>();

  useEffect(() => {
    latest.current = { navigate, path };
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
      });
    } catch (error) {
      setFailure({ error });
      return undefined;
    }
    return () => module.unmount(element);
  }, [module, basePath]);

  // Error boundaries do not see errors raised in effects or callbacks; rethrowing while rendering hands them to the route's error view
  if (failure) throw failure.error instanceof Error ? failure.error : new Error(String(failure.error));

  return <div ref={container} data-mfe-container="" />;
}
