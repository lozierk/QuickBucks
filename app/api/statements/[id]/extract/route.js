// POST /api/statements/{id}/extract: read the statement with Claude, run the R29 and R31
// checks, apply vendor rules and the card's answer, and fill the Review queue.
//
// Order of work (docs/api-contract.md): start a new attempt, read the header, refuse a
// known card-and-period duplicate before any row is read (zero row-reading calls, S11),
// read the rows, then one final save (qb_save_extraction) in one transaction.
//
// Attempts (D8): the progress writes and the failure write below are guarded in the
// query itself: they apply only while this attempt is the statement's current one and
// its status is still "reading". A read that wakes up late changes nothing.
//
// The client learns every outcome by polling GET /api/statements/{id}; the body of
// this reply is not relied on (note N7).
import { randomUUID } from 'node:crypto';
import { route, json, must, ApiError } from '../../../../../lib/api/http.js';
import { getStatement, statementRecord } from '../../../../../lib/api/statements.js';
import { selectAll } from '../../../../../lib/api/format.js';
import { supabaseServer } from '../../../../../lib/supabase-server.js';
import { vendorKey } from '../../../../../lib/vendor-key.js';
import {
  readStatementHeader,
  extractStatement,
  readPdfText,
  statementLinesFromText,
  countPdfPages,
  ExtractionError,
} from '../../../../../lib/extraction/index.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const conflict = {
  already_read: () => new ApiError(409, 'already_read', 'This statement has already been read.'),
  reading_in_progress: () => new ApiError(409, 'reading_in_progress', 'This statement is being read.'),
  statement_discarded: () => new ApiError(409, 'statement_discarded', 'This statement was discarded.'),
  duplicate_statement: () => new ApiError(409, 'duplicate_statement', 'This statement was already imported.'),
};

export const POST = route(async ({ user, params }) => {
  // getStatement first saves a read older than 10 minutes as failed (L10).
  const st = await getStatement(user.id, params.id);
  if (st.status === 'ready') throw conflict.already_read();
  if (st.status === 'discarded') throw conflict.statement_discarded();
  if (st.status === 'reading') throw conflict.reading_in_progress();

  const attempt = await startAttempt(user.id, st);
  const db = supabaseServer();

  try {
    const pdf = await download(st.storage_path);

    // Step 1: the card and the period, as their own step.
    const header = await readStatementHeader({ pdf });

    // R11 by card and period, before any row is read. Discarded statements don't count.
    const dup = must(
      await db
        .from('statements')
        .select('id')
        .eq('user_id', user.id)
        .eq('status', 'ready')
        .eq('card_last4', header.card_last4)
        .eq('period_start', header.period_start)
        .eq('period_end', header.period_end)
        .neq('id', st.id)
        .limit(1),
      'duplicate period check'
    );
    if (dup.length > 0) {
      await attempt.write({
        status: 'failed',
        error_code: 'duplicate_period',
        error: `This statement was already imported (card ending ${header.card_last4}, ${header.period_start} to ${header.period_end}).`,
      });
      throw conflict.duplicate_statement();
    }

    // Step 2: the rows, with the user's rules and saved card answers.
    const [rules, cards] = await Promise.all([
      selectAll(
        () => db.from('vendor_rules').select('vendor, vendor_key, category_id, varies').eq('user_id', user.id).order('id'),
        'read vendor rules'
      ),
      db.from('cards').select('last4, finance_charge_answer').eq('user_id', user.id),
    ]);
    const cardAnswers = {};
    for (const c of must(cards, 'read cards')) cardAnswers[c.last4] = c.finance_charge_answer;

    const result = await extractStatement({
      pdf,
      header,
      rules,
      cardAnswers,
      onProgress: (p) => attempt.progress(p),
    });
    await attempt.flush();

    // What the final save needs beyond the module's contract shape: the PDF's own
    // statement lines (R31), whether it has a text layer, its page count, and a
    // vendor_key on every row.
    const pdfText = await readPdfText(pdf);
    const pagesTotal = await countPdfPages(pdf);
    const payload = {
      issuer: result.statement.issuer,
      card_last4: result.statement.card_last4,
      period_start: result.statement.period_start,
      period_end: result.statement.period_end,
      pages_total: pagesTotal,
      printed_summary: result.statement.printed_summary,
      statement_lines: statementLinesFromText(pdfText, header),
      has_text_layer: pdfText.has_text_layer,
      unverified: result.checks.unverified,
      progress: { pages_read: pagesTotal, pages_total: pagesTotal, rows_found: result.rows.length },
      rows: result.rows.map((r) => ({ ...r, vendor_key: vendorKey(r.vendor) })),
    };

    const { data: saved, error } = await db.rpc('qb_save_extraction', {
      p_user_id: user.id,
      p_statement_id: st.id,
      p_attempt_id: attempt.id,
      p_result: payload,
    });
    if (error) throw new Error(`final save failed: ${error.message}`);
    if (!saved.saved) {
      if (saved.reason === 'duplicate_period') throw conflict.duplicate_statement();
      throw await staleAttempt(user.id, st.id);
    }
    return json(await statementRecord(user.id, st.id));
  } catch (err) {
    if (err instanceof ApiError) throw err;
    const why =
      err instanceof ExtractionError ? err.message : 'the statement could not be read. No rows were imported.';
    if (!(err instanceof ExtractionError)) console.error('Extract failed:', err && err.message ? err.message : err);
    const message = `Reading failed for ${st.file_name}: ${why}`;
    try {
      await attempt.write({ status: 'failed', error_code: 'reading_failed', error: message });
    } catch (writeErr) {
      console.error('Could not save the failed read:', writeErr.message);
    }
    throw new ApiError(502, 'reading_failed', message);
  }
});

