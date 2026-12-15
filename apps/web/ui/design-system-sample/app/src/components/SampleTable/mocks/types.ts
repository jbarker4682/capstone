/** One row of the sample table: raw values, formatted for the reader only when shown. */
export interface MockRow {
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
   * Lifecycle state shown in the status column.
   * @example 'Active'
   */
  status: string;

  /**
   * Target due date for the record.
   */
  due: Date;

  /**
   * Item count displayed as a formatted integer.
   * @example 12
   */
  quantity: number;

  /**
   * Unit price in USD formatted as currency.
   * @example 14
   */
  price: number;

  /**
   * Geographic region label.
   * @example 'North'
   */
  region: string;

  /**
   * Timestamp when the sample record was created.
   */
  createdAt: Date;

  /**
   * Display name of the user who created the record.
   * @example 'Sample User A'
   */
  createdBy: string;
}

/** Seed template repeated across phonetic words to synthesize sample rows. */
export interface Pattern {
  /**
   * Sample owner display name.
   * @example 'Sample User A'
   */
  owner: string;

  /**
   * Lifecycle state label.
   * @example 'Active'
   */
  status: string;

  /**
   * Day of December 2026 used as the base due date.
   * @example 2
   */
  dueDay: number;

  /**
   * Sample item count.
   * @example 12
   */
  quantity: number;

  /**
   * Sample USD price.
   * @example 14
   */
  price: number;

  /**
   * Sample region label.
   * @example 'North'
   */
  region: string;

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
}
