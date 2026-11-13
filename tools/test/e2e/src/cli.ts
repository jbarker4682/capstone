import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { workspaceRoot } from '@nx/devkit';
import { deploy, readDeployConfig, workspaceProjects } from './deploy.ts';
import { buildFixtures, errorMessage, type Run } from './fixtures.ts';
import { parseLhciArgs, runLhci } from './lhci.ts';

export type Command = 'e2e-fixtures' | 'e2e-deploy' | 'e2e-lhci';

// The bins come from the e2e project's own install: tools-test-e2e does not depend on tools-build or
// tools-deploy, whose own e2e tests use this tool (a project cycle Nx refuses; spec 009 research R7).
function binRunner(projectDir: string): Run {
  return (bin, args, cwd) => {
    execFileSync(join(projectDir, 'node_modules', '.bin', bin), args, { cwd, stdio: 'inherit' });
  };
}

async function runDeploy(args: string[], cwd: string): Promise<void> {
  const { values } = parseArgs({ args, options: { config: { type: 'string' } } });
  deploy({
    projectDir: cwd,
    workspaceRoot,
    config: readDeployConfig(resolve(cwd, values.config ?? 'e2e.deploy.json')),
    projects: await workspaceProjects(),
    run: binRunner(cwd),
  });
}

const COMMANDS: Record<Command, (args: string[], cwd: string) => void | Promise<void>> = {
  'e2e-fixtures': (args, cwd) => {
    parseArgs({ args, options: {} });
    buildFixtures(cwd, binRunner(cwd));
  },
  'e2e-deploy': runDeploy,
  // Fills the test CDN exactly as e2e-deploy does, then audits it with Lighthouse CI
  'e2e-lhci': async (args, cwd) => {
    const options = parseLhciArgs(args);
    await runDeploy(['--config', options.config], cwd);
    process.exitCode = await runLhci(options, cwd);
  },
};

// Nx runs package scripts from the project folder, so cwd is the e2e project
export async function main(command: Command): Promise<void> {
  try {
    await COMMANDS[command](process.argv.slice(2), process.cwd());
  } catch (error) {
    console.error(errorMessage(error));
    process.exitCode = 1;
  }
}
