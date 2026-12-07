import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const portal of ['official', 'admin', 'signin']) {
  const html = readFileSync(new URL(`../public/${portal}.html`, import.meta.url), 'utf8');
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .map(match => match[1]).filter(Boolean);
  assert.ok(scripts.length > 0);
  for (const source of scripts) new Function(source);
}
