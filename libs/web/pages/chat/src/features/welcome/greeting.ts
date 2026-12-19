// By the browser's clock: morning from midnight, afternoon from noon, evening from 6 PM
function partOfDay(hour: number): string {
  if (hour >= 18) {return 'evening';}
  if (hour >= 12) {return 'afternoon';}
  return 'morning';
}

/** The welcome's heading for an hour (0 to 23), e.g. "Good evening, Avery", or "Good evening" without a name. */
export function greeting(hour: number, firstName?: string): string {
  const words = `Good ${partOfDay(hour)}`;
  return firstName === undefined ? words : `${words}, ${firstName}`;
}
