import { assetMessage, outputMessage } from './assets.ts';
import { STYLE_FILE, cssMessage } from './no-css.ts';

describe('no-css', () => {
  it.each(['a.css', 'a.module.css', 'a.scss', 'a.sass', 'a.less', 'a.styl', 'a.stylus', 'a.pcss', 'a.postcss', 'a.css?inline'])(
    'matches %s',
    (id) => {
      expect(STYLE_FILE.test(id)).toBe(true);
    },
  );

  it.each(['a.ts', 'a.tsx', 'css.ts', 'a.css.ts'])('ignores %s', (id) => {
    expect(STYLE_FILE.test(id)).toBe(false);
  });

  it('names the file and the alternative', () => {
    expect(cssMessage('src/app.css')).toBe(
      'src/app.css: CSS files are not supported. Define styles in code from design tokens.',
    );
  });
});

describe('assets', () => {
  it('names the file, size, and limit', () => {
    expect(assetMessage('src/logo.png', 20480, 8192)).toBe(
      'src/logo.png is 20480 bytes, over the 8192-byte inline limit. Host it externally (shell or CDN) and reference it by URL.',
    );
  });

  it('names non-JavaScript output', () => {
    expect(outputMessage('logo.png')).toBe('logo.png: only JavaScript output is supported');
  });
});
