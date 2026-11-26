import { CONTEXT_READS, LOGIN_READS, roles, USER_NAME_READS } from 'platform-shared-iam-data';
import { domain } from 'platform-shared-iam-data/schema';
import { AUDIT_READER, groupName, roleBase } from 'platform-shared-postgres';

const NAME = 'fin';

/** The fin group that only reads, and the one that also writes (ADR 0070). */
export const FIN_READER = groupName(roleBase(NAME, 'reader'));
export const FIN_WRITER = groupName(roleBase(NAME, 'writer'));

// Both groups open request contexts and show user names, so fin grants them those iam columns in its own migration
// (ADR 0073)
const IAM_READS = [...CONTEXT_READS, ...USER_NAME_READS];
// The reader also resolves a sign-in's login to its person, role and title, before any request context exists
// (spec 014)
const MEMBER_READS = [...IAM_READS, ...LOGIN_READS];

// Its own file, so each table file imports the domain without importing the schema entry that re-exports them. `access`
// is the composition point for roles in fin: what each of iam's roles may do here, typed against its rows, from which
// fin's role accessor is derived (ADR 0090). A login's secret setting follows from its group's login base, so none is
// named here.
export const fin = domain(NAME, {
  dependsOn: ['iam'],
  reads: { [FIN_READER]: MEMBER_READS, [FIN_WRITER]: IAM_READS },
  access: { roles, by: { member: { read: FIN_READER, write: FIN_WRITER }, auditor: { read: AUDIT_READER } } },
});
