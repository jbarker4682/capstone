import { NO_REFACTOR_ALIAS } from '../no-refactor-alias.ts';
import { PROJECTS_OPTIONS, WORKSPACE_PROJECTS } from './mocks/workspace-projects.mock.ts';
import { ruleTester } from './rule-tester.ts';

const { plain, scoped } = WORKSPACE_PROJECTS;
const TYPE_ALIAS = [{ messageId: 'typeAlias' }];
const RENAME = [{ messageId: 'rename' }];

ruleTester.run('capstone/no-refactor-alias', NO_REFACTOR_ALIAS, {
  valid: [
    { code: "type Choice = Pick<Seat, 'id'>;", options: PROJECTS_OPTIONS },
    { code: 'type Key = keyof typeof REGISTRY;', options: PROJECTS_OPTIONS },
    { code: 'type Input = z.infer<typeof SCHEMA>;', options: PROJECTS_OPTIONS },
    { code: 'type Either = First | Second;', options: PROJECTS_OPTIONS },
    { code: "type Row = Table['row'];", options: PROJECTS_OPTIONS },
    { code: "import { Table as AriaTable } from 'react-aria-components';", options: PROJECTS_OPTIONS },
    { code: "import { option as capstone } from './generated/systems/capstone.ts';", options: PROJECTS_OPTIONS },
    { code: `import { first } from '${plain}';`, options: PROJECTS_OPTIONS },
    { code: "export { first as second } from 'third-party';", options: PROJECTS_OPTIONS },
    { code: 'const first = 1; export { first };', options: PROJECTS_OPTIONS },
  ],
  invalid: [
    { code: 'type ReviewChoice = SeatChoice;', options: PROJECTS_OPTIONS, errors: TYPE_ALIAS },
    { code: 'type Choice = Seats.Choice;', options: PROJECTS_OPTIONS, errors: TYPE_ALIAS },
    { code: 'const first = 1; export { first as second };', options: PROJECTS_OPTIONS, errors: RENAME },
    { code: "export { first as second } from './first.ts';", options: PROJECTS_OPTIONS, errors: RENAME },
    { code: `export { first as second } from '${plain}';`, options: PROJECTS_OPTIONS, errors: RENAME },
    { code: "import { first as second } from '../first.ts';", options: PROJECTS_OPTIONS, errors: RENAME },
    { code: `import { first as second } from '${scoped}/subpath';`, options: PROJECTS_OPTIONS, errors: RENAME },
  ],
});
