'use client';
// /review: upload, reading progress, the banner, the card question and the Review queue
// (US-05 to US-16, US-30 to US-32, US-43). The client learns every reading outcome by
// polling GET /api/statements/{id} (note N7), never from the extract call's reply.

import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../lib/client.js';
import { categoryLabels, SKIPPED_TEXT } from '../format.js';
import SummaryBanner from './SummaryBanner.js';
import PendingStatements from './PendingStatements.js';
import ReviewRow from './ReviewRow.js';
import { AddRowForm, CardQuestion, DeletedRows, DiscardStatement, MissedLines } from './StatementParts.js';

const POLL_MS = 2000;
const NO_START_MS = 15000;

// Ready statements shown in Review: any with rows in the queue, or with nothing posted yet.
function activeIds(list, rows) {
  return list
    .filter((s) => s.status === 'ready' && (rows.some((r) => r.statement_id === s.id) || s.row_counts.posted === 0))
    .map((s) => s.id);
}

// "01/22 ADOBE *CREATIVE CLD 800-833-6687 CA 32.00" -> "ADOBE *CREATIVE CLD 800-833-6687 CA"
function vendorFromLine(text) {
  const cleaned = String(text || '')
    .replace(/^\s*(\d{1,2}\/\d{1,2}(\/\d{2,4})?\s+){1,2}/, '')
    .replace(/\s+-?\$?-?[\d,]+\.\d{2}-?\s*$/, '')
    .trim();
  return cleaned || String(text || '').trim();
}

function skippedMessage(res) {
  const posted = `Posted ${res.posted} row${res.posted === 1 ? '' : 's'}.`;
  if (!res.skipped.length) return posted;
  const counts = {};
  res.skipped.forEach((s) => s.blocked_reasons.forEach((r) => (counts[r] = (counts[r] || 0) + 1)));
  const why = Object.entries(counts)
    .map(([r, n]) => `${n} ${SKIPPED_TEXT[r] || r}`)
    .join(', ');
  return `${posted} Skipped ${res.skipped.length}: ${why}.`;
}

