// `make diagrams`: check every Mermaid diagram in docs/diagrams and draw each one to an SVG file,
// offline, with the free Mermaid library (MIT) in Playwright's Chromium. The SVGs open in any
// browser and print without any tool. A diagram that does not parse stops the run, with its file
// and heading.
//
// node scripts/render-diagrams.mjs          check and write docs/diagrams/svg/*.svg
// node scripts/render-diagrams.mjs --check  check only

import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '@playwright/test';

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../../docs/diagrams');
const out = path.join(docs, 'svg');
const checkOnly = process.argv.includes('--check');
const mermaidJs = createRequire(import.meta.url).resolve('mermaid/dist/mermaid.min.js');

/** Every ```mermaid block in a Markdown file, with the heading above it. */
function blocks(markdown) {
  const found = [];
  let heading = '';
  let code = null;
  for (const line of markdown.split('\n')) {
    if (code === null && line.startsWith('#')) heading = line.replace(/^#+\s*/, '');
    else if (code === null && line.trim() === '```mermaid') code = [];
    else if (code !== null && line.trim() === '```') {
      found.push({ heading, code: code.join('\n') });
      code = null;
    } else if (code !== null) code.push(line);
  }
  return found;
}

const slug = (text) =>
  text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);

const files = (await readdir(docs)).filter((f) => f.endsWith('.md')).sort();
const diagrams = [];
for (const file of files) {
  const found = blocks(await readFile(path.join(docs, file), 'utf8'));
  found.forEach((b, i) => {
    const name = `${file.replace(/\.md$/, '')}-${String(i + 1).padStart(2, '0')}-${slug(b.heading)}`;
    diagrams.push({ file, name, ...b });
  });
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html><body></body></html>');
await page.addScriptTag({ path: mermaidJs });
await page.evaluate(() => {
  // Plain SVG text (no HTML inside the SVG), so the files open the same everywhere.
  window.mermaid.initialize({
    startOnLoad: false,
    theme: 'neutral',
    look: 'classic',
    htmlLabels: false,
    securityLevel: 'strict',
    // The same diagram gives the same file every run, so git shows only real changes.
    deterministicIds: true,
    deterministicIDSeed: 'hisabsar',
    handDrawnSeed: 1,
  });
});

const failed = [];
const drawn = [];
for (const [i, d] of diagrams.entries()) {
  const result = await page.evaluate(
    async ({ id, code }) => {
      try {
        const { svg } = await window.mermaid.render(id, code);
        return { svg };
      } catch (error) {
        return { error: String(error instanceof Error ? error.message : error) };
      }
    },
    { id: `d${String(i)}`, code: d.code },
  );
  if (result.error) failed.push(`${d.file} › ${d.heading}\n  ${result.error.split('\n')[0]}`);
  else drawn.push({ ...d, svg: result.svg });
}
await browser.close();

if (failed.length > 0) {
  console.error(`${String(failed.length)} of ${String(diagrams.length)} diagrams do not parse:`);
  for (const f of failed) console.error(`- ${f}`);
  process.exit(1);
}
if (!checkOnly) {
  await rm(out, { recursive: true, force: true });
  await mkdir(out);
  for (const d of drawn) await writeFile(path.join(out, `${d.name}.svg`), d.svg);
}
console.log(
  `${String(diagrams.length)} diagrams parse${checkOnly ? '' : `; SVGs in docs/diagrams/svg`}.`,
);
