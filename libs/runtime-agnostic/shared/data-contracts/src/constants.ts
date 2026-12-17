import type { Messages } from './types.ts';

/** A decimal's digits when its column declares no pattern of its own: an optional minus, digits, and optional decimals. */
export const DECIMAL_PATTERN = '^-?\\d+(\\.\\d+)?$';

/** `DECIMAL_PATTERN` as an expression, for the exact decimal comparison. */
export const DECIMAL_REGEX = /^-?\d+(\.\d+)?$/;

/** The rule kinds the contract declares, each of which `checkActionRules` must define. */
export const ACTION_RULE_KINDS = ['maxDate'] as const;

/** The keys of the rules' refusals, scoped as the owner's i18n design has them (#239). */
export const RULE_MESSAGE_KEYS = {
  Contracts: {
    Data: {
      Rules: {
        MaxDate: {
          AfterToday: 'contracts.data.rules.maxDate.afterToday',
        },
      },
    },
  },
} as const;

/** The `en-US` text of each rule refusal. */
export const RULE_MESSAGES: Messages = {
  [RULE_MESSAGE_KEYS.Contracts.Data.Rules.MaxDate.AfterToday]: 'must not be after today',
};

/** The keys of the field refusals, scoped as the owner's i18n design has them (#239). */
export const FIELD_MESSAGE_KEYS = {
  Contracts: {
    Data: {
      Fields: {
        Required: 'contracts.data.fields.required',
        Invalid: 'contracts.data.fields.invalid',
        Unknown: 'contracts.data.fields.unknown',
        NotListed: 'contracts.data.fields.notListed',
        Text: 'contracts.data.fields.text',
        Date: 'contracts.data.fields.date',
        Timestamp: 'contracts.data.fields.timestamp',
        Decimal: 'contracts.data.fields.decimal',
        Integer: 'contracts.data.fields.integer',
        MinLength: 'contracts.data.fields.minLength',
        MinLengthTrimmed: 'contracts.data.fields.minLengthTrimmed',
        MaxLength: 'contracts.data.fields.maxLength',
        MaxLengthTrimmed: 'contracts.data.fields.maxLengthTrimmed',
        Pattern: 'contracts.data.fields.pattern',
        MinValue: 'contracts.data.fields.minValue',
        MinValueExclusive: 'contracts.data.fields.minValueExclusive',
        MaxValue: 'contracts.data.fields.maxValue',
        MaxValueExclusive: 'contracts.data.fields.maxValueExclusive',
      },
    },
  },
} as const;

const FIELDS = FIELD_MESSAGE_KEYS.Contracts.Data.Fields;

/**
 * The `en-US` text of each field refusal; `{name}` is a value of the descriptor. A refusal names the rule, never the
 * value, which may be personal (FR-052). `Invalid` and `Unknown` are the sanitized text for refusals made by other
 * code (a library's schema, a key the action does not take), so every refusal a user sees is ours.
 */
export const FIELD_MESSAGES: Messages = {
  [FIELDS.Required]: 'is required',
  [FIELDS.Invalid]: 'is not a valid value',
  [FIELDS.Unknown]: 'is not a field this action takes',
  [FIELDS.NotListed]: 'must be one of the listed values',
  [FIELDS.Text]: 'must be text',
  [FIELDS.Date]: 'must be a date like {example}',
  [FIELDS.Timestamp]: 'must be a time like {example}',
  [FIELDS.Decimal]: 'must be a number with the allowed digits and decimals',
  [FIELDS.Integer]: 'must be a whole number',
  [FIELDS.MinLength]: 'must be at least {count} characters',
  [FIELDS.MinLengthTrimmed]: 'must be at least {count} characters after trimming',
  [FIELDS.MaxLength]: 'must be at most {count} characters',
  [FIELDS.MaxLengthTrimmed]: 'must be at most {count} characters after trimming',
  [FIELDS.Pattern]: 'does not have the expected form',
  [FIELDS.MinValue]: 'must be at least {bound}',
  [FIELDS.MinValueExclusive]: 'must be greater than {bound}',
  [FIELDS.MaxValue]: 'must be at most {bound}',
  [FIELDS.MaxValueExclusive]: 'must be less than {bound}',
};
