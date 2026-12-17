// Regenerate every screen's scoped stylesheet: src/styles/source/<name>.css -> src/styles/pages/<name>.css,
// scoped to html.<name>-page. Run with `npm run styles:scope` after editing a source stylesheet.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const dir = 'src/styles/source';
for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.css'))) {
  const name = path.basename(f, '.css');
  execFileSync(process.execPath, ['scripts/scope-css.mjs', `${dir}/${f}`, `src/styles/pages/${f}`, `${name}-page`], { stdio: 'inherit' });
}
