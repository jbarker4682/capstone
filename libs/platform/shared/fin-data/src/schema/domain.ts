import { CONTEXT_READS, USER_NAME_READS } from 'platform-shared-iam-data';
import { domain } from 'platform-shared-iam-data/schema';
import { groupName, roleBase } from 'platform-shared-postgres';

const NAME = 'fin';

/** The fin group that only reads, and the one that also writes (ADR 0070). */
export const FIN_READER = groupName(roleBase(NAME, 'reader'));
export const FIN_WRITER = groupName(roleBase(NAME, 'writer'));

// Both groups open request contexts and show user names, so fin grants them those iam columns in its own migration
// (ADR 0073)
const IAM_READS = [...CONTEXT_READS, ...USER_NAME_READS];

// Its own file, so each table file imports the domain without importing the schema entry that re-exports them
export const fin = domain(NAME, { dependsOn: ['iam'], reads: { [FIN_READER]: IAM_READS, [FIN_WRITER]: IAM_READS } });
