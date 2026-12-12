#!/usr/bin/env node
/**
 * check-version-consistency — fail CI when the release version and the pages
 * that claim it disagree.
 *
 * The v8 review caught the site /changelog lagging one release behind the
 * footer and GitHub. Rather than trusting a checklist, compare the sources:
 *   package.json version  ==  footer constant in Layout.tsx
 *                         ==  the "Current" heading in ChangelogPage.tsx
 *                         ==  the latest CHANGELOG.md section
 */

import { readFileSync } from 'node:fs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

const pkg = JSON.parse(read('package.json'));
const version = pkg.version;

const layout = read('src/components/Layout.tsx');
const footerMatch = layout.match(/·\s*v(\d+\.\d+\.\d+)/);
const footerVersion = footerMatch?.[1] ?? null;

const changelogPage = read('src/pages/ChangelogPage.tsx');
const currentMatch = changelogPage.match(/v(\d+\.\d+\.\d+)[^<]*<\/h2>\s*<span[^>]*>\s*(?:Current|\{[^}]*\})/s)
  ?? changelogPage.match(/<h2[^>]*>v(\d+\.\d+\.\d+)[^<]*<\/h2>/);
const pageVersion = currentMatch?.[1] ?? null;

const changelogMd = read('CHANGELOG.md');
const mdMatch = changelogMd.match(/^## \[(\d+\.\d+\.\d+)\]/m);
const mdVersion = mdMatch?.[1] ?? null;

const checks = [
  ['package.json', version],
  ['footer (Layout.tsx)', footerVersion],
  ['/changelog page', pageVersion],
  ['CHANGELOG.md top entry', mdVersion],
];

let failed = false;
for (const [label, value] of checks) {
  const ok = value === version;
  if (!ok) failed = true;
  process.stdout.write(`${ok ? 'OK  ' : 'FAIL'} ${label.padEnd(24)} ${value ?? '(not found)'}\n`);
}

// Exactly one "Current" badge: the v10 review found two entries claiming it.
// Count badge spans only (the label immediately before </span>); prose may
// legitimately mention the word.
const currentBadges = (changelogPage.match(/Current\s*<\/span>/g) ?? []).length;
const badgeOk = currentBadges === 1;
if (!badgeOk) failed = true;
process.stdout.write(
  `${badgeOk ? 'OK  ' : 'FAIL'} ${'/changelog "Current" count'.padEnd(24)} ${currentBadges}\n`,
);

if (failed) {
  process.stderr.write(
    `\nVersion mismatch: package.json is ${version}. Update the footer, /changelog, and CHANGELOG.md in the same commit.\n`,
  );
  process.exit(1);
}

process.stdout.write(`\nAll surfaces report v${version}.\n`);
