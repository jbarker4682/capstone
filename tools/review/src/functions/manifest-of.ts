import type { Manifest } from '../types.ts';

export function manifestOf(files: readonly { name: string; text: string }[]): Manifest {
  return new Map(files.map((file) => {
    const lines = file.text.split('\n');
    return [file.name, file.text.endsWith('\n') ? lines.slice(0, -1) : lines];
  }));
}
