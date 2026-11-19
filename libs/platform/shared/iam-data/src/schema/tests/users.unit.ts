import { datasetMetadata } from '../../helpers/index.ts';
import { columnRoles } from '../../helpers/roles.ts';
import { userProfiles, users } from '../users.ts';

describe('iam user profiles', () => {
  it('show the display name as a text dimension marked possibly personal', () => {
    expect(datasetMetadata(userProfiles).columns.find((item) => item.key === 'displayName')).toMatchObject({
      role: 'dimension',
      type: 'text',
      pii: 'possible',
      constraints: { required: true },
    });
  });

  it("keep the user id a key, out of the profile's metadata", () => {
    expect(datasetMetadata(userProfiles).columns.map((item) => item.key)).not.toContain('userId');
  });

  it("make every user column of iam.users show the user's display name", () => {
    const userColumns = columnRoles(users).filter((info) => info.role === 'audit_user');
    expect(userColumns.map((info) => info.key)).toEqual(['createdByUserId', 'updatedByUserId', 'deletedByUserId']);
    for (const info of userColumns) expect(info.value).toBe(userProfiles.displayName);
  });
});
