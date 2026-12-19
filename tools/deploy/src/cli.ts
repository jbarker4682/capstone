import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { CloudFrontClient } from '@aws-sdk/client-cloudfront';
import { S3Client } from '@aws-sdk/client-s3';
import { cloudFrontEdge, s3CdnStore } from './cdn-store.ts';
import { buildDir, defaultCdn, findWorkspaceRoot } from './paths.ts';
import { publish } from './publish.ts';
import { publishPackage } from './publish-package.ts';
import { publishS3 } from './publish-s3.ts';
import { release } from './release.ts';
import { parseOverridePairs, releaseS3, type ReleaseInput } from './release-s3.ts';
import { createCdnServer, parseRoutes } from './serve.ts';

export type Command = 'publish' | 'publish-package' | 'publish-s3' | 'release' | 'release-s3' | 'serve-cdn';

// The demo's single Region (spec 013); the bucket and distribution come from flags or the stack outputs
const REGION = 'us-east-1';
const HOST_PROJECT = 'apps/web/ui/host/app';

interface StackOutputs {
  readonly bucket: string | undefined;
  readonly distributionId: string | undefined;
  readonly cloudfrontUrl: string | undefined;
  /** The registry's `auth` as JSON text; release-s3 copies it unread (spec 014 T014). */
  readonly hostAuth: string | undefined;
}

// tools-infra:deploy writes { "CapstoneDemoStack": { "CdnBucketName": ..., ... } } (contract AWS 1.1)
function readStackOutputs(root: string): StackOutputs {
  const file = join(root, 'dist/tools/infra/cdk-outputs.json');
  if (!existsSync(file)) {return { bucket: undefined, distributionId: undefined, cloudfrontUrl: undefined, hostAuth: undefined };}
  const outputs: unknown = JSON.parse(readFileSync(file, 'utf8'));
  const stack: unknown = typeof outputs === 'object' && outputs !== null && 'CapstoneDemoStack' in outputs ? outputs.CapstoneDemoStack : {};
  const value = (key: string): string | undefined => {
    const found: unknown = typeof stack === 'object' && stack !== null ? Reflect.get(stack, key) : undefined;
    return typeof found === 'string' ? found : undefined;
  };
  return {
    bucket: value('CdnBucketName'),
    distributionId: value('DistributionId'),
    cloudfrontUrl: value('CloudFrontUrl'),
    hostAuth: value('HostAuth'),
  };
}

function required(value: string | undefined, flag: string, command: string): string {
  if (value === undefined || value === '') {throw new Error(`${command}: ${flag} is required (or dist/tools/infra/cdk-outputs.json)`);}
  return value;
}

function packageVersion(projectDir: string): string {
  const manifest: unknown = JSON.parse(readFileSync(join(projectDir, 'package.json'), 'utf8'));
  const version: unknown = typeof manifest === 'object' && manifest !== null ? Reflect.get(manifest, 'version') : undefined;
  if (typeof version !== 'string') {throw new Error(`no version in ${projectDir}/package.json`);}
  return version;
}

const DEFAULT_PORT = 4300;

function runPublish(args: string[], cwd: string): void {
  const { values } = parseArgs({
    args,
    options: { cdn: { type: 'string' }, version: { type: 'string' }, host: { type: 'boolean' } },
  });
  const root = findWorkspaceRoot(cwd);
  const target = publish({
    projectDir: cwd,
    buildDir: buildDir(cwd, root),
    cdn: values.cdn === undefined ? defaultCdn(root) : resolve(cwd, values.cdn),
    host: values.host ?? false,
    ...(values.version === undefined ? {} : { version: values.version }),
  });
  console.log(`published ${target}`);
}

function runPublishPackage(args: string[], cwd: string): void {
  const { values } = parseArgs({ args, options: { 'dry-run': { type: 'boolean' } } });
  console.log(publishPackage({ cwd, dryRun: values['dry-run'] ?? false }));
}

function runRelease(args: string[], cwd: string): void {
  const { values } = parseArgs({ args, options: { cdn: { type: 'string' }, registry: { type: 'string' } } });
  if (values.registry === undefined) {throw new Error('release: --registry <file> is required');}
  const root = findWorkspaceRoot(cwd);
  const target = release({
    registryFile: resolve(cwd, values.registry),
    cdn: values.cdn === undefined ? defaultCdn(root) : resolve(cwd, values.cdn),
  });
  console.log(`released ${target}`);
}

