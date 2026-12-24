import { loginName } from './role-names.ts';

/**
 * `url` connecting as the tenant's login for `base` (`fin_rdr`). The tenant is the URL's database name (the tenant
 * database is named after the tenant), so one URL reaches every login of that tenant; any user name in `url` is
 * replaced.
 */
export function tenantLoginUrl(url: string, base: string): string {
  const login = new URL(url);
  const tenant = decodeURIComponent(login.pathname.slice(1));
  if (tenant === '') {throw new TypeError('url must name the tenant database');}
  login.username = encodeURIComponent(loginName(tenant, base));
  return login.href;
}
