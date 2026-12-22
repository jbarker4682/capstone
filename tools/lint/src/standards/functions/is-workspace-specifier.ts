// An import or export specifier that names a workspace project, by its package name or one of its subpaths
export function isWorkspaceSpecifier(specifier: string, projects: ReadonlySet<string>): boolean {
  return [...projects].some((name) => specifier === name || specifier.startsWith(`${name}/`));
}
