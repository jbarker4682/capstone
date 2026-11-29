/** One row of the sample table: raw values, formatted for the reader only when shown. */
export interface MockRow {
  id: string;
  name: string;
  owner: string;
  status: string;
  due: Date;
  quantity: number;
  price: number;
  region: string;
  createdAt: Date;
  createdBy: string;
}

interface Pattern {
  owner: string;
  status: string;
  /** Day of December 2026. */
  dueDay: number;
  quantity: number;
  price: number;
  region: string;
  /** Day, hour and minute in November 2026. */
  created: [day: number, hour: number, minute: number];
  createdBy: string;
}

const WORDS = [
  'alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliett', 'kilo', 'lima',
  'mike', 'november', 'oscar', 'papa', 'quebec', 'romeo', 'sierra', 'tango', 'uniform', 'victor', 'whiskey', 'x-ray',
];

// The wireframe's five rows; the later rows repeat them, each round due four weeks later and created a week earlier
const PATTERN: Pattern[] = [
  { owner: 'Sample User A', status: 'Active', dueDay: 2, quantity: 12, price: 14, region: 'North', created: [20, 9, 12], createdBy: 'Sample User A' },
  { owner: 'Sample User B', status: 'Paused', dueDay: 5, quantity: 3, price: 129.5, region: 'West', created: [21, 15, 40], createdBy: 'Sample User B' },
  { owner: 'Sample User A', status: 'Active', dueDay: 9, quantity: 40, price: 3.25, region: 'East', created: [22, 11, 5], createdBy: 'Sample User C' },
  { owner: 'Sample User C', status: 'Closed', dueDay: 14, quantity: 7, price: 58.9, region: 'South', created: [24, 16, 18], createdBy: 'Sample User A' },
  { owner: 'Sample User B', status: 'Active', dueDay: 20, quantity: 25, price: 9.99, region: 'North', created: [25, 8, 47], createdBy: 'Sample User B' },
];

export const mockRows: MockRow[] = WORDS.flatMap((word, index) => {
  const base = PATTERN[index % PATTERN.length];
  if (!base) return [];
  const round = Math.floor(index / PATTERN.length);
  const [day, hour, minute] = base.created;
  return [
    {
      id: word,
      name: `Item ${word}`,
      owner: base.owner,
      status: base.status,
      due: new Date(2026, 11, base.dueDay + 28 * round),
      quantity: base.quantity,
      price: base.price,
      region: base.region,
      createdAt: new Date(2026, 10, day - 7 * round, hour, minute),
      createdBy: base.createdBy,
    },
  ];
});
