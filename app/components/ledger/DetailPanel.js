'use client';
// A posted row's detail panel: edit any field with a reason (US-19, US-20, US-23), void
// it (US-24), see its source and open the statement (US-16), and its history (US-22).

import { useEffect, useState } from 'react';
import { api } from '../../lib/client.js';
import { cents, money, when } from '../format.js';

const FIELD_NAMES = {
  date: 'Date',
  vendor: 'Vendor',
  category_id: 'Category',
  amount: 'Amount',
  direction: 'Direction',
  business_purpose: 'Business purpose',
  notes: 'Notes',
  void: 'Void',
  summary_check: 'Summary check',
  status: 'Status',
};

function formFrom(row) {
  return {
    date: row.date,
    vendor: row.vendor || '',
    category_id: row.category_id || '',
    amount: Number(row.amount).toFixed(2),
    business_purpose: row.business_purpose || '',
    notes: row.notes || '',
  };
}

// Only the fields whose value actually changed, in the contract's types.
function changesFrom(form, row) {
  const out = {};
  if (form.date !== row.date) out.date = form.date;
  if (form.vendor.trim() !== (row.vendor || '')) out.vendor = form.vendor.trim();
  if ((form.category_id || null) !== (row.category_id || null)) out.category_id = form.category_id || null;
  const n = Number(String(form.amount).replace(/[$,\s]/g, ''));
  if (String(form.amount).trim() && !Number.isNaN(n) && cents(n) !== cents(row.amount)) out.amount = n;
  if (form.business_purpose !== (row.business_purpose || '')) out.business_purpose = form.business_purpose;
  const notes = form.notes.trim();
  if (notes !== (row.notes || '').trim()) out.notes = notes === '' ? null : notes;
  return out;
}

