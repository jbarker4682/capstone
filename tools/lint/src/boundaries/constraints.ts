import { RUNTIME_CONSTRAINED_TYPES, RUNTIME_ROWS, scopeRow, TYPE_ROWS, withTools, type Rows } from './rules.ts';

/** One entry of `@nx/enforce-module-boundaries`'s `depConstraints`. */
export type DepConstraint =
  | { sourceTag: string; onlyDependOnLibsWithTags: string[] }
  | { allSourceTags: string[]; onlyDependOnLibsWithTags: string[] };

export interface TaggedProject {
  readonly name: string;
  readonly tags: readonly string[];
}

/** `source`: runtime source (`src/**` minus tests); `files`: configs and tests, which may also use tools. */
export type FileSet = 'source' | 'files';

// Each dimension's tag prefix and the rows that define its values; scope values are open (any bounded context)
const DIMENSIONS: readonly { readonly prefix: string; readonly rows: Rows | undefined }[] = [
  { prefix: 'scope:', rows: undefined },
  { prefix: 'type:', rows: TYPE_ROWS },
  { prefix: 'runtime:', rows: RUNTIME_ROWS },
];

// Nx leaves a project whose tags match no constraint unrestricted, so a missing or misspelled tag must stop lint
export function assertTags(projects: readonly TaggedProject[]): void {
  const problems = projects.flatMap((project) =>
    DIMENSIONS.flatMap(({ prefix, rows }) => {
      const tags = project.tags.filter((tag) => tag.startsWith(prefix));
      if (tags.length !== 1) {
        return [`${project.name} needs exactly one ${prefix}* tag, has ${tags.length}`];
      }
      const [tag] = tags;
      return tag !== undefined && rows !== undefined && !Object.hasOwn(rows, tag)
        ? [`${project.name} has ${tag}, which the boundary rules do not define`]
        : [];
    }),
  );
  if (problems.length > 0) {
    throw new Error(`tools-lint: project tags:\n  ${problems.join('\n  ')}`);
  }
}

export function depConstraints(projects: readonly TaggedProject[], files: FileSet): DepConstraint[] {
  const allow = (row: readonly string[]): string[] => [...(files === 'files' ? withTools(row) : row)];
  const scopes = [...new Set(projects.flatMap((project) => project.tags.filter((tag) => tag.startsWith('scope:'))))].sort();
  return [
    ...Object.entries(TYPE_ROWS).map(([sourceTag, row]) => ({ sourceTag, onlyDependOnLibsWithTags: allow(row) })),
    // Runtime binds per type, so type:e2e matches none of these
    ...Object.entries(RUNTIME_ROWS).flatMap(([runtime, row]) =>
      RUNTIME_CONSTRAINED_TYPES.map((type) => ({ allSourceTags: [runtime, type], onlyDependOnLibsWithTags: allow(row) })),
    ),
    ...scopes.map((sourceTag) => ({ sourceTag, onlyDependOnLibsWithTags: allow(scopeRow(sourceTag)) })),
  ];
}
