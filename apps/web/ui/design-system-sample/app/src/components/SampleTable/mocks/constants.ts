import { buildMockRows } from './functions/build-mock-rows.ts';
import type { MockRow, Pattern } from './types.ts';

const WORDS: readonly string[] = [
  'alpha',
  'bravo',
  'charlie',
  'delta',
  'echo',
  'foxtrot',
  'golf',
  'hotel',
  'india',
  'juliett',
  'kilo',
  'lima',
  'mike',
  'november',
  'oscar',
  'papa',
  'quebec',
  'romeo',
  'sierra',
  'tango',
  'uniform',
  'victor',
  'whiskey',
  'x-ray',
];

// The wireframe's five rows; the later rows repeat them, each round due four weeks later and created a week earlier
const PATTERN: readonly Pattern[] = [
  { owner: 'Sample User A', status: 'Active', dueDay: 2, quantity: 12, price: 14, region: 'North', created: [20, 9, 12], createdBy: 'Sample User A' },
  { owner: 'Sample User B', status: 'Paused', dueDay: 5, quantity: 3, price: 129.5, region: 'West', created: [21, 15, 40], createdBy: 'Sample User B' },
  { owner: 'Sample User A', status: 'Active', dueDay: 9, quantity: 40, price: 3.25, region: 'East', created: [22, 11, 5], createdBy: 'Sample User C' },
  { owner: 'Sample User C', status: 'Closed', dueDay: 14, quantity: 7, price: 58.9, region: 'South', created: [24, 16, 18], createdBy: 'Sample User A' },
  { owner: 'Sample User B', status: 'Active', dueDay: 20, quantity: 25, price: 9.99, region: 'North', created: [25, 8, 47], createdBy: 'Sample User B' },
];

export const MOCK_ROWS: MockRow[] = buildMockRows(WORDS, PATTERN);
