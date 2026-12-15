import type { MountProps } from 'federation-core';

export type AppProps = Pick<MountProps, 'basePath' | 'path'>;
