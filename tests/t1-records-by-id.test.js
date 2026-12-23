// T1 (docs/api-contract.md, "Scripts"; battle-plan M07): two different records fetched
// by id each come back as themselves; an absent id returns 404 not_found; no token
// returns 401 not_signed_in. Uses two eval statements, uploaded but not read, so no
// model call is made.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { qaUser, api, upload } from './helpers.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pdfA = fs.readFileSync(path.join(ROOT, 'evals/cases/C01/statement.pdf'));
const pdfB = fs.readFileSync(path.join(ROOT, 'evals/cases/C02/statement.pdf'));

test('T1: two statements by id, an absent id, and the signed-out path', async () => {
  const { token } = await qaUser('t1');

  const a = await upload(token, pdfA, 't1_statement_a.pdf');
  const b = await upload(token, pdfB, 't1_statement_b.pdf');
  assert.equal(a.status, 201, `upload A: ${JSON.stringify(a.data)}`);
  assert.equal(b.status, 201, `upload B: ${JSON.stringify(b.data)}`);
  assert.notEqual(a.data.id, b.data.id);
  assert.notEqual(a.data.file_hash, b.data.file_hash);

  // Each comes back as itself.
  for (const created of [a.data, b.data]) {
    const got = await api(`/api/statements/${created.id}`, { token });
    assert.equal(got.status, 200);
    assert.equal(got.data.id, created.id);
    assert.equal(got.data.file_name, created.file_name);
    assert.equal(got.data.file_hash, created.file_hash);
    assert.equal(got.data.status, 'uploaded');
    assert.equal('user_id' in got.data, false, 'user_id is never returned');
  }

  // An absent UUID.
  const missing = await api(`/api/statements/${randomUUID()}`, { token });
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error, 'not_found');

  // No token, and a broken token.
  const anon = await api(`/api/statements/${a.data.id}`);
  assert.equal(anon.status, 401);
  assert.deepEqual(anon.data, { error: 'not_signed_in', message: 'You are not signed in.' });
  const forged = await api(`/api/statements/${a.data.id}`, { token: `${token.slice(0, -4)}AAAA` });
  assert.equal(forged.status, 401);
  assert.equal(forged.data.error, 'not_signed_in');
});
