'use client';
// The banner at the top of /review: the R29 summary check's result, always shown (D7),
// with Confirm import anyway for a mismatch or an unverified import (US-11), and the
// grey line-check banner when the PDF has no readable text (US-12).

import { useState } from 'react';
import { money, when } from '../format.js';

const fmt = (f, v) => (f.name === 'transaction_count' ? String(v) : money(v));

// Works out which of the six banner states applies (docs/api-contract.md, Statement).
export function bannerState(checks) {
  const s = checks.summary;
  if (s.status === 'confirmed_anyway') {
    return checks.unverified
      ? { key: 'confirmed_unverified', tone: 'amber', title: 'Confirmed without verification' }
      : { key: 'confirmed_mismatch', tone: 'amber', title: 'Confirmed despite mismatch', table: true };
  }
  if (checks.unverified) {
    return {
      key: 'unverified',
      tone: 'red',
      title: "This import couldn't be verified",
      note: "Neither the printed summary nor the statement's text could be checked. Rows from this statement can't post until you confirm the import.",
      confirm: true,
    };
  }
  if (s.status === 'mismatch') {
    return {
      key: 'mismatch',
      tone: 'red',
      title: "Statement totals don't match",
      note: "Rows from this statement can't post until every figure matches or you confirm the import.",
      table: true,
      confirm: true,
    };
  }
  if (s.status === 'match') return { key: 'match', tone: 'green', title: 'Statement totals match', inline: true };
  return { key: 'no_summary', tone: 'grey', title: 'No printed summary to check against' };
}

function FiguresTable({ figures }) {
  return (
    <table className="figures" data-testid="summary-figures">
      <thead>
        <tr>
          <th>Figure</th>
          <th className="num">Statement</th>
          <th className="num">Extracted</th>
          <th className="num">Difference</th>
        </tr>
      </thead>
      <tbody>
        {figures.map((f) => (
          <tr key={f.name} className={Number(f.difference) !== 0 ? 'figure-off' : ''}>
            <td>{f.label}</td>
            <td className="num">{fmt(f, f.statement)}</td>
            <td className="num">{fmt(f, f.extracted)}</td>
            <td className="num">{fmt(f, f.difference)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function SummaryBanner({ statement, onConfirm }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const checks = statement.checks;
  if (!checks) return null;
  const state = bannerState(checks);
  const figures = checks.summary.figures || [];

  async function confirm() {
    setBusy(true);
    setError('');
    try {
      await onConfirm(reason.trim());
      setOpen(false);
      setReason('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <>
      <section className={`banner banner-${state.tone}`} data-testid="summary-banner" data-state={state.key} role="status">
        <div className="banner-head">
          <strong>{state.title}</strong>
          {state.inline && figures.length > 0 && (
            <span className="banner-inline">
              {figures.map((f) => `${f.label}: ${fmt(f, f.statement)}`).join(' · ')}
            </span>
          )}
          {state.note && <span className="banner-note">{state.note}</span>}
          {checks.summary.confirmed_at && <span className="banner-note">Confirmed {when(checks.summary.confirmed_at)}</span>}
          {state.confirm && !open && (
            <button type="button" className="btn btn-small" data-testid="confirm-import-button" onClick={() => setOpen(true)}>
              Confirm import anyway
            </button>
          )}
        </div>
        {state.table && figures.length > 0 && <FiguresTable figures={figures} />}
        {state.confirm && open && (
          <div className="inline-form">
            <input
              type="text"
              aria-label="Reason"
              placeholder="One-line reason for confirming this import"
              data-testid="confirm-import-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
            <button
              type="button"
              className="btn btn-primary btn-small"
              data-testid="confirm-import-submit"
              disabled={busy || !reason.trim()}
              onClick={confirm}
            >
              Confirm
            </button>
            <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>
              Cancel
            </button>
          </div>
        )}
        {error && <p className="form-error">{error}</p>}
      </section>
      {checks.lines && checks.lines.status === 'could_not_run' && (
        <section className="banner banner-grey" data-testid="line-check-banner" role="status">
          <div className="banner-head">
            <strong>Line check couldn&apos;t run: this PDF has no readable text</strong>
          </div>
        </section>
      )}
    </>
  );
}