export default function ReviewScreen() {
  const [categories, setCategories] = useState([]);
  const [statements, setStatements] = useState([]);
  const [full, setFull] = useState({});
  const [rows, setRows] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [stalled, setStalled] = useState({});
  const [rowErrors, setRowErrors] = useState({});
  const [notice, setNotice] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [postingAll, setPostingAll] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const watchers = useRef({});
  const pending = useRef(new Set());
  const rowsRef = useRef(rows);
  rowsRef.current = rows;

  const mergeStatement = useCallback((st) => {
    setStatements((list) => (list.some((s) => s.id === st.id) ? list.map((s) => (s.id === st.id ? { ...s, ...st } : s)) : [st, ...list]));
  }, []);

  // After any Review edit, add, delete or post, refetch the statement (banner) and its Review
  // rows, so every row's blocked_reasons is current (US-11). Saves still in flight finish first,
  // and only the newest refetch for a statement is applied, so an older reply can't undo a later
  // save. ReviewRow keeps a draft unless that row's saved value changes.
  const refreshSeq = useRef({});
  const refreshStatement = useCallback(
    async (id) => {
      const seq = (refreshSeq.current[id] || 0) + 1;
      refreshSeq.current[id] = seq;
      try {
        await Promise.allSettled([...pending.current]);
        const [st, stRows] = await Promise.all([api.statement(id), api.reviewRows({ statement_id: id })]);
        if (refreshSeq.current[id] !== seq) return;
        setFull((f) => ({ ...f, [id]: st }));
        mergeStatement(st);
        setRows((rs) => [...rs.filter((r) => r.statement_id !== id), ...stRows]);
      } catch {
        // The next full load shows the current state.
      }
    },
    [mergeStatement]
  );

  const loadAll = useCallback(async (selectId) => {
    try {
      const [list, allRows] = await Promise.all([api.statements(), api.reviewRows()]);
      const active = activeIds(list, allRows);
      const fulls = await Promise.all(active.map((id) => api.statement(id)));
      setStatements(list);
      setRows(allRows);
      setFull(Object.fromEntries(fulls.map((s) => [s.id, s])));
      setSelectedId((cur) => (selectId && active.includes(selectId) ? selectId : active.includes(cur) ? cur : active[0] || null));
      return list;
    } catch (err) {
      setNotice({ kind: 'error', text: err.message });
      return [];
    }
  }, []);
  const loadAllRef = useRef(loadAll);
  loadAllRef.current = loadAll;

  const stopWatch = (id) => {
    if (watchers.current[id]) watchers.current[id]();
    delete watchers.current[id];
  };

  // Polls one statement about every 2 seconds (US-31). prevAttempt is the attempt id from
  // before extract was called (undefined when resuming after a page load): a "failed" status
  // counts only once the attempt id has changed. calledAt starts the 15-second wait (S5).
  const watch = useCallback(
    (id, prevAttempt, calledAt) => {
      stopWatch(id);
      let stopped = false;
      let timer = null;
      watchers.current[id] = () => {
        stopped = true;
        clearTimeout(timer);
      };
      const done = () => delete watchers.current[id];
      const again = () => {
        timer = setTimeout(tick, POLL_MS);
      };
      async function tick() {
        if (stopped) return;
        let st;
        try {
          st = await api.statement(id);
        } catch (err) {
          if (stopped) return;
          if (err.status === 404 || err.status === 401) return done();
          return again();
        }
        if (stopped) return;
        const attemptId = st.attempt ? st.attempt.id : null;
        const fresh = prevAttempt === undefined || attemptId !== prevAttempt;
        if (st.status === 'ready') {
          done();
          await loadAllRef.current(id);
          return;
        }
        if (st.status === 'discarded') {
          done();
          loadAllRef.current();
          return;
        }
        if (st.status === 'reading') {
          mergeStatement(st);
          return again();
        }
        if (st.status === 'failed' && fresh) {
          mergeStatement(st);
          return done();
        }
        if (!calledAt || Date.now() - calledAt > NO_START_MS) {
          // No new attempt started: stop waiting and offer Try again.
          mergeStatement(st);
          if (calledAt) setStalled((s) => ({ ...s, [id]: true }));
          return done();
        }
        again();
      }
      tick();
    },
    [mergeStatement]
  );

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setCategories(await api.categories());
      } catch (err) {
        setNotice({ kind: 'error', text: err.message });
      }
      const list = await loadAll();
      if (!alive) return;
      setLoaded(true);
      // Resume polling any statement still being read.
      list.filter((s) => s.status === 'reading').forEach((s) => watch(s.id));
    })();
    const w = watchers.current;
    return () => {
      alive = false;
      Object.values(w).forEach((stop) => stop());
    };
  }, [loadAll, watch]);

  function startRead(st) {
    const prev = st.attempt ? st.attempt.id : null;
    setStalled((s) => ({ ...s, [st.id]: false }));
    mergeStatement({ ...st, status: 'reading', error: null, error_code: null, progress: st.progress || null });
    const calledAt = Date.now();
    api.extract(st.id).catch(() => {}); // the outcome is learned by polling
    watch(st.id, prev, calledAt);
  }

  async function onUpload(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    setUploading(true);
    try {
      const st = await api.upload(file);
      mergeStatement(st);
      if (st.status === 'reading') watch(st.id);
      else if (st.status === 'uploaded' || st.status === 'failed') startRead(st);
    } catch (err) {
      setNotice({ kind: 'error', text: err.message, testid: 'upload-error' });
    }
    setUploading(false);
  }

  async function discardStatement(id, reason) {
    await api.discardStatement(id, reason);
    stopWatch(id);
    setNotice({ kind: 'info', text: 'Statement discarded.' });
    await loadAll();
  }

  // Row edits (US-08, US-14). Each save is tracked so posting can wait for it.
  function saveRow(id, changes) {
    setRowErrors((e) => ({ ...e, [id]: '' }));
    const p = api.patchReviewRow(id, changes).then(
      (updated) => {
        setRows((rs) => rs.map((r) => (r.id === id ? updated : r)));
        refreshStatement(updated.statement_id);
        return updated;
      },
      (err) => {
        setRowErrors((e) => ({ ...e, [id]: err.message }));
        throw err;
      }
    );
    const tracked = p.catch(() => {});
    pending.current.add(tracked);
    tracked.finally(() => pending.current.delete(tracked));
    return p;
  }

  const flush = () => Promise.allSettled([...pending.current]);

  async function postRow(row, purposeDraft) {
    try {
      await flush();
      const latest = rowsRef.current.find((r) => r.id === row.id) || row;
      if (purposeDraft !== (latest.business_purpose || '')) await saveRow(row.id, { business_purpose: purposeDraft });
      await api.postRow(row.id);
      setRows((rs) => rs.filter((r) => r.id !== row.id));
      refreshStatement(row.statement_id);
    } catch (err) {
      const reasons = err.body && err.body.blocked_reasons;
      const text = reasons ? `${err.message} (${reasons.map((r) => SKIPPED_TEXT[r] || r).join(', ')})` : err.message;
      setRowErrors((e) => ({ ...e, [row.id]: text }));
    }
  }

  async function deleteRow(id) {
    const row = rows.find((r) => r.id === id);
    try {
      await api.deleteReviewRow(id);
      setRows((rs) => rs.filter((r) => r.id !== id));
      if (row) refreshStatement(row.statement_id);
    } catch (err) {
      setRowErrors((e) => ({ ...e, [id]: err.message }));
    }
  }

  async function addRow(body) {
    const row = await api.addReviewRow({ statement_id: selectedId, ...body });
    setRows((rs) => [...rs, row]);
    setAddOpen(false);
    refreshStatement(selectedId);
  }

  async function addFromMissedLine(line) {
    const amount = Number(line.amount);
    const row = await api.addReviewRow({
      statement_id: selectedId,
      date: line.date,
      amount,
      direction: amount < 0 ? 'credit' : 'charge',
      vendor: vendorFromLine(line.text),
      from_missed_line_id: line.id,
    });
    setRows((rs) => [...rs, row]);
    refreshStatement(selectedId);
  }

  async function postAllReady() {
    setPostingAll(true);
    setNotice(null);
    try {
      await flush();
      // Every ready row from every statement (US-32), then refresh every statement in Review.
      const res = await api.postReady();
      await loadAll(selectedId);
      setNotice({ kind: 'info', text: skippedMessage(res), testid: 'post-all-result' });
    } catch (err) {
      setNotice({ kind: 'error', text: err.message });
    }
    setPostingAll(false);
  }

  async function answerCard(last4, answer) {
    await api.answerCard(last4, answer);
    await loadAll(selectedId);
  }

  async function confirmImport(reason) {
    const st = await api.confirmImport(selectedId, reason);
    setFull((f) => ({ ...f, [st.id]: st }));
    setRows(await api.reviewRows());
  }

  const labels = categoryLabels(categories);
  const pendingList = statements.filter((s) => ['uploaded', 'reading', 'failed'].includes(s.status));
  const active = activeIds(statements, rows);
  const sel = selectedId ? full[selectedId] : null;
  const selRows = rows.filter((r) => r.statement_id === selectedId);

  return (
    <div className="review">
      <div className="toolbar">
        <h1>Review</h1>
        <label className={`btn btn-primary upload ${uploading ? 'is-busy' : ''}`}>
          {uploading ? 'Uploading…' : 'Upload statement'}
          <input
            type="file"
            accept="application/pdf,.pdf"
            className="visually-hidden"
            aria-label="Upload statement"
            data-testid="upload-statement-input"
            onChange={onUpload}
            disabled={uploading}
          />
        </label>
        <button type="button" className="btn" data-testid="add-row-button" disabled={!sel} onClick={() => setAddOpen(true)}>
          Add row
        </button>
        <button type="button" className="btn" data-testid="post-all-ready-button" disabled={!rows.length || postingAll} onClick={postAllReady}>
          {postingAll ? 'Posting…' : 'Post all ready'}
        </button>
        {notice && (
          <span className={notice.kind === 'error' ? 'notice notice-error' : 'notice'} role={notice.kind === 'error' ? 'alert' : 'status'} data-testid={notice.testid || 'review-notice'}>
            {notice.text}
          </span>
        )}
      </div>

      <PendingStatements statements={pendingList} stalled={stalled} onRead={startRead} onDiscard={discardStatement} />

      {active.length > 1 && (
        <div className="tabs" role="tablist" aria-label="Statements in Review">
          {active.map((id) => {
            const s = statements.find((x) => x.id === id);
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={id === selectedId}
                className={`tab ${id === selectedId ? 'tab-active' : ''}`}
                data-testid={`statement-tab-${id}`}
                onClick={() => setSelectedId(id)}
              >
                {s && s.card ? `Card ${s.card.last4} · ${s.period_start} to ${s.period_end}` : s && s.file_name}
              </button>
            );
          })}
        </div>
      )}

      {sel && (
        <section className="statement" data-testid={`statement-${sel.id}`}>
          <div className="statement-heading">
            <strong>{sel.file_name}</strong>
            {sel.card && <span className="muted">Card ending {sel.card.last4}</span>}
            {sel.period_start && (
              <span className="muted">
                {sel.period_start} to {sel.period_end}
              </span>
            )}
            {sel.issuer && <span className="muted">{sel.issuer}</span>}
            <span className="muted">{selRows.length} rows in Review</span>
          </div>
          <SummaryBanner key={`banner-${sel.id}`} statement={sel} onConfirm={confirmImport} />
          {sel.needs_card_answer && sel.card && <CardQuestion last4={sel.card.last4} onAnswer={answerCard} />}
          <MissedLines lines={sel.checks && sel.checks.lines ? sel.checks.lines.missed_lines : []} onAdd={addFromMissedLine} />
          {addOpen && <AddRowForm onSave={addRow} onCancel={() => setAddOpen(false)} />}
          <table className="grid review-grid" data-testid="review-table">
            <colgroup>
              <col style={{ width: '150px' }} />
              <col style={{ width: '110px' }} />
              <col style={{ width: '300px' }} />
              <col style={{ width: '420px' }} />
              <col style={{ width: '180px' }} />
              <col />
              <col style={{ width: '120px' }} />
              <col style={{ width: '170px' }} />
            </colgroup>
            <thead>
              <tr>
                <th>Date</th>
                <th className="num">Amount</th>
                <th>Vendor</th>
                <th>Category</th>
                <th>Source</th>
                <th>Business purpose</th>
                <th>Exclude</th>
                <th>Post</th>
              </tr>
            </thead>
            <tbody>
              {selRows.map((row) => (
                <ReviewRow
                  key={row.id}
                  row={row}
                  categories={categories}
                  error={rowErrors[row.id]}
                  onSave={saveRow}
                  onPost={postRow}
                  onDelete={deleteRow}
                />
              ))}
              {!selRows.length && (
                <tr>
                  <td colSpan={8} className="empty">
                    No rows from this statement are waiting in Review.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          <DeletedRows rows={sel.deleted_rows} labels={labels} />
          {sel.status === 'ready' && sel.row_counts.posted === 0 && (
            <DiscardStatement key={`discard-${sel.id}`} onDiscard={(reason) => discardStatement(sel.id, reason)} />
          )}
        </section>
      )}

      {loaded && !sel && !pendingList.length && (
        <p className="empty" data-testid="review-empty">
          Nothing waiting in Review. Upload a statement PDF to start.
        </p>
      )}
      {!loaded && <p className="page-loading">Loading…</p>}
    </div>
  );
}
