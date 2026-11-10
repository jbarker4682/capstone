import { domain } from 'platform-shared-iam-data/schema';

// Its own file, so each table file imports the domain without importing the schema entry that re-exports them
export const fin = domain('fin', { dependsOn: ['iam'] });
