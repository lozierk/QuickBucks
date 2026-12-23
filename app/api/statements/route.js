// POST /api/statements: upload a statement PDF (R1) and refuse a file already imported (R11).
// GET  /api/statements: the user's statements, newest first, in the short form (US-33).
import { createHash, randomUUID } from 'node:crypto';
import { route, json, must, ApiError } from '../../../lib/api/http.js';
import { supabaseServer } from '../../../lib/supabase-server.js';
import { countPdfPages } from '../../../lib/extraction/pdf-text.js';
import {
  expireStaleReads,
  loadStatementContext,
  shortStatement,
  statementRecord,
} from '../../../lib/api/statements.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 100;
const BUCKET = 'statements';

const notPdf = () => new ApiError(400, 'not_a_pdf', 'Please upload a PDF statement.');
const duplicate = () => new ApiError(409, 'duplicate_statement', 'This statement was already imported.');

export const POST = route(async ({ request, user }) => {
  let form;
  try {
    form = await request.formData();
  } catch {
    throw notPdf();
  }
  const file = form.get('file');
  if (!file || typeof file === 'string') throw notPdf();

  // The 10 MB check runs after the body is read (fine locally; noted for a deploy).
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new ApiError(413, 'file_too_large', 'Statements must be 10 MB or smaller.');
  if (bytes.subarray(0, 4).toString('latin1') !== '%PDF') throw notPdf();

  // S3: count physical pages before anything is stored.
  let pages;
  try {
    pages = await countPdfPages(bytes);
  } catch {
    throw notPdf();
  }
  if (pages > MAX_PAGES) {
    throw new ApiError(400, 'too_many_pages', 'This PDF has more than 100 pages. QuickBucks reads statements of up to 100 pages.');
  }

  const fileHash = createHash('sha256').update(bytes).digest('hex');
  const db = supabaseServer();

  // R11 by file hash, this user's statements only (N6); discarded ones don't count.
  const existing = await findByHash(user.id, fileHash);
  if (existing) return answerForExisting(user.id, existing);

  // The storage path is built from the user's id and the statement's own id, never
  // the file name (D8).
  const id = randomUUID();
  const storagePath = `${user.id}/${id}.pdf`;
  const up = await db.storage.from(BUCKET).upload(storagePath, bytes, { contentType: 'application/pdf', upsert: false });
  if (up.error) throw new Error(`storage upload failed: ${up.error.message}`);

  const { error } = await db.from('statements').insert({
    id,
    user_id: user.id,
    file_name: String(file.name || 'statement.pdf').slice(0, 255),
    file_hash: fileHash,
    storage_path: storagePath,
    status: 'uploaded',
    pages_total: pages,
  });
  if (error) {
    // Remove only the file this request stored.
    await db.storage.from(BUCKET).remove([storagePath]);
    if (error.code === '23505') {
      // Two uploads of the same bytes at once: the loser rereads the winner (D8).
      const winner = await findByHash(user.id, fileHash);
      if (winner) return answerForExisting(user.id, winner);
    }
    throw new Error(`statement insert failed: ${error.message}`);
  }
  return json(await statementRecord(user.id, id), 201);
});

async function findByHash(userId, fileHash) {
  await expireStaleReads(userId);
  const rows = must(
    await supabaseServer()
      .from('statements')
      .select('id, status')
      .eq('user_id', userId)
      .eq('file_hash', fileHash)
      .neq('status', 'discarded')
      .limit(1),
    'duplicate check'
  );
  return rows[0] || null;
}

// A ready statement is a duplicate (409). One still at uploaded, reading or failed is
// returned as is (200), so the client retries extract or resumes polling (L10).
async function answerForExisting(userId, existing) {
  if (existing.status === 'ready') throw duplicate();
  return json(await statementRecord(userId, existing.id), 200);
}

export const GET = route(async ({ user }) => {
  await expireStaleReads(user.id);
  const statements = must(
    await supabaseServer()
      .from('statements')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .order('id'),
    'read statements'
  );
  const { byStatement, answers } = await loadStatementContext(user.id, statements.map((s) => s.id));
  return json({ statements: statements.map((st) => shortStatement(st, byStatement[st.id], answers)) });
});
