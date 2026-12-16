// The composition module (AGENTS.md 0.0, ADR 0081): the one place that names accounts. It registers each option and
// maps commands to the accounts they need; generic code receives both and names none.
import type { Account } from './account.ts';
import { awsCapstoneDemo } from './accounts/aws-capstone-demo/aws-capstone-demo.ts';
import { bitwardenTooling } from './accounts/bitwarden-tooling/bitwarden-tooling.ts';
import { claudeSubscription } from './accounts/claude-subscription/claude-subscription.ts';
import { docker } from './accounts/docker/docker.ts';
import { githubCli } from './accounts/github-cli/github-cli.ts';
import { githubSsh } from './accounts/github-ssh/github-ssh.ts';
import { nxCloud } from './accounts/nx-cloud/nx-cloud.ts';
import { ollama } from './accounts/ollama/ollama.ts';
import type { CommandRule } from './match-accounts.ts';

export const ACCOUNTS = {
  'claude-subscription': claudeSubscription,
  'aws-capstone-demo': awsCapstoneDemo,
  'github-cli': githubCli,
  'github-ssh': githubSsh,
  'nx-cloud': nxCloud,
  'bitwarden-tooling': bitwardenTooling,
  docker,
  ollama,
} as const satisfies Readonly<Record<string, Account>>;

/** The selection key: the registry's keys, never written out a second time */
export type AccountKey = keyof typeof ACCOUNTS;

/** An Nx target, written once: `nx run <project>:<target>` and Nx's short form `nx <target> <project>` */
export function nxTarget<K extends string>(project: string, target: string, accounts: readonly K[]): CommandRule<K>[] {
  return [
    { words: [`${project}:${target}`], accounts },
    { words: ['nx', target, project], accounts },
  ];
}

// The review seats (tools-review's consult and critique seats) and the account each one needs: Grok's and Gemini's
// keys are in the Bitwarden tooling project (ADR 0089). A Map, so only these names match (an object would also match
// toString)
const SEAT_ACCOUNTS: ReadonlyMap<string, AccountKey> = new Map([
  ['grok', 'bitwarden-tooling'],
  ['gemini', 'bitwarden-tooling'],
  ['claude', 'claude-subscription'],
]);
const REVIEW_SEATS: readonly AccountKey[] = [...new Set(SEAT_ACCOUNTS.values())];

/** consult-run checks only the seats its --seats names (#297); with no flag, or a name it would refuse, all of them */
export function consultSeats(words: readonly string[]): readonly AccountKey[] {
  const at = words.findIndex((word) => word === '--seats' || word.startsWith('--seats='));
  const flag = words[at];
  if (at < 0 || flag === undefined) return REVIEW_SEATS;
  const value = flag === '--seats' ? (words[at + 1] ?? '') : flag.slice('--seats='.length);
  // Read as consult-run reads them: trimmed, in any case (tools/review/src/cli.ts, seatNames)
  const seats = value.split(',').map((seat) => seat.trim().toLowerCase());
  const named = seats.flatMap((seat) => SEAT_ACCOUNTS.get(seat) ?? []);
  return named.length === seats.length ? named : REVIEW_SEATS;
}

const AWS: readonly AccountKey[] = ['aws-capstone-demo'];

// From #288's repo sweep (2026-11-22). The milestone and handoff skills reach GitHub through gh and git push, so
// these rules cover them; the aws-mcp tools are MCP calls the shell hook does not see.
export const COMMAND_RULES: readonly CommandRule<AccountKey>[] = [
  // GitHub CLI
  { words: ['gh'], accounts: ['github-cli'] },
  { words: ['review.js', 'pr-check'], accounts: ['github-cli'] },
  { words: ['review.js', 'pr-findings'], accounts: ['github-cli'] },
  { words: ['ci-base'], accounts: ['github-cli'] },
  { words: ['ci-base.js'], accounts: ['github-cli'] },
  // GitHub over SSH
  { words: ['git', 'push'], accounts: ['github-ssh'] },
  { words: ['git', 'pull'], accounts: ['github-ssh'] },
  { words: ['git', 'fetch'], accounts: ['github-ssh'] },
  // AWS
  { words: ['aws'], accounts: AWS },
  { words: ['asm-exec'], accounts: AWS },
  { words: ['aws:check'], accounts: AWS },
  ...['aws-check', 'invoke-migrate', 'provision-demo-users', 'verify-guardrails', 'deploy', 'deploy-oidc', 'bootstrap'].flatMap((target) =>
    nxTarget('tools-infra', target, AWS),
  ),
  ...['publish-s3', 'release-s3'].flatMap((target) => nxTarget('tools-deploy', target, AWS)),
  ...nxTarget('platform-shared-service-providers', 'live-check', AWS),
  // Bitwarden (the Grok and Gemini keys) and Claude: the review seats
  { words: ['review.js', 'critique-run'], accounts: REVIEW_SEATS },
  { words: ['review.js', 'consult-run'], accounts: consultSeats },
  // Nx Cloud: the nx-cloud-api skill's command
  { words: ['nx-cloud', 'api'], accounts: ['nx-cloud'] },
  // Docker: the PostgreSQL functional suites and the e2e suites
  { words: ['functional'], accounts: ['docker'] },
  { words: ['*:functional'], accounts: ['docker'] },
  { words: ['e2e'], accounts: ['docker'] },
  { words: ['*:e2e'], accounts: ['docker'] },
  { words: ['*:e2e-real'], accounts: ['docker', 'ollama'] },
  { words: ['ollama:resume'], accounts: ['docker'] },
  // Ollama; ollama:hydrate starts it and ollama:drain stops it, so neither needs it up (#297)
  { words: ['*:evals-live'], accounts: ['ollama'] },
];
