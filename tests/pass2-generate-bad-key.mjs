// QA pass 2: US-29 c3. generate.js refuses a key whose rows don't match its printed totals.
// Works on REAL COPIES in the folder given (made with mktemp -d); only node_modules is a symlink.
// Run: node tests/pass2-generate-bad-key.mjs <empty folder>
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checker } from './pass2-checks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = fs.realpathSync(process.argv[2]);
const t = checker();
const sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const sums = () => {
  const base = path.join(ROOT, 'evals/cases');
  return fs.readdirSync(base, { recursive: true }).map((f) => path.join(base, f)).filter((f) => fs.statSync(f).isFile()).sort()
    .map((f) => `${sha(f)}  ${path.relative(ROOT, f)}`).join('\n');
};
const before = sums();

const FILES = ['package.json', 'evals/generate.js', 'evals/key-check.js', 'lib/categories.js', 'evals/cases/C01/key.json', 'evals/cases/C01/card.json', 'evals/cases/C01/rules.json', 'evals/cases/C01/statement.pdf'];
for (const f of FILES) {
  fs.mkdirSync(path.dirname(path.join(T, f)), { recursive: true });
  fs.copyFileSync(path.join(ROOT, f), path.join(T, f), fs.constants.COPYFILE_EXCL);
}
fs.symlinkSync(path.join(ROOT, 'node_modules'), path.join(T, 'node_modules'));
t.check('every copied file is a real file, not a symlink', FILES.every((f) => fs.lstatSync(path.join(T, f)).isFile()), `${FILES.length} files in ${T}`);
const [a, b] = [sha(path.join(ROOT, 'evals/generate.js')), sha(path.join(T, 'evals/generate.js'))];
t.check('the copied generate.js is byte-identical to the original', a === b, `${a.slice(0, 16)} = ${b.slice(0, 16)}`);

const pdf = path.join(T, 'evals/cases/C01/statement.pdf');
const keyFile = path.join(T, 'evals/cases/C01/key.json');
const run = (label) => {
  const r = spawnSync(process.execPath, [path.join(T, 'evals/generate.js')], { cwd: T, encoding: 'utf8' });
  console.log(`--- ${label}: exit ${r.status}\n${(r.stdout + r.stderr).trim()}\n---`);
  return r;
};

// Control: the good key, with the PDF removed first.
fs.unlinkSync(pdf);
const good = run('control, good key');
t.check('control: the good key exits 0 and writes a PDF', good.status === 0 && fs.existsSync(pdf) && fs.readFileSync(pdf).subarray(0, 5).toString() === '%PDF-', `exit ${good.status}, statement.pdf exists: ${fs.existsSync(pdf)}`);

// The bad key: one amount changed, the PDF removed first.
if (fs.existsSync(pdf)) fs.unlinkSync(pdf);
const key = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
const row = key.rows.find((r) => /UBER/.test(r.raw_description));
const old = row.amount;
row.amount = 57.65;
fs.writeFileSync(keyFile, JSON.stringify(key, null, 2));
console.log(`      changed C01 page ${row.page} line ${row.line} amount ${old} -> ${row.amount}; statement.pdf exists before the run: ${fs.existsSync(pdf)}`);
const bad = run('bad key');
const pdfs = fs.readdirSync(path.join(T, 'evals'), { recursive: true }).filter((f) => f.endsWith('.pdf'));
t.check('bad key: prints the refusal', /REFUSED: C01 key: .*printed 648\.10, rows give 658\.10/.test(bad.stderr) && bad.stderr.includes('No PDF was written.'), bad.stderr.split('\n')[0]);
t.check('bad key: exits non-zero', typeof bad.status === 'number' && bad.status !== 0, `exit ${bad.status}`);
t.check('bad key: writes no PDF', pdfs.length === 0, `${pdfs.length} PDFs under the temp evals/`);

const after = sums();
console.log(after);
t.check('every file under the real evals/cases/ is unchanged', before === after, `${after.split('\n').length} files, checksums before = after: ${before === after}`);
console.log(t.failures ? `PASS2 GENERATE: FAIL (${t.failures})` : 'PASS2 GENERATE: PASS');
process.exit(t.failures ? 1 : 0);
