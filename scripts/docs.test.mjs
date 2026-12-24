// SW-15 documentation checks. Links and headings must exist, and every
// requirement needs one row in the coverage matrix and the testing report.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = path => readFileSync(join(root, path), 'utf8');
// Tracked files plus new ones that Git does not ignore.
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'], { cwd: root, encoding: 'utf8' })
  .split('\n').filter(path => path && existsSync(join(root, path)));
const requirements = [...Array.from({ length: 17 }, (_, i) => 'FR-' + String(i + 1).padStart(2, '0')),
  ...Array.from({ length: 16 }, (_, i) => 'NFR-' + String(i + 1).padStart(2, '0'))];

const withoutCode = text => text.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').replace(/`[^`\n]*`/g, '``');

// GitHub's heading anchors: lower case, punctuation removed, spaces to hyphens.
export function anchors(markdown) {
  const seen = new Map();
  const found = new Set();
  for (const [, title] of markdown.replace(/^(```|~~~)[\s\S]*?^\1/gm, '').matchAll(/^#{1,6} +(.+?) *#*$/gm)) {
    const slug = title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '').trim().replace(/\s/g, '-');
    const repeat = seen.get(slug) ?? 0;
    seen.set(slug, repeat + 1);
    found.add(repeat ? slug + '-' + repeat : slug);
  }
  return found;
}

test('heading anchors follow GitHub', () => {
  assert.deepEqual([...anchors('# A · B 2026-12-25\n## The `x` file\n## The `x` file\n```\n# no\n```\n')],
    ['a--b-2026-12-25', 'the-x-file', 'the-x-file-1']);
});

test('relative links point at existing files and headings', () => {
  const broken = [];
  for (const file of files) {
    for (const [, target] of withoutCode(read(file)).matchAll(/\]\(<?([^)<>\s]+)>?\)/g)) {
      if (/^[a-z][a-z+.-]*:/i.test(target)) continue;
      const [path, anchor] = decodeURIComponent(target).split('#');
      const full = path ? join(root, dirname(file), path) : join(root, file);
      const where = file + ' → ' + target;
      if (!existsSync(full)) broken.push(where);
      else if (anchor && statSync(full).isFile() && full.endsWith('.md') &&
        !anchors(read(relative(root, full))).has(anchor)) broken.push(where);
    }
  }
  assert.deepEqual(broken, []);
});

for (const [name, path] of [['coverage matrix', 'context/progress-tracker.md'], ['testing report', 'docs/testing-report.md']]) {
  test('the ' + name + ' has one linked row for each of the 33 requirements', () => {
    const text = read(path);
    const section = name === 'coverage matrix' ? text.slice(text.indexOf('## Requirement coverage'), text.indexOf('## Device QA Log')) : text;
    for (const id of requirements) {
      const rows = section.split('\n').filter(line => line.startsWith('| ' + id + ' |'));
      assert.equal(rows.length, 1, id + ' rows in ' + path);
      assert.match(rows[0], /\]\([^)]+\)/, id + ' needs a link to its evidence');
      // The matrix heading says every row is Open unless marked Verified.
      if (name === 'testing report') assert.match(rows[0], /\| (Open|Verified)\b/, id + ' needs a status in ' + path);
    }
  });
}