export default function DetailPanel({ rowId, categories, labels, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null);
  const [reason, setReason] = useState('');
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setData(null);
    setError('');
    setReason('');
    setVoidOpen(false);
    setVoidReason('');
    api
      .ledgerRow(rowId)
      .then((d) => {
        if (!alive) return;
        setData(d);
        setForm(formFrom(d.row));
      })
      .catch((err) => alive && setError(err.message));
    return () => {
      alive = false;
    };
  }, [rowId]);

  function apply(d) {
    setData(d);
    setForm(formFrom(d.row));
    setReason('');
    setVoidOpen(false);
    setVoidReason('');
    onChanged();
  }

  async function save() {
    setBusy(true);
    setError('');
    try {
      apply(await api.editLedgerRow(rowId, changesFrom(form, data.row), reason.trim()));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  async function voidRow() {
    setBusy(true);
    setError('');
    try {
      apply(await api.voidLedgerRow(rowId, voidReason.trim()));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  async function openStatement() {
    // Open the tab now, while the click still counts as the user's, then point it at the link.
    const tab = window.open('', '_blank');
    try {
      const { url } = await api.statementFile(data.row.statement.id);
      if (tab) tab.location.href = url;
      else window.open(url, '_blank', 'noopener');
    } catch (err) {
      if (tab) tab.close();
      setError(err.message);
    }
  }

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const row = data && data.row;
  const changes = row && form ? changesFrom(form, row) : {};
  const changed = Object.keys(changes).length > 0;
  const isVoid = row && row.void;
  const fieldLabel = (field, value) => (field === 'category_id' ? labels[value] || value : value);

  return (
    <aside className="detail-panel" data-testid="detail-panel" aria-label="Row details">
      <div className="detail-head">
        <h2>Row details</h2>
        <button type="button" className="btn btn-small btn-quiet" data-testid="detail-close" onClick={onClose}>
          Close
        </button>
      </div>
      {!row && !error && <p className="muted">Loading…</p>}
      {error && (
        <p className="form-error" role="alert" data-testid="detail-error">
          {error}
        </p>
      )}
      {row && form && (
        <>
          <div className="detail-tags">
            {isVoid && <span className="tag tag-danger" data-testid="detail-void-tag">Void</span>}
            {row.differs_from_statement && (
              <span className="tag tag-warn" data-testid="detail-differs-tag">
                Amount changed
              </span>
            )}
          </div>
          <div className="detail-fields">
            <label className="field">
              <span>Date</span>
              <input type="date" name="date" data-testid="detail-date" value={form.date} onChange={set('date')} disabled={isVoid} />
            </label>
            <label className="field">
              <span>Vendor</span>
              <input type="text" name="vendor" data-testid="detail-vendor" value={form.vendor} onChange={set('vendor')} disabled={isVoid} />
            </label>
            <label className="field">
              <span>Category</span>
              <select name="category_id" data-testid="detail-category" value={form.category_id} onChange={set('category_id')} disabled={isVoid}>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Amount</span>
              <input type="text" name="amount" inputMode="decimal" data-testid="detail-amount" value={form.amount} onChange={set('amount')} disabled={isVoid} />
            </label>
            <label className="field">
              <span>Business purpose</span>
              <input type="text" name="business_purpose" data-testid="detail-purpose" value={form.business_purpose} onChange={set('business_purpose')} disabled={isVoid} />
            </label>
            <label className="field">
              <span>Notes</span>
              <textarea name="notes" rows={2} data-testid="detail-notes" value={form.notes} onChange={set('notes')} disabled={isVoid} />
            </label>
            {!isVoid && (
              <>
                <label className="field">
                  <span>Reason</span>
                  <input
                    type="text"
                    name="reason"
                    placeholder="One-line reason for this change"
                    data-testid="detail-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                </label>
                <div className="detail-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="detail-save"
                    disabled={busy || !changed || !reason.trim()}
                    onClick={save}
                  >
                    Save
                  </button>
                  {!voidOpen && (
                    <button type="button" className="btn btn-danger" data-testid="void-button" onClick={() => setVoidOpen(true)}>
                      Void
                    </button>
                  )}
                </div>
                {voidOpen && (
                  <div className="void-box">
                    <span>Void this row? It stays visible, leaves every total, and can&apos;t be undone.</span>
                    <input
                      type="text"
                      aria-label="Void reason"
                      placeholder="One-line reason for the void"
                      data-testid="void-reason"
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                    />
                    <div className="detail-actions">
                      <button type="button" className="btn btn-danger" data-testid="void-confirm" disabled={busy || !voidReason.trim()} onClick={voidRow}>
                        Void row
                      </button>
                      <button type="button" className="btn" onClick={() => setVoidOpen(false)}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          <section className="detail-section" data-testid="detail-source">
            <h3>Source</h3>
            {row.statement ? (
              <dl className="source-list">
                <dt>Card</dt>
                <dd>ending {row.statement.card_last4}</dd>
                <dt>Statement period</dt>
                <dd>
                  {row.statement.period_start} to {row.statement.period_end}
                </dd>
                <dt>File</dt>
                <dd>{row.statement.file_name}</dd>
                <dt>Line</dt>
                <dd>
                  {row.statement_line
                    ? `Page ${row.statement_line.page}, line ${row.statement_line.line}: ${row.statement_line.raw_description}`
                    : 'added by hand'}
                  {row.statement_line && row.added_by_hand ? ' (added by hand)' : ''}
                </dd>
                <dt>Amount at posting</dt>
                <dd>{money(row.amount_at_posting)}</dd>
              </dl>
            ) : (
              <p className="muted">No statement.</p>
            )}
            {row.statement && (
              <button type="button" className="btn btn-small" data-testid="open-statement-button" onClick={openStatement}>
                Open statement
              </button>
            )}
          </section>

          <section className="detail-section" data-testid="detail-history">
            <h3>History</h3>
            {data.history.length === 0 ? (
              <p className="muted">No changes since posting</p>
            ) : (
              <ol className="history">
                {data.history.map((h) => (
                  <li key={h.id} data-testid={`history-${h.id}`}>
                    <div className="muted small">
                      {when(h.created_at)} · {h.who}
                    </div>
                    <div>
                      <strong>{FIELD_NAMES[h.field] || h.field}</strong>: {fieldLabel(h.field, h.old_value) || '(empty)'} →{' '}
                      {fieldLabel(h.field, h.new_value) || '(empty)'}
                    </div>
                    <div className="muted">Reason: {h.reason}</div>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
    </aside>
  );
}
