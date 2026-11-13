import { rdsLikeAdminDdl, rdsLikeAdminName } from '../rds-like-admin.ts';

describe('rdsLikeAdminName', () => {
  it('is a lowercase identifier that needs no quoting, different each call', () => {
    expect(rdsLikeAdminName()).toMatch(/^t_rds_[0-9a-f]{10}$/);
    expect(rdsLikeAdminName()).not.toBe(rdsLikeAdminName());
  });
});

describe('rdsLikeAdminDdl', () => {
  it('creates a non-superuser with CREATEDB and CREATEROLE and ADMIN on the migrator group and the given groups', () => {
    expect(rdsLikeAdminDdl({ name: 't_rds_1', groups: ['fin_reader'], passwordLiteral: "'pw'" })).toEqual([
      "CREATE ROLE t_rds_1 LOGIN NOSUPERUSER CREATEDB CREATEROLE PASSWORD 'pw'",
      "ALTER ROLE t_rds_1 SET createrole_self_grant = ''",
      'GRANT db_migrator TO t_rds_1 WITH ADMIN OPTION',
      'GRANT fin_reader TO t_rds_1 WITH ADMIN OPTION',
    ]);
  });

  it.each(['Fin', 'fin; DROP ROLE x', '"fin"', ''])('refuses the group name %j', (group) => {
    expect(() => rdsLikeAdminDdl({ name: 't_rds_1', groups: [group], passwordLiteral: "'pw'" })).toThrow(`not a plain role name: ${group}`);
  });
});
