'use client';
// The smaller pieces of a statement's Review view: the card question (US-30), missed
// lines (US-12), the Add row form (US-08), deleted rows (US-08) and Discard statement (US-43).

import { useState } from 'react';
import { money } from '../format.js';

export function CardQuestion({ last4, onAnswer }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function answer(value) {
    setBusy(true);
    setError('');
    try {
      await onAnswer(last4, value);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return (
    <section className="banner banner-blue" data-testid="card-question">
      <div className="banner-head">
        <strong>Are finance charges on card ending {last4} a business expense?</strong>
        <span className="banner-note">Interest and card fees. You answer once per card.</span>
        <button type="button" className="btn btn-primary btn-small" data-testid="card-answer-yes" disabled={busy} onClick={() => answer('yes')}>
          Yes
        </button>
        <button type="button" className="btn btn-small" data-testid="card-answer-no" disabled={busy} onClick={() => answer('no')}>
          No
        </button>
      </div>
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}

export function MissedLines({ lines, onAdd }) {
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(null);
  if (!lines || !lines.length) return null;

  async function add(line) {
    setBusy(line.id);
    setErrors((e) => ({ ...e, [line.id]: '' }));
    try {
      await onAdd(line);
    } catch (err) {
      let text = err.message;
      // The server's invalid_row message is about missing fields (fact 3 from backend stage 2);
      // here it means the line was already added, or has no date or amount to fill in.
      if (err.code === 'invalid_row') {
        text =
          line.date && line.amount !== null && line.amount !== undefined
            ? 'This missed line has already been added.'
            : 'This line has no date or amount to fill in. Use Add row to enter it.';
      }
      setErrors((e) => ({ ...e, [line.id]: text }));
    }
    setBusy(null);
  }

  return (
    <ul className="missed-list" data-testid="missed-lines">
      {lines.map((line) => (
        <li key={line.id} className="missed" data-testid={`missed-line-${line.id}`}>
          <span className="tag tag-danger">Missed line</span>
          <code>{line.text}</code>
          <span className="muted small">page {line.page}</span>
          <button type="button" className="btn btn-small" data-testid={`add-row-${line.id}`} disabled={busy === line.id} onClick={() => add(line)}>
            Add row
          </button>
          {errors[line.id] && <span className="form-error">{errors[line.id]}</span>}
        </li>
      ))}
    </ul>
  );
}

export function AddRowForm({ onSave, onCancel }) {
  const [date, setDate] = useState('');
  const [amount, setAmount] = useState('');
  const [direction, setDirection] = useState('charge');
  const [vendor, setVendor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const n = Number(String(amount).replace(/[$,\s]/g, ''));
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date) && String(amount).trim() && !Number.isNaN(n) && n !== 0 && vendor.trim();

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      // The amount is typed as a positive number; a credit is sent negative (R34).
      const signed = direction === 'credit' ? -Math.abs(n) : Math.abs(n);
      await onSave({ date, amount: signed, direction, vendor: vendor.trim() });
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <form className="add-row-form" data-testid="add-row-form" onSubmit={submit}>
      <strong>Add row</strong>
      <label>
        Date <input type="date" name="date" data-testid="add-row-date" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <label>
        Amount{' '}
        <input type="text" name="amount" inputMode="decimal" className="num" data-testid="add-row-amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <label>
        Direction{' '}
        <select name="direction" data-testid="add-row-direction" value={direction} onChange={(e) => setDirection(e.target.value)}>
          <option value="charge">Charge</option>
          <option value="credit">Credit</option>
        </select>
      </label>
      <label>
        Vendor <input type="text" name="vendor" data-testid="add-row-vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} />
      </label>
      <button type="submit" className="btn btn-primary btn-small" data-testid="add-row-save" disabled={busy || !valid}>
        Save
      </button>
      <button type="button" className="btn btn-small" data-testid="add-row-cancel" onClick={onCancel}>
        Cancel
      </button>
      {error && <span className="form-error">{error}</span>}
    </form>
  );
}

export function DeletedRows({ rows, labels }) {
  if (!rows || !rows.length) return null;
  return (
    <section className="subsection" data-testid="deleted-rows">
      <h3>Deleted rows</h3>
      <table className="grid grid-compact">
        <thead>
          <tr>
            <th>Date</th>
            <th className="num">Amount</th>
            <th>Vendor</th>
            <th>Category</th>
            <th>Statement line</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} data-testid={`deleted-row-${r.id}`}>
              <td>{r.date}</td>
              <td className="num">{money(r.amount)}</td>
              <td>{r.vendor}</td>
              <td>{labels[r.category_id] || ''}</td>
              <td className="muted">
                {r.statement_line ? `Page ${r.statement_line.page}, line ${r.statement_line.line}: ${r.statement_line.raw_description}` : 'added by hand'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function DiscardStatement({ onDiscard }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await onDiscard(reason.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <section className="subsection discard">
      {!open ? (
        <button type="button" className="btn btn-small btn-quiet" data-testid="discard-statement-button" onClick={() => setOpen(true)}>
          Discard statement
        </button>
      ) : (
        <div className="inline-form">
          <span className="muted">Its rows leave the queue. Nothing is deleted.</span>
          <input
            type="text"
            aria-label="Reason"
            placeholder="One-line reason for discarding this statement"
            data-testid="discard-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
          <button type="button" className="btn btn-danger btn-small" data-testid="discard-submit" disabled={busy || !reason.trim()} onClick={submit}>
            Discard
          </button>
          <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      )}
      {error && <p className="form-error">{error}</p>}
    </section>
  );
}
