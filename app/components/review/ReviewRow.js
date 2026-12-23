'use client';
// One row of the Review queue (US-06 to US-10, US-14). Every edit is saved to the
// server as it is made (US-35). Handles end with the row's id (S10).

import { useEffect, useState } from 'react';
import { BLOCKED_TEXT, cents } from '../format.js';

function sourceText(row) {
  if (row.category_source === 'RULE') return <span className="badge badge-rule">RULE</span>;
  if (row.category_source === 'MODEL') return <span className="badge badge-model">MODEL</span>;
  if (row.category_source === 'WAITING_ON_CARD') return <span className="muted small">Waiting on card question</span>;
  return null;
}

export default function ReviewRow({ row, categories, error, onSave, onPost, onDelete }) {
  const id = row.id;
  const [date, setDate] = useState(row.date);
  const [amount, setAmount] = useState(Number(row.amount).toFixed(2));
  const [vendor, setVendor] = useState(row.vendor || '');
  const [purpose, setPurpose] = useState(row.business_purpose || '');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');

  useEffect(() => setDate(row.date), [row.date]);
  useEffect(() => setAmount(Number(row.amount).toFixed(2)), [row.amount]);
  useEffect(() => setVendor(row.vendor || ''), [row.vendor]);
  useEffect(() => setPurpose(row.business_purpose || ''), [row.business_purpose]);

  const save = (changes) => {
    setLocalError('');
    return onSave(id, changes).catch(() => {});
  };

  function saveDate(value) {
    setDate(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(value) && value !== row.date) save({ date: value });
  }

  function saveAmount() {
    const n = Number(String(amount).replace(/[$,\s]/g, ''));
    if (!String(amount).trim() || Number.isNaN(n)) {
      setLocalError('Enter an amount, for example 32.00 or -32.00.');
      setAmount(Number(row.amount).toFixed(2));
      return;
    }
    if (cents(n) !== cents(row.amount)) save({ amount: n });
    else setAmount(Number(row.amount).toFixed(2));
  }

  function saveVendor() {
    if (!vendor.trim()) {
      setLocalError('Vendor can’t be blank.');
      setVendor(row.vendor || '');
      return;
    }
    if (vendor.trim() !== row.vendor) save({ vendor: vendor.trim() });
  }

  function savePurpose() {
    if (purpose !== (row.business_purpose || '')) save({ business_purpose: purpose });
  }

  // The server's reasons, with the business purpose judged from what is typed now (US-09).
  const reasons = (row.blocked_reasons || []).filter((r) => r !== 'no_business_purpose');
  if (!purpose.trim()) reasons.unshift('no_business_purpose');
  const canPost = reasons.length === 0;
  const blockedTitle = reasons.map((r) => BLOCKED_TEXT[r] || r).join('; ');

  async function post() {
    setBusy(true);
    await onPost(row, purpose);
    setBusy(false);
  }

  const showRuleChoice = row.category_changed_pending_choice && !row.finance_charge;

  return (
    <>
      <tr
        data-testid={`review-row-${id}`}
        className={row.exclusion ? 'row-excluded' : ''}
        data-can-post={canPost ? 'true' : 'false'}
      >
        <td>
          <input type="date" aria-label="Date" data-testid={`date-${id}`} value={date || ''} onChange={(e) => saveDate(e.target.value)} />
        </td>
        <td>
          <input
            type="text"
            inputMode="decimal"
            className="num"
            aria-label="Amount"
            data-testid={`amount-${id}`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            onBlur={saveAmount}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </td>
        <td>
          <div className="cell-flex">
            <input
              type="text"
              aria-label="Vendor"
              data-testid={`vendor-${id}`}
              value={vendor}
              title={row.statement_line ? row.statement_line.raw_description : 'added by hand'}
              onChange={(e) => setVendor(e.target.value)}
              onBlur={saveVendor}
              onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
            />
            {row.differs_from_statement && (
              <span className="tag tag-warn" data-testid={`differs-${id}`}>
                Amount changed
              </span>
            )}
            {row.possibly_invented && (
              <span className="tag tag-danger" data-testid={`invented-${id}`}>
                Possibly invented
              </span>
            )}
            {row.added_by_hand && (
              <span className="tag" data-testid={`by-hand-${id}`}>
                added by hand
              </span>
            )}
          </div>
        </td>
        <td>
          <select
            aria-label="Category"
            data-testid={`category-${id}`}
            value={row.category_id || ''}
            onChange={(e) => save({ category_id: e.target.value || null })}
          >
            <option value="" disabled>
              {row.exclusion ? 'Not needed: excluded' : 'Choose a category'}
            </option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
          {showRuleChoice && (
            <div className="rule-choice">
              <button type="button" className="btn btn-tiny" data-testid={`rule-update-${id}`} onClick={() => save({ rule_choice: 'update_rule' })}>
                Update rule
              </button>
              <button type="button" className="btn btn-tiny" data-testid={`rule-once-${id}`} onClick={() => save({ rule_choice: 'just_this_once' })}>
                Just this once
              </button>
              <button type="button" className="btn btn-tiny" data-testid={`rule-varies-${id}`} onClick={() => save({ rule_choice: 'vendor_varies' })}>
                Vendor varies
              </button>
            </div>
          )}
        </td>
        <td data-testid={`source-${id}`}>{sourceText(row)}</td>
        <td>
          <input
            type="text"
            aria-label="Business purpose"
            placeholder={row.exclusion ? 'Not needed: excluded' : 'Business purpose'}
            data-testid={`purpose-${id}`}
            value={purpose}
            onChange={(e) => setPurpose(e.target.value)}
            onBlur={savePurpose}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </td>
        <td>
          <select
            aria-label="Exclude"
            data-testid={`exclude-${id}`}
            value={row.exclusion || ''}
            onChange={(e) => save({ exclusion: e.target.value || null })}
          >
            <option value="">None</option>
            <option value="personal">Personal</option>
            <option value="transfer">Transfer</option>
          </select>
        </td>
        <td className="actions">
          <span title={canPost ? '' : blockedTitle}>
            <button
              type="button"
              className="btn btn-primary btn-small"
              data-testid={`post-${id}`}
              disabled={!canPost || busy}
              title={canPost ? 'Post to the ledger' : blockedTitle}
              onClick={post}
            >
              Post
            </button>
          </span>
          {confirmDelete ? (
            <>
              <button type="button" className="btn btn-danger btn-small" data-testid={`delete-confirm-${id}`} onClick={() => onDelete(id)}>
                Confirm
              </button>
              <button type="button" className="btn btn-small" data-testid={`delete-cancel-${id}`} onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" className="btn btn-small btn-quiet" data-testid={`delete-${id}`} onClick={() => setConfirmDelete(true)}>
              Delete
            </button>
          )}
        </td>
      </tr>
      {(error || localError) && (
        <tr className="row-error">
          <td colSpan={8} className="form-error" data-testid={`row-error-${id}`}>
            {localError || error}
          </td>
        </tr>
      )}
    </>
  );
}