// Starts a new attempt with a compare-and-set on the status and attempt we saw, so two
// clicks can't both start a read.
async function startAttempt(userId, st) {
  const db = supabaseServer();
  const id = randomUUID();
  const now = new Date().toISOString();
  let q = db
    .from('statements')
    .update({
      status: 'reading',
      attempt_id: id,
      attempt_started_at: now,
      progress: { pages_read: 0, pages_total: st.pages_total, rows_found: 0 },
      error: null,
      error_code: null,
      updated_at: now,
    })
    .eq('id', st.id)
    .eq('user_id', userId)
    .eq('status', st.status);
  q = st.attempt_id ? q.eq('attempt_id', st.attempt_id) : q.is('attempt_id', null);
  const started = must(await q.select('id'), 'start attempt');
  if (started.length === 0) throw conflict.reading_in_progress();

  // Every write for this attempt goes through here: only while it is current and reading.
  let chain = Promise.resolve();
  const write = async (fields) =>
    must(
      await db
        .from('statements')
        .update({ ...fields, updated_at: new Date().toISOString() })
        .eq('id', st.id)
        .eq('user_id', userId)
        .eq('attempt_id', id)
        .eq('status', 'reading'),
      'attempt write'
    );
  return {
    id,
    write,
    // Progress writes run one after another, in order, and never fail the read.
    progress(p) {
      chain = chain.then(() => write({ progress: p })).catch(() => {});
    },
    flush: () => chain,
  };
}

async function download(path) {
  const { data, error } = await supabaseServer().storage.from('statements').download(path);
  if (error) throw new Error(`statement file could not be read: ${error.message}`);
  return Buffer.from(await data.arrayBuffer());
}

// This read was replaced (a retry after 10 minutes, or a discard). Answer by the
// statement's current state.
async function staleAttempt(userId, id) {
  const st = await getStatement(userId, id);
  if (st.status === 'discarded') return conflict.statement_discarded();
  if (st.status === 'ready') return conflict.already_read();
  if (st.status === 'failed') return new ApiError(502, 'reading_failed', st.error || `Reading failed for ${st.file_name}.`);
  return conflict.reading_in_progress();
}
