import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : /\.tsx?$/.test(e.name) ? [join(dir, e.name)] : []));

describe('source rules', () => {
  it('never hides a save inside an optional call', () => {
    // `onSaved?.(await save())` skips the save when nobody listens, and the form closes as if it had worked.
    const found = files(join(__dirname, '../src')).filter((file) => /\?\.\(\s*await\b/.test(readFileSync(file, 'utf8')));
    expect(found).toEqual([]);
  });

  it('never uses the browser’s own dialogs', () => {
    const found = files(join(__dirname, '../src')).filter((file) => /\bwindow\.(alert|confirm|prompt)\(|(?<![\w.])alert\(/.test(readFileSync(file, 'utf8')));
    expect(found).toEqual([]);
  });
});
