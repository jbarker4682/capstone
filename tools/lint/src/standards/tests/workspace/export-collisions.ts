import ts from 'typescript';

// The names two or more projects export from their entry points, each with the projects that export it, sorted. The
// standing rules' dictionary ("workspace export name collision") is the controlling rule, so names are compared as
// exported: a vendor type re-exported by one project collides with another project's own symbol of that name (phase 5
// plan, note N3), and no alias is resolved to its declaration.
export function exportCollisions(entries: ReadonlyMap<string, string>, options: ts.CompilerOptions = {}): Readonly<Record<string, readonly string[]>> {
  const program = ts.createProgram([...entries.keys()], options);
  const checker = program.getTypeChecker();
  const exporters = new Map<string, Set<string>>();
  for (const [file, project] of entries) {
    const source = program.getSourceFile(file);
    const moduleSymbol = source === undefined ? undefined : checker.getSymbolAtLocation(source);
    if (moduleSymbol === undefined) {
      throw new Error(`${file} is not a module the compiler can read`);
    }
    for (const { name } of checker.getExportsOfModule(moduleSymbol)) {
      exporters.set(name, (exporters.get(name) ?? new Set()).add(project));
    }
  }
  return Object.fromEntries(
    [...exporters]
      .filter(([, projects]) => projects.size > 1)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, projects]) => [name, [...projects].sort()]),
  );
}
