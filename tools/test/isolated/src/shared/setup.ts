import { expect } from 'vitest';
import { toHaveNoViolations } from './a11y.ts';

expect.extend({ toHaveNoViolations });
