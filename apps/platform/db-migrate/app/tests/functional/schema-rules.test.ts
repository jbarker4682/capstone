import { cleanUp } from './installed-tenant.ts';
import { schemaRules } from './schema-rules.ts';

afterAll(cleanUp);

schemaRules();
