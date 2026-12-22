// Uygulamayı derler, sonra çevrimdışı çalışma dosyasını (sw.js) üretir.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const out = 'dist/client';
const started = Date.now();
const { status } = spawnSync(
  process.execPath,
  ['node_modules/vinext/dist/cli.js', 'build'],
  { stdio: 'inherit' },
);
if (status) {
  // Windows'ta Node, derleme bittikten sonra kapanırken arada bir düşüyor.
  let finished = false;
  try {
    finished = statSync(join(out, 'index.html')).mtimeMs > started;
  } catch {
    /* Çıktı yok: derleme gerçekten başarısız. */
  }
  if (process.platform !== 'win32' || !finished) process.exit(status);
}

const skip =
  /^(?:\.|_headers|404\.html|index\.txt|sw\.js|vinext-client-entry|screenshots\/|icons\/(?:og|icon-512|maskable|apple))|\/\.|\.(?:map|txt)$/;
const files = readdirSync(out, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile())
  .map((entry) =>
    relative(out, join(entry.parentPath, entry.name)).split(sep).join('/'),
  )
  .filter((file) => !skip.test(file))
  .sort();
const template = readFileSync('scripts/sw.template.js', 'utf8');
const hash = createHash('sha256').update(template);
for (const file of files)
  hash.update(file).update(readFileSync(join(out, file)));
const version = hash.digest('hex').slice(0, 12);
const urls = files.map((file) => (file === 'index.html' ? '/' : `/${file}`));
writeFileSync(
  join(out, 'sw.js'),
  template
    .replace('__VERSION__', version)
    .replace('__FILES__', JSON.stringify(urls, null, 2)),
);
const size = files.reduce((s, f) => s + statSync(join(out, f)).size, 0);
console.log(
  `  sw.js: ${files.length} dosya, ${Math.round(size / 1024)} KB, sürüm ${version}`,
);
