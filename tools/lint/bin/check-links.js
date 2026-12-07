#!/usr/bin/env node

// tools/lint/bin/check-links.js: the relative Markdown link check behind `tools-lint:check-links` (spec 015, Phase 1
// plan D33 to D35). With no arguments it checks the full set: the root README.md and AGENTS.md, every Markdown file
// under docs/, packages/README.md, and the README.md of each project in the Nx project graph. With paths (relative to
// the workspace root, wherever it is run from) it checks the Markdown files that are one of them or sit under one.
// A link must point at a file or folder Git would track that is on disk (D34): one added in the same uncommitted
// change passes, one into an ignored folder fails, and so does one to a file deleted but not yet committed. Anchors
// are not checked (#111). All of the logic is in src/docs/markdown-links.ts, which is type-checked and unit-tested;
// this file is neither.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { createProjectGraphAsync, workspaceRoot } from '@nx/devkit';
import { checkMarkdownLinks, linkFiles, listedPaths } from '../src/docs/markdown-links.ts';

const { positionals } = parseArgs({ allowPositionals: true });

// createProjectGraphAsync builds the graph when none is cached; readCachedProjectGraph would throw then
const graph = await createProjectGraphAsync();
const projectRoots = Object.values(graph.nodes).map((node) => node.data.root);

// The listing is under 200 kB today; execFileSync's default buffer of 1 MB would fail the run once it outgrew it
const listed = listedPaths(
  execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
    cwd: workspaceRoot,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  }),
);
const exists = (path) => listed.has(path) && existsSync(join(workspaceRoot, path));

let files;
try {
  // The same test for the files to read as for the targets: Git still lists a file deleted but not yet committed
  files = linkFiles(listed, positionals, projectRoots).filter(exists);
} catch (error) {
  // linkFiles throws for a path argument that matches no Markdown file: nothing is checked
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}

if (files !== undefined) {
  const problems = checkMarkdownLinks(workspaceRoot, files, exists);
  for (const { file, line, target, detail } of problems) console.log(`${file}:${line}: ${target} (${detail})`);
  console.log(`check-links: Markdown files checked: ${files.length}, broken relative links: ${problems.length}`);
  if (problems.length > 0) process.exitCode = 1;
}
