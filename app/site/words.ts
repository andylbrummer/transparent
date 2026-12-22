/** Puts the words of copy.json into the page: {{stops.sea.heading}} is copy.stops.sea.heading, escaped. */

const ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

export function fillWords(html: string, copy: unknown): string {
  return html.replace(/\{\{([\w.-]+)\}\}/g, (_, path: string) => {
    const words = path.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], copy);
    if (typeof words !== 'string') throw new Error(`copy.json has no words at ${path}`);
    return words.replace(/[&<>"]/g, (c) => ESCAPES[c] ?? c);
  });
}
