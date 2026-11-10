import { matcher } from '../../src/helpers/index.ts';
import { matcherSuite } from './matcher-suite.ts';

// The selected matcher; a replacement must pass the same suite before the selection line changes
matcherSuite(matcher);
