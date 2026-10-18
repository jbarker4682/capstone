import { existsSync, statSync } from 'node:fs';
import { relative } from 'node:path';
import type { Plugin } from 'vite';

const CODE_FILE = /\.([cm]?[jt]sx?|json)$/;

export function assetMessage(file: string, size: number, limit: number): string {
  return `${file} is ${size} bytes, over the ${limit}-byte inline limit. Host it externally (shell or CDN) and reference it by URL.`;
}

export function outputMessage(fileName: string): string {
  return `${fileName}: only JavaScript output is supported`;
}

export function assetsPlugin(limit: number, root: string): Plugin {
  return {
    name: 'tools-build:assets',
    enforce: 'pre',
    load(id) {
      const file = id.split('?')[0] ?? id;
      if (id.startsWith('\0') || CODE_FILE.test(file) || !existsSync(file)) return null;
      const { size } = statSync(file);
      return size > limit ? this.error(assetMessage(relative(root, file), size, limit)) : null;
    },
    generateBundle(_options, bundle) {
      for (const output of Object.values(bundle)) {
        if (!output.fileName.endsWith('.js')) this.error(outputMessage(output.fileName));
      }
    },
  };
}
