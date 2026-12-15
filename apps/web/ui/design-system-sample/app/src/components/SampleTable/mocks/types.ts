/** One row of the sample table: raw values, formatted for the reader only when shown. */
export interface MockRow {
  /**
   * Timestamp when the sample record was created.
   * @example new Date(2026, 10, 20, 9, 12)
   */
  createdAt: Date;

  /**
   * Display name of the user who created the record.
   * @example 'Sample User A'
   */
  createdBy: string;

  /**
   * Target due date for the record.
   * @example new Date(2026, 11, 2)
   */
  due: Date;

  /**
   * Stable row identifier used for selection and keying.
   * @example 'alpha'
   */
  id: string;

  /**
   * Human-readable display name for the sample record.
   * @example 'Item alpha'
   */
  name: string;

  /**
   * Sample owner display name.
   * @example 'Sample User A'
   */
  owner: string;

  /**
   * Unit price in USD formatted as currency.
   * @example 14
   */
  price: number;

  /**
   * Item count displayed as a formatted integer.
   * @example 12
   */
  quantity: number;

  /**
   * Geographic region label.
   * @example 'North'
   */
  region: string;

  /**
   * Lifecycle state shown in the status column.
   * @example 'Active'
   */
  status: string;
}

/** Seed template repeated across phonetic words to synthesize sample rows. */
export interface Pattern {
  /**
   * Day, hour, and minute in November 2026 used for the base creation timestamp.
   * @example [20, 9, 12]
   */
  created: [day: number, hour: number, minute: number];

  /**
   * Sample creator display name.
   * @example 'Sample User A'
   */
  createdBy: string;

  /**
   * Day of December 2026 used as the base due date.
   * @example 2
   */
  dueDay: number;

  /**
   * Sample owner display name.
   * @example 'Sample User A'
   */
  owner: string;

  /**
   * Sample USD price.
   * @example 14
   */
  price: number;

  /**
   * Sample item count.
   * @example 12
   */
  quantity: number;

  /**
   * Sample region label.
   * @example 'North'
   */
  region: string;

  /**
   * Lifecycle state label.
   * @example 'Active'
   */
  status: string;
}
