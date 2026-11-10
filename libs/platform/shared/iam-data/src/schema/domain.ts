import { domain } from '../helpers/index.ts';

// Its own file, so each table file imports the domain without importing the schema entry that re-exports them
export const iam = domain('iam');
