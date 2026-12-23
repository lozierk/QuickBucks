'use client';
// Statements with no Review rows to anchor them (S5, US-05, US-31): ones being read,
// ones uploaded but not read, and ones whose reading failed. Each shows its file name
// and status, a Read statement or Try again button, and a Discard button.

import { useState } from 'react';

function progressText(p) {
  if (!p || !p.pages_total) return '';
  if (!p.pages_read) return `${p.pages_total} page${p.pages_total === 1 ? '' : 's'} to read`;
  return `Page ${p.pages_read} of ${p.pages_total}, ${p.rows_found || 0} rows found`;
}

function DiscardUnread({ statement, onDiscard }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = statement.id;

  async function submit() {
    setBusy(true);
    setError('');
    try {
      await onDiscard(id, reason.trim());
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button type="button" className="btn btn-small" data-testid={`discard-unread-${id}`} onClick={() => setOpen(true)}>
        Discard
      </button>
    );
  }
  return (
    <span className="inline-form">
      <input
        type="text"
        aria-label="Reason"
        placeholder="One-line reason"
        data-testid={`discard-unread-reason-${id}`}
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        type="button"
        className="btn btn-danger btn-small"
        data-testid={`discard-unread-submit-${id}`}
        disabled={busy || !reason.trim()}
        onClick={submit}
      >
        Discard
      </button>
      <button type="button" className="btn btn-small" onClick={() => setOpen(false)}>
        Cancel
      </button>
      {error && <span className="form-error">{error}</span>}
    </span>
  );
}

export default function PendingStatements({ statements, stalled, onRead, onDiscard }) {
  if (!statements.length) return null;
  return (
    <ul className="pending-list" data-testid="pending-statements">
      {statements.map((st) => {
        const id = st.id;
        if (st.status === 'reading') {
          return (
            <li key={id} className="pending pending-reading" data-testid={`reading-${id}`} role="status">
              <span className="spinner" aria-hidden="true" />
              <strong>Reading statement…</strong>
              <span className="muted">{st.file_name}</span>
              <span data-testid={`reading-progress-${id}`}>{progressText(st.progress)}</span>
            </li>
          );
        }
        const failed = st.status === 'failed';
        const retry = failed || stalled[id];
        return (
          <li key={id} className={`pending ${failed ? 'pending-failed' : ''}`} data-testid={`pending-${id}`}>
            <strong>{st.file_name}</strong>
            <span className={failed ? 'error-text' : 'muted'}>
              {failed ? st.error || 'Reading failed.' : stalled[id] ? "Reading didn't start." : 'Uploaded, not read yet.'}
            </span>
            {retry ? (
              <button type="button" className="btn btn-primary btn-small" data-testid={`retry-statement-${id}`} onClick={() => onRead(st)}>
                Try again
              </button>
            ) : (
              <button type="button" className="btn btn-primary btn-small" data-testid={`read-statement-${id}`} onClick={() => onRead(st)}>
                Read statement
              </button>
            )}
            <DiscardUnread statement={st} onDiscard={onDiscard} />
          </li>
        );
      })}
    </ul>
  );
}
