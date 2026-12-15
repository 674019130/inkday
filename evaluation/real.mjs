// Local only. No writes, no fixture snapshots, no logging of diary text.
import { build } from 'vite';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const compiled = await build({
  configFile: false,
  logLevel: 'error',
  build: { write: false, lib: { entry: 'evaluation/runtime.ts', formats: ['es'], fileName: 'runtime' } },
});
const { loadVault, JournalIndex, clean, recognize, fresh } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled[0].output[0].code).toString('base64')
);
const [mode, root, executable = 'src-tauri/target/ml/inkday-recognizer'] = process.argv.slice(2);
if (!['vault', 'public'].includes(mode) || !root) throw Error('Expected vault <directory> or public <sample.json>');
const files = {};
if (mode === 'vault')
  for (const folder of ['journal', 'people', 'lists', '.inkday']) {
    if (!existsSync(join(root, folder))) continue;
    for (const file of readdirSync(join(root, folder), { withFileTypes: true })) {
      if (!file.isFile() || !file.name.endsWith('.md')) continue;
      files[folder + '/' + file.name] = readFileSync(join(root, folder, file.name), 'utf8');
    }
  }
const v = loadVault(files),
  index = new JournalIndex();
const lines = mode === 'vault' ? index.sentences(v) : JSON.parse(readFileSync(root, 'utf8')).map((text) => ({ text }));
const sentences = lines.map((l) => clean(l.text));
const batches = [];
for (let i = 0; i < sentences.length; i += 32)
  batches.push(JSON.stringify(sentences.slice(i, i + 32).map((t) => (t.length <= 1024 ? t : ''))));
const start = performance.now();
const proc = spawnSync(executable, [], {
  input: batches.join('\n') + '\n',
  encoding: 'utf8',
  maxBuffer: 64 * 1024 * 1024,
});
if (proc.status !== 0) throw Error('helper failed');
const results = proc.stdout
  .trim()
  .split('\n')
  .flatMap((t) => JSON.parse(t));
if (results.length !== sentences.length || results.includes(null)) throw Error('incomplete predictions');
const counts = {},
  sample = [],
  kinds = [],
  triggers = [];
const started = performance.now();
let hits = 0,
  models = 0,
  changed = 0;
for (const [i, t] of sentences.entries()) {
  const pending = lines[i].pending ?? false;
  const facts = recognize(t, v, results[i], pending);
  index.hints.set(t, results[i]);
  if (facts.length) hits++;
  if (facts.some((f) => f.via === 'model')) models++;
  if (
    JSON.stringify(facts.map((f) => [f.kind, f.name, f.phase]).sort()) !==
    JSON.stringify(
      recognize(t, v, [], pending)
        .map((f) => [f.kind, f.name, f.phase])
        .sort(),
    )
  )
    changed++;
  kinds.push(facts.map((f) => [f.kind, f.phase, f.via]));
  for (const f of facts) {
    counts[f.kind] = (counts[f.kind] ?? 0) + 1;
    if (mode === 'public' && process.env.AUDIT === '1') {
      const pos = t.indexOf(f.name);
      sample.push([
        i,
        f.kind,
        f.phase,
        f.name,
        t.slice(Math.max(0, pos - 13), Math.max(pos, 0) + f.name.length + 14).replace(/@[^\s:：]+/g, '@…'),
      ]);
    }
  }
  if (mode === 'vault')
    triggers.push({
      chars: t.length,
      task: !!lines[i].task,
      model: results[i].map((h) => h.label),
      categories: kinds[i],
    });
}
console.log(
  JSON.stringify({
    lines: lines.length,
    hits,
    models,
    changed,
    counts,
    helperMs: Math.round(started - start),
    rulesAndComparisonMs: Math.round(performance.now() - started),
    ...(mode === 'vault'
      ? { days: Object.keys(v.days).length, entries: index.collect(v, fresh()).length, triggers }
      : {}),
  }),
);
if (sample.length) for (const a of sample) console.log(JSON.stringify(a));
