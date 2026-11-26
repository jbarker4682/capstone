import { AUDIT_READER } from 'platform-shared-postgres';
import { changesOf, lookup, text } from '../helpers/index.ts';
import { iam } from './domain.ts';

/**
 * Job titles shown with a user's name (data-model.md "iam.titles"): shared lookup data, no row owner, no row-level
 * security. A title says nothing about what a user may do; that is the role's.
 */
export const titles = lookup(iam, 'titles', {
  columns: { id: text('id').primaryKey(), label: text('label').notNull() },
  value: 'label',
  values: [
    { key: 'ceo', value: 'CEO' },
    { key: 'business_manager', value: 'Business Manager' },
    { key: 'auditor', value: 'Auditor' },
    { key: 'developer', value: 'Developer' },
    { key: 'service_account', value: 'Service Account' },
  ],
  grants: { [AUDIT_READER]: ['select'] },
});

export const titleChanges = changesOf(titles);
