// Colours come from the theme tokens (Documentation/design.md). A raw Tailwind
// palette class in a component is what would leave a custom theme half-applied.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const RAW = /(?<![\w-])(?:bg|text|border|ring|ring-offset|from|via|to|placeholder|accent|divide|fill|stroke|outline|caret|shadow|decoration)-(?:stone|gray|zinc|neutral|slate|jade|parchment|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|black|white)(?:-\d+)?(?:\/\d+)?(?![\w-])/g;
// A white ring on a tag's own colour dot reads the same in every theme.
const ALLOWED = /^ring-white\/\d+$/;

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

const problems = [];
for (const file of walk('src')) {
  if (!/\.(tsx?|css)$/.test(file) || file.endsWith('fonts.css')) continue;
  readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    for (const [match] of line.matchAll(RAW)) {
      if (!ALLOWED.test(match)) problems.push(`${file}:${i + 1}  ${match}`);
    }
  });
}

// A custom theme derives every colour token; a token missing there would stay Noctis.
const SIZES = new Set(['sheet-radius', 'sheet-inset', 'tab-pill-h', 'control-h']);
const derived = readFileSync('src/themes/customTheme.ts', 'utf8');
for (const [, name] of readFileSync('src/themes/emerald-noctis.css', 'utf8').matchAll(/^\s*--([a-z0-9-]+):/gm)) {
  if (!SIZES.has(name) && !derived.includes(`'${name}':`)) problems.push(`src/themes/customTheme.ts  missing token ${name}`);
}

// The tab colours' shades are written twice — in the theme files and in
// TAB_COLOR_SHADES for custom themes (CSS cannot import them); both must agree.
const tabShades = readFileSync('src/lib/tabColors.ts', 'utf8');
for (const [file, kind] of [['emerald-noctis.css', 'dark'], ['emerald-parchment.css', 'light']]) {
  const block = tabShades.match(new RegExp(`${kind}: \\{([^}]*)\\}`))?.[1] ?? '';
  const ts = Object.fromEntries([...block.matchAll(/([a-z]+): '(#[0-9a-f]+)'/g)].map(([, n, v]) => [n, v]));
  const css = readFileSync(`src/themes/${file}`, 'utf8');
  const fromCss = Object.fromEntries([...css.matchAll(/--tab-color-([a-z]+):\s*([^;]+);/g)].map(([, n, v]) => [n, v.trim()]));
  for (const name of new Set([...Object.keys(ts), ...Object.keys(fromCss)])) {
    if (ts[name] !== fromCss[name]) problems.push(`src/themes/${file}  --tab-color-${name} is ${fromCss[name]}, TAB_COLOR_SHADES.${kind} has ${ts[name]}`);
  }
}

if (problems.length) {
  console.error(`✗ ${problems.length} colour problems (raw colour classes, tokens missing for custom themes, tab shades out of step):\n${problems.join('\n')}`);
  process.exit(1);
}
console.log('✓ Colours: no raw classes, custom-theme tokens complete, tab shades in step');
