import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { publint } from 'publint';
import { formatMessage } from 'publint/utils';
import { reportName, runExtractor } from './api-extractor.ts';

/** One type-resolution problem from arethetypeswrong's JSON output. */
export interface AttwProblem {
  kind: string;
  entrypoint?: string;
  resolutionKind?: string;
}

export interface CheckRunners {
  /** publint's warnings and errors, formatted. */
  publint: (cwd: string) => Promise<string[]>;
  attw: (cwd: string) => AttwProblem[];
  /** Whether the API differs from api/<name>.api.md; locally the report is rewritten. */
  apiReportChanged: (cwd: string, packageName: string, local: boolean) => boolean;
}

export interface CheckResult {
  problems: string[];
  notices: string[];
}

interface Manifest {
  name?: string;
  license?: string;
  private?: boolean;
  exports?: Record<string, unknown>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isProblem(value: unknown): value is AttwProblem {
  return isRecord(value) && typeof value['kind'] === 'string';
}

export function attwProblems(report: unknown): AttwProblem[] {
  const analysis = isRecord(report) ? report['analysis'] : undefined;
  if (!isRecord(analysis)) {throw new Error('arethetypeswrong: no analysis in its output');}
  if (analysis['types'] === false) {return [{ kind: 'NoTypes' }];}
  const problems = analysis['problems'];
  return Array.isArray(problems) ? problems.filter(isProblem) : [];
}

// ESM-only packages: a CommonJS require is not a supported consumer (research R11), and with only a "." export
// node10 has no subpaths to resolve
export function relevantProblems(problems: AttwProblem[], manifest: Manifest): AttwProblem[] {
  const rootOnly = Object.keys(manifest.exports ?? {}).every((key) => key === '.');
  return problems.filter(
    (problem) =>
      problem.resolutionKind !== 'node16-cjs' &&
      !(rootOnly && problem.resolutionKind === 'node10' && problem.entrypoint !== undefined && problem.entrypoint !== '.'),
  );
}

function manifestProblems(cwd: string, manifest: Manifest): string[] {
  return [
    ...(manifest.license === 'MIT' ? [] : [`package.json license must be MIT, not ${manifest.license ?? 'missing'}`]),
    ...(existsSync(join(cwd, 'LICENSE')) ? [] : ['LICENSE is missing']),
    ...(manifest.private === undefined ? [] : ['package.json private must not be set: packages are published']),
  ];
}

/** The one tarball `pnpm pack --pack-destination <folder>` wrote into the folder. */
export function packedTarball(folder: string): string {
  const [tarball] = readdirSync(folder).filter((file) => file.endsWith('.tgz'));
  if (tarball === undefined) {throw new Error('pnpm pack wrote no tarball');}
  return join(folder, tarball);
}

export function typeProblem({ kind, resolutionKind, entrypoint }: AttwProblem): string {
  const where = [resolutionKind, entrypoint].filter((part) => part !== undefined).join(', ');
  return where === '' ? `types: ${kind}` : `types: ${kind} (${where})`;
}

export async function checkPackage(cwd: string, runners: CheckRunners, ci: boolean): Promise<CheckResult> {
  const manifest: Manifest = JSON.parse(readFileSync(join(cwd, 'package.json'), 'utf8'));
  const name = manifest.name ?? 'package';
  const report = `api/${reportName(name)}.api.md`;
  const problems = [
    ...(await runners.publint(cwd)),
    ...manifestProblems(cwd, manifest),
    ...relevantProblems(runners.attw(cwd), manifest).map(typeProblem),
  ];
  const notices: string[] = [];
  if (runners.apiReportChanged(cwd, name, !ci)) {
    if (ci) {problems.push(`${report} differs from the package's API: run package-check locally and commit the report`);}
    else {notices.push(`API report updated: ${report}; review and commit it`);}
  }
  return { problems, notices };
}

const ATTW = fileURLToPath(new URL('../node_modules/.bin/attw', import.meta.url));

export const defaultRunners: CheckRunners = {
  publint: async (cwd) => {
    const { messages, pkg } = await publint({ pkgDir: cwd, level: 'warning', pack: 'pnpm' });
    return messages.map((message) => `publint: ${formatMessage(message, pkg, { color: false }) ?? message.code}`);
  },
  attw: (cwd) => {
    // attw's own --pack runs npm pack, which ignores pnpm's publishConfig overrides; a package's workspace exports
    // name its source, so attw reads the tarball pnpm pack writes, the manifest a consumer installs (ADR 0110)
    const folder = mkdtempSync(join(tmpdir(), 'check-package-'));
    try {
      const pack = spawnSync('pnpm', ['pack', '--pack-destination', folder], { cwd, encoding: 'utf8' });
      if (pack.status !== 0) {throw new Error(`pnpm pack failed: ${pack.stderr}`);}
      // Exit 1 means problems were found; the JSON on stdout says which
      const run = spawnSync(ATTW, [packedTarball(folder), '--format', 'json'], { cwd, encoding: 'utf8' });
      if (run.status !== 0 && run.status !== 1) {throw new Error(`arethetypeswrong failed: ${run.stderr}`);}
      return attwProblems(JSON.parse(run.stdout));
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  },
  apiReportChanged: (cwd, packageName, local) =>
    runExtractor(cwd, packageName, { kind: 'report', local }).apiReportChanged,
};

export async function runCheckPackage(cwd: string = process.cwd()): Promise<void> {
  try {
    const { problems, notices } = await checkPackage(cwd, defaultRunners, Boolean(process.env['CI']));
    for (const notice of notices) {console.log(notice);}
    if (problems.length > 0) {
      for (const problem of problems) {console.error(problem);}
      process.exitCode = 1;
      return;
    }
    console.log('check-package: publint, manifest, type resolution, and API report pass');
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
