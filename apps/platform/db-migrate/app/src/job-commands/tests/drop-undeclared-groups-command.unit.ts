import { randomBytes } from 'node:crypto';
import { droppedGroupsMessage } from '../drop-undeclared-groups-command.ts';

describe('droppedGroupsMessage', () => {
  it('says there was nothing to drop', () => {
    expect(droppedGroupsMessage([])).toBe('no undeclared group roles to drop');
  });

  it('counts and names the roles dropped, in the order given', () => {
    const roles = [`a${randomBytes(4).toString('hex')}`, `b${randomBytes(4).toString('hex')}`];
    expect(droppedGroupsMessage(roles)).toBe(`dropped 2 undeclared group roles: ${roles[0]}, ${roles[1]}`);
  });
});
