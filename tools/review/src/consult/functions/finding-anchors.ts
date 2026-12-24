import type { ConsultFinding, Anchor } from '../types.ts';

export function findingAnchors(finding: ConsultFinding): Anchor[] {
  const main = { file: finding.file, line_start: finding.line_start, line_end: finding.line_end, quote: finding.quote };
  return finding.secondary_anchor === null ? [main] : [main, finding.secondary_anchor];
}
