import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, test } from 'node:test';
import { checkMarkdownLinks, linkFiles, listedPaths, relativeLinks } from '../markdown-links.ts';

function targets(markdown: string): string[] {
  return relativeLinks(markdown).map((link) => link.target);
}

function sorted(paths: Iterable<string>): string[] {
  return [...paths].sort();
}

// Runs a check on files generated in a temporary folder, which is the workspace root of that check
function withFiles<T>(files: Readonly<Record<string, string>>, run: (root: string) => T): T {
  const root = mkdtempSync(join(tmpdir(), 'markdown-links-'));
  try {
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    return run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('relativeLinks: the link forms it reads (spec 015 Phase 1 plan, D35)', () => {
  test('inline links and images, an image inside a link included', () => {
    assert.deepEqual(targets('See [the guide](docs/guide.md) and ![a diagram](img/flow.png).'), ['docs/guide.md', 'img/flow.png']);
    assert.deepEqual(targets('[![badge](img/badge.svg)](docs/status.md)'), ['img/badge.svg', 'docs/status.md']);
  });

  test('reference definitions', () => {
    assert.deepEqual(targets('See [the guide][guide].\n\n[guide]: docs/guide.md\n[other]: <docs/other guide.md> "Other"'), [
      'docs/guide.md',
      'docs/other guide.md',
    ]);
  });

  test('a destination in angle brackets keeps its spaces', () => {
    assert.deepEqual(targets('[notes](<docs/my notes.md>)'), ['docs/my notes.md']);
  });

  test('a title is not part of the target', () => {
    assert.deepEqual(targets(`[a](docs/a.md "Title") [b](docs/b.md 'Title') [c](docs/c.md (Title)) [d](<docs/d d.md> "Title")`), [
      'docs/a.md',
      'docs/b.md',
      'docs/c.md',
      'docs/d d.md',
    ]);
  });

  test('percent-encoding is decoded', () => {
    assert.deepEqual(targets('[notes](docs/my%20notes.md)'), ['docs/my notes.md']);
  });

  test('a fragment and a query are dropped: anchors are not checked', () => {
    assert.deepEqual(targets('[part](docs/a.md#part) [plain](docs/b.md?plain=1#L3)'), ['docs/a.md', 'docs/b.md']);
  });

  test('each link carries its 1-based line', () => {
    assert.deepEqual(relativeLinks('# Title\r\n\r\n[a](a.md)\r\ntext, then [b](b.md)'), [
      { target: 'a.md', line: 3 },
      { target: 'b.md', line: 4 },
    ]);
  });
});

describe('relativeLinks: what it skips (D35)', () => {
  test('fenced code blocks, with backticks or tildes, at any indent', () => {
    const markdown = [
      '```md',
      '[in a fence](fenced.md)',
      '```',
      '~~~',
      '[in tildes](tilde.md)',
      '```',
      '[backticks do not close tildes](still.md)',
      '~~~',
      '1. A step:',
      '     ```md',
      '     [in a list item](indented.md)',
      '     ```',
      '[after](after.md)',
    ].join('\n');
    assert.deepEqual(targets(markdown), ['after.md']);
  });

  test('inline code spans', () => {
    assert.deepEqual(targets('Write `[text](sample.md)` or ``[a `tick`](other.md)``, then [see](real.md).'), ['real.md']);
  });

  test('targets with a URL scheme, mailto included', () => {
    const markdown = '[a](https://example.com/a.md) [b](http://example.com) [c](mailto:someone@example.com) [d](vscode://file/d.md)';
    assert.deepEqual(targets(markdown), []);
  });

  test('same-file anchors', () => {
    assert.deepEqual(targets('[terms](#terms)'), []);
  });
});

describe('checkMarkdownLinks', () => {
  test('reads a target from the folder of its file, and a root-absolute one from the workspace root', () => {
    const asked: string[] = [];
    const files = { 'docs/sub/page.md': '[up](../guide.md) [root](/tools/lint/README.md) [peer](./peer.md)' };
    withFiles(files, (root) =>
      checkMarkdownLinks(root, ['docs/sub/page.md'], (path) => {
        asked.push(path);
        return true;
      }),
    );
    assert.deepEqual(asked, ['docs/guide.md', 'tools/lint/README.md', 'docs/sub/peer.md']);
  });

  test('reports each missing target with its file, line and target, and where it looked', () => {
    const files = { 'docs/guide.md': '# Guide\n\n[there](there.md)\n[gone](gone.md#part)\n', 'README.md': '[guide](docs/guide.md)\n' };
    const present = new Set(['docs/guide.md', 'docs/there.md']);
    const problems = withFiles(files, (root) => checkMarkdownLinks(root, ['README.md', 'docs/guide.md'], (path) => present.has(path)));
    assert.deepEqual(
      problems.map(({ file, line, target }) => ({ file, line, target })),
      [{ file: 'docs/guide.md', line: 4, target: 'gone.md' }],
    );
    assert.ok(problems.every((problem) => problem.detail.includes('docs/gone.md')));
  });

  test('accepts a folder target when the existence check knows the folder', () => {
    const listed = listedPaths('docs/adrs/README.md\0');
    const files = { 'README.md': '[decisions](docs/adrs/) [docs](docs) [root](./) [none](docs/none/)' };
    const problems = withFiles(files, (root) => checkMarkdownLinks(root, ['README.md'], (path) => listed.has(path)));
    assert.deepEqual(
      problems.map((problem) => problem.target),
      ['docs/none/'],
    );
  });
});

describe('linkFiles', () => {
  const listed = listedPaths(
    [
      'AGENTS.md',
      'CHANGELOG.md',
      'README.md',
      'docs/adrs/README.md',
      'docs/diagram.png',
      'docs/glossary.md',
      'libs/web/shared/widgets/README.md',
      'packages/README.md',
      'packages/gadgets/README.md',
      'specs/001-example/spec.md',
      'tools/lint/README.md',
      'tools/lint/notes.md',
    ].join('\0'),
  );

  test('with no paths: the root README.md and AGENTS.md, docs/, packages/README.md and each given project README.md that is listed', () => {
    assert.deepEqual(sorted(linkFiles(listed, [], ['tools/lint', 'packages/gadgets', 'tools/no-readme'])), [
      'AGENTS.md',
      'README.md',
      'docs/adrs/README.md',
      'docs/glossary.md',
      'packages/README.md',
      'packages/gadgets/README.md',
      'tools/lint/README.md',
    ]);
  });

  test('with paths: the listed Markdown files that are one of them or sit under one', () => {
    assert.deepEqual(sorted(linkFiles(listed, ['docs/adrs', 'AGENTS.md'], [])), ['AGENTS.md', 'docs/adrs/README.md']);
    assert.deepEqual(sorted(linkFiles(listed, ['tools/lint/'], [])), ['tools/lint/README.md', 'tools/lint/notes.md']);
  });

  test('a path that matches no listed Markdown file is an error that names it', () => {
    assert.throws(() => linkFiles(listed, ['docs', 'docs/nowhere'], []), /docs\/nowhere/);
    assert.throws(() => linkFiles(listed, ['docs/diagram.png'], []), /docs\/diagram\.png/);
    assert.throws(() => linkFiles(listed, ['tools/lin'], []), /tools\/lin /);
  });
});

describe('listedPaths', () => {
  test('every file in NUL-separated git ls-files output, and each folder above it up to the root', () => {
    assert.deepEqual(sorted(listedPaths('README.md\0docs/adrs/records/a.md\0docs/glossary.md\0')), [
      '.',
      'README.md',
      'docs',
      'docs/adrs',
      'docs/adrs/records',
      'docs/adrs/records/a.md',
      'docs/glossary.md',
    ]);
  });
});
