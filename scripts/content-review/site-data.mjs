// Is a row on the site today? The site shows what the synced JSON files in src/data/ hold.
// Read-only, and on purpose the only content-review module that names those files: this module has no
// write call, so tests/threshold-analysis.test.mjs (only the sync writes the pipeline files) stays exact.
// The sheet's status column is not reliable for this: the published CSV can show 「載入中…」.
import { readFileSync } from 'node:fs';

const ROOT = new URL('../../', import.meta.url);

function onSite(file, id) {
  const rows = JSON.parse(readFileSync(new URL(`src/data/${file}`, ROOT), 'utf8'));
  return rows.some((r) => r.id === id);
}

export const onSiteT1 = (id) => onSite('history.json', id);
export const onSiteT2 = (id) => onSite('discussions.json', id);
