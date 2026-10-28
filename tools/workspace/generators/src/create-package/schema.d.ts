import type { Runtime } from '../shared/tags.ts';

export interface CreatePackageSchema {
  name: string;
  description: string;
  runtime?: Runtime;
  skipInstall?: boolean;
}