async function runPublishS3(args: string[], cwd: string): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      bucket: { type: 'string' },
      'version-suffix': { type: 'string' },
      'allow-existing': { type: 'boolean' },
      project: { type: 'string', multiple: true },
    },
  });
  const root = findWorkspaceRoot(cwd);
  const bucket = required(values.bucket ?? readStackOutputs(root).bucket, '--bucket', 'publish-s3');
  const projects = (values.project ?? []).map((project) => {
    const projectDir = resolve(root, project);
    return { projectDir, buildDir: buildDir(projectDir, root) };
  });
  if (projects.length === 0) {throw new Error('publish-s3: at least one --project <dir> is required');}
  const lines = await publishS3(s3CdnStore(new S3Client({ region: REGION }), bucket), {
    projects,
    versionSuffix: required(values['version-suffix'], '--version-suffix', 'publish-s3'),
    allowExisting: values['allow-existing'] ?? false,
    stagingDir: join(root, 'dist/tools/deploy/s3-staging'),
  });
  for (const line of lines) {console.log(line);}
}

function releaseInput(
  values: Record<string, string | undefined>,
  pairs: readonly string[] | undefined,
  root: string,
  hostAuth: string | undefined,
): ReleaseInput {
  const forms = [values['registry'], pairs, values['restore']].filter((form) => form !== undefined);
  if (forms.length !== 1) {throw new Error('release-s3: give exactly one of --registry, --registry-override, --restore');}
  if (values['registry'] !== undefined) {
    const registry: unknown = JSON.parse(readFileSync(resolve(root, values['registry']), 'utf8'));
    const versionSuffix = required(values['version-suffix'], '--version-suffix', 'release-s3');
    return { kind: 'registry', registry, versionSuffix, hostVersion: packageVersion(join(root, HOST_PROJECT)), hostAuth };
  }
  if (pairs !== undefined) {return { kind: 'overrides', overrides: parseOverridePairs(pairs) };}
  return { kind: 'restore', dir: resolve(root, required(values['restore'], '--restore', 'release-s3')) };
}

async function runReleaseS3(args: string[], cwd: string): Promise<void> {
  const { values } = parseArgs({
    args,
    options: {
      bucket: { type: 'string' },
      'distribution-id': { type: 'string' },
      'cloudfront-url': { type: 'string' },
      registry: { type: 'string' },
      'version-suffix': { type: 'string' },
      'registry-override': { type: 'string', multiple: true },
      restore: { type: 'string' },
      snapshot: { type: 'string' },
    },
  });
  const root = findWorkspaceRoot(cwd);
  const outputs = readStackOutputs(root);
  const bucket = required(values.bucket ?? outputs.bucket, '--bucket', 'release-s3');
  const distributionId = required(values['distribution-id'] ?? outputs.distributionId, '--distribution-id', 'release-s3');
  const cloudfrontUrl = required(values['cloudfront-url'] ?? outputs.cloudfrontUrl, '--cloudfront-url', 'release-s3');
  const line = await releaseS3(
    {
      store: s3CdnStore(new S3Client({ region: REGION }), bucket),
      edge: cloudFrontEdge(new CloudFrontClient({ region: REGION }), distributionId, cloudfrontUrl),
      sleep: (ms) => sleep(ms),
    },
    releaseInput(
      { registry: values.registry, 'version-suffix': values['version-suffix'], restore: values.restore },
      values['registry-override'],
      root,
      outputs.hostAuth,
    ),
    { snapshotDir: resolve(root, values.snapshot ?? 'dist/tools/deploy/previous') },
  );
  console.log(line);
}

function runServe(args: string[], cwd: string): void {
  const { values } = parseArgs({
    args,
    options: { dir: { type: 'string' }, port: { type: 'string' }, route: { type: 'string', multiple: true } },
  });
  const dir = values.dir === undefined ? defaultCdn(findWorkspaceRoot(cwd)) : resolve(cwd, values.dir);
  const port = values.port === undefined ? DEFAULT_PORT : Number(values.port);
  if (!Number.isInteger(port) || port <= 0) {throw new Error(`serve-cdn: --port must be a port number, not ${values.port}`);}
  const routes = parseRoutes(values.route ?? []);
  createCdnServer(dir, routes).listen(port, '127.0.0.1', () => console.log(`serving ${dir} at http://127.0.0.1:${port}`));
}

const COMMANDS: Record<Command, (args: string[], cwd: string) => void | Promise<void>> = {
  publish: runPublish,
  'publish-package': runPublishPackage,
  'publish-s3': runPublishS3,
  release: runRelease,
  'release-s3': runReleaseS3,
  'serve-cdn': runServe,
};

export async function main(command: Command): Promise<void> {
  try {
    await COMMANDS[command](process.argv.slice(2), process.cwd());
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
