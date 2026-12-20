// After the round cap, a finding that is still valid goes to a Backlog issue: resolution backlog, and a
// reason that names the issue (#116).
export function resolved(resolution: string, reason: string): boolean {
  if (reason.trim() === '' || reason === '?') {return false;}
  if (resolution === 'backlog') {return /#\d+/.test(reason);}
  return resolution === 'changed' || resolution === 'kept';
}
