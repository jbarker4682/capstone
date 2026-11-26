import { datasetMetadata, lookupRows } from '../../helpers/index.ts';
import { columnRoles } from '../../helpers/roles.ts';
import { roles } from '../roles.ts';
import { titles } from '../titles.ts';
import { userProfiles, users } from '../users.ts';

const metadataOf = (key: string) => datasetMetadata(userProfiles).columns.find((item) => item.key === key);

describe('iam user profiles', () => {
  it('show the display name as a text dimension marked possibly personal', () => {
    expect(datasetMetadata(userProfiles).columns.find((item) => item.key === 'displayName')).toMatchObject({
      role: 'dimension',
      type: 'text',
      pii: 'possible',
      constraints: { required: true },
    });
  });

  it('mark the login and the first and last names as possibly personal text', () => {
    for (const key of ['login', 'firstName', 'lastName']) expect(metadataOf(key)).toMatchObject({ type: 'text', pii: 'possible' });
  });

  it("show a role reference as the role's label and a title reference as the title's label", () => {
    expect(metadataOf('roleId')).toMatchObject({ type: 'text', values: lookupRows(roles).map((row) => row.value) });
    expect(metadataOf('titleId')).toMatchObject({ type: 'text', values: lookupRows(titles).map((row) => row.value) });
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
