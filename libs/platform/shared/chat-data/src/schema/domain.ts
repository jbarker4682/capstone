import { CONTEXT_READS } from 'platform-shared-iam-data';
import { domain } from 'platform-shared-iam-data/schema';
import { groupName, roleBase } from 'platform-shared-postgres';

const NAME = 'chat';

/** The chat service's group, which reads and inserts its owner's rows (ADR 0070). */
export const CHAT_WRITER = groupName(roleBase(NAME, 'writer'));

// Its own file, so each table file imports the domain without importing the schema entry that re-exports them; chat
// references iam only, never fin (spec 012 data-model.md section 1). Its group opens request contexts, so chat grants
// it the iam columns the context check reads, in its own migration (ADR 0073)
export const chat = domain(NAME, { dependsOn: ['iam'], reads: { [CHAT_WRITER]: CONTEXT_READS } });
