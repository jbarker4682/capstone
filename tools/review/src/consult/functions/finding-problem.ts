import type { Manifest } from '../../types.ts';
import type { ConsultFinding } from '../types.ts';
import { anchorProblem } from './anchor-problem.ts';
import { findingAnchors } from './finding-anchors.ts';

// A finding holds only when every citation in it holds and every file it says it searched is in the bundle.
export function findingProblem(manifest: Manifest, finding: ConsultFinding): string | undefined {
  for (const anchor of findingAnchors(finding)) {
    const problem = anchorProblem(manifest, anchor);
    if (problem !== undefined) {return problem;}
  }
  const unknown = finding.searched_files.find((file) => !manifest.has(file));
  return unknown === undefined ? undefined : `says it searched ${unknown}, which is not in the bundle`;
}
