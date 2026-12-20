import { sections } from './sections.ts';

// Only the named section changes; every other byte of the body is kept.
export function replaceSection(body: string, heading: string, content: string): string {
  const block = `## ${heading}\n\n${content.trim()}\n`;
  const section = sections(body).find((s) => s.heading === heading);
  if (section === undefined) {return `${body.replace(/\n*$/, '')}\n\n${block}`;}
  const rest = body.slice(section.end);
  return body.slice(0, section.start) + block + (rest === '' ? '' : `\n${rest}`);
}
