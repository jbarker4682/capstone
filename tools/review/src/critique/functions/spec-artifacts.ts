import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ARTIFACTS, DESIGN_DOCUMENTS } from '../constants.ts';

// The files a critique covers, relative to the spec folder: the three required artifacts, then the design
// documents present, contracts in name order. checklists/, critique.md and handoff.md are not covered.
export function specArtifacts(dir: string): string[] {
  const contracts = join(dir, 'contracts');
  const contractFiles = existsSync(contracts)
    ? readdirSync(contracts, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
        .map((entry) => `contracts/${entry.name}`)
        .sort((a, b) => a.localeCompare(b))
    : [];
  return [...ARTIFACTS, ...DESIGN_DOCUMENTS.filter((name) => existsSync(join(dir, name))), ...contractFiles];
}
