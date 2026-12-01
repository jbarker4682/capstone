import type { Messages } from 'runtime-agnostic-shared-data-contracts';

/**
 * The shared message keys of the audit columns the schema helpers add to every table (created, updated and deleted at
 * and by), scoped as the owner's i18n design has them (#328): `data.audit.<column>`, one label for every dataset.
 */
export const auditMessageKeys = {
  Data: {
    Audit: {
      CreatedAt: 'data.audit.createdAt',
      CreatedByUserId: 'data.audit.createdByUserId',
      UpdatedAt: 'data.audit.updatedAt',
      UpdatedByUserId: 'data.audit.updatedByUserId',
      DeletedAt: 'data.audit.deletedAt',
      DeletedByUserId: 'data.audit.deletedByUserId',
    },
  },
};

const KEYS = auditMessageKeys.Data.Audit;

/** The `en-US` text of each, which a consuming app registers with its domains' messages. */
export const auditDefaultMessages: Messages = {
  [KEYS.CreatedAt]: 'Created',
  [KEYS.CreatedByUserId]: 'Created by',
  [KEYS.UpdatedAt]: 'Updated',
  [KEYS.UpdatedByUserId]: 'Updated by',
  [KEYS.DeletedAt]: 'Deleted',
  [KEYS.DeletedByUserId]: 'Deleted by',
};
