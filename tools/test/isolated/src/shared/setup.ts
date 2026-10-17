import { expect } from 'vitest';
import { toHaveNoViolations } from 'tools-test-common/a11y';

expect.extend({ toHaveNoViolations });
