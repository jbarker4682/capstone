import type { Measure, Messages } from 'runtime-agnostic-shared-data-contracts';

/** The version this app sends (spec 011 research R1). */
export const A2UI_VERSION = 'v0.9.1';

/** Chat's A2UI catalog (spec 012 contracts/a2ui-catalog.md); a URN, not a web address we pretend to own. */
export const CHAT_CATALOG_ID = 'urn:jrb-capstone:a2ui:catalog:chat:v1';

/** The id of a surface's root component, the layout every other component sits under. */
export const ROOT_COMPONENT_ID = 'root';

/** The ISO 4217 code every amount in the surface is formatted with. */
export const CURRENCY_PATH = '/currency';

/**
 * The longest prompt, unless the service's `PROMPT_MAX_LENGTH` setting says otherwise; the page checks it before
 * submitting, and the service refuses a longer one with `400 invalid_prompt` (spec 012 FR-019).
 */
export const DEFAULT_PROMPT_MAX_LENGTH = 2000;

/** The longest title of a presentation plan and of each of its components. */
export const PLAN_TITLE_MAX_LENGTH = 80;

/** The most components a presentation plan may name. */
export const PLAN_MAX_COMPONENTS = 4;

/**
 * The keys of the labels chat's components make themselves, scoped as the owner's i18n design has them (#239): one
 * per aggregate a measure can take (#328).
 */
export const A2UI_MESSAGE_KEYS = {
  Components: {
    Chat: {
      A2ui: {
        Measure: {
          Sum: 'components.chat.a2ui.measure.sum',
          Avg: 'components.chat.a2ui.measure.avg',
          Min: 'components.chat.a2ui.measure.min',
          Max: 'components.chat.a2ui.measure.max',
          Count: 'components.chat.a2ui.measure.count',
        },
      },
    },
  },
} as const;

const MEASURE = A2UI_MESSAGE_KEYS.Components.Chat.A2ui.Measure;

/**
 * Each aggregate's label key, typed by the aggregates a query can ask for, so a new one fails to compile until it has
 * a label; a builder looks its key up here, never by the aggregate's name.
 */
export const MEASURE_MESSAGE_KEYS: { readonly [Fn in Measure['fn']]: string } = {
  sum: MEASURE.Sum,
  avg: MEASURE.Avg,
  min: MEASURE.Min,
  max: MEASURE.Max,
  count: MEASURE.Count,
};

/** The `en-US` text of each; `{column}` is the measured column's own label, a message descriptor formatted first. */
export const A2UI_MESSAGES: Messages = {
  [MEASURE.Sum]: 'Total {column}',
  [MEASURE.Avg]: 'Average {column}',
  [MEASURE.Min]: 'Minimum {column}',
  [MEASURE.Max]: 'Maximum {column}',
  [MEASURE.Count]: 'Count of {column}',
};

// PostgreSQL's text holds no NUL, and jsonb refuses its escape and a lone surrogate's (PostgreSQL 18 docs 8.3 and
// 8.14). U+FFFD takes each one's place, as String.prototype.toWellFormed does for a surrogate; that method is ES2024,
// past this workspace's es2022 lib. With the u flag a surrogate pair is one code point, so only a half alone matches

/** A lone surrogate, either half of a pair on its own. */
export const LONE_SURROGATE = /\p{Surrogate}/gu;

/** What takes the place of a character PostgreSQL cannot store: U+FFFD. */
export const REPLACEMENT = '�';
