import { relative } from 'node:path';
import type { Plugin } from 'vite';

export const STYLE_FILE = /\.(css|scss|sass|less|styl|stylus|pcss|postcss)(\?.*)?$/;

export function cssMessage(file: string): string {
  return `${file}: CSS files are not supported. Define styles in code from design tokens.`;
}

export function noCssPlugin(root: string): Plugin {
  return {
    name: 'tools-build:no-css',
    enforce: 'pre',
    load(id) {
      if (!STYLE_FILE.test(id)) {return null;}
      return this.error(cssMessage(relative(root, id.split('?')[0] ?? id)));
    },
  };
}
