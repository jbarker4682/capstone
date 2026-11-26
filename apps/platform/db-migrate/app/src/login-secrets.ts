import { CHAT_WRITER, chatDomain } from 'platform-shared-chat-data';
import { FIN_READER, FIN_WRITER, finDomain } from 'platform-shared-fin-data';
import { AUDIT_READER, baseOfGroup, DB_MIGRATOR_BASE, orchestratorBase } from 'platform-shared-postgres';
import type { SecretSource } from 'runtime-agnostic-shared-secret-contracts';
import { nonEmpty, type Setting } from 'runtime-agnostic-shared-config';

/** A secret-name setting: it names a secret in the secret source and never holds one (ADR 0089). */
function secretName(name: string, defaultName: string): Setting<string> {
  return { name, default: defaultName, parse: nonEmpty, expected: 'a secret name' };
}

/** The admin login's password: the RDS master user's on AWS, the local container's otherwise. */
export const ADMIN_PASSWORD_SECRET = secretName('ADMIN_PASSWORD_SECRET', 'POSTGRES_ADMIN_PASSWORD');

// Each tenant login's password, by login base. The job is where domains are named (commands.ts), so this table names
// their logins; a test checks its keys are exactly TENANT_LOGINS, so a new login cannot go without a secret. The
// defaults are the names the local Bitwarden project holds, shared with the services that use the same logins
export const LOGIN_PASSWORD_SECRETS: Readonly<Record<string, Setting<string>>> = {
  [DB_MIGRATOR_BASE]: secretName('DB_MIGRATOR_PASSWORD_SECRET', 'LOCAL_DB_MIGRATOR_PASSWORD'),
  [baseOfGroup(AUDIT_READER)]: secretName('AUDIT_READER_PASSWORD_SECRET', 'LOCAL_AUDIT_READER_PASSWORD'),
  [baseOfGroup(CHAT_WRITER)]: secretName('CHAT_WRITER_PASSWORD_SECRET', 'LOCAL_CHAT_WRITER_PASSWORD'),
  [baseOfGroup(FIN_READER)]: secretName('FIN_READER_PASSWORD_SECRET', 'LOCAL_FIN_READER_PASSWORD'),
  [baseOfGroup(FIN_WRITER)]: secretName('FIN_WRITER_PASSWORD_SECRET', 'LOCAL_FIN_WRITER_PASSWORD'),
  [orchestratorBase([chatDomain.name, finDomain.name])]: secretName('CHAT_FIN_ORCHESTRATOR_PASSWORD_SECRET', 'LOCAL_CHAT_FIN_ORCHESTRATOR_PASSWORD'),
};

/** The names of the job's secrets in the secret source, as its settings give them. */
export interface SecretNames {
  readonly admin: string;
  /** By login base. */
  readonly logins: Readonly<Record<string, string>>;
}

/** The passwords a command reads, each fetched when the command needs it. */
export interface JobSecrets {
  admin(): Promise<string>;
  login(base: string): Promise<string>;
}

export function jobSecrets(source: SecretSource, names: SecretNames): JobSecrets {
  return {
    admin: () => source.get(names.admin),
    login(base) {
      const name = names.logins[base];
      return name === undefined ? Promise.reject(new Error(`no secret is named for login ${base}`)) : source.get(name);
    },
  };
}
