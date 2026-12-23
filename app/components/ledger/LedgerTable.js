'use client';
// A month tab, the Year tab or a drill-down list: Date, Vendor, Category, Amount, Notes,
// and a Total row (US-17, US-18). Void rows stay visible, struck through (US-24).

import { money } from '../format.js';

export default function LedgerTable({ rows, total, labels, selectedId, onOpen, testid }) {
  return (
    <table className="grid ledger-grid" data-testid={testid}>
      <colgroup>
        <col style={{ width: '130px' }} />
        <col style={{ width: '300px' }} />
        <col style={{ width: '380px' }} />
        <col style={{ width: '140px' }} />
        <col />
      </colgroup>
      <thead>
        <tr>
          <th>Date</th>
          <th>Vendor</th>
          <th>Category</th>
          <th className="num">Amount</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.id}
            data-testid={`ledger-row-${r.id}`}
            className={`clickable ${r.void ? 'row-void' : ''} ${r.id === selectedId ? 'row-selected' : ''}`}
            tabIndex={0}
            aria-label={`Open ${r.vendor} ${r.date}`}
            onClick={() => onOpen(r.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onOpen(r.id)}
          >
            <td>{r.date}</td>
            <td>
              <span className="struck">{r.vendor}</span>
              {r.void && <span className="tag tag-danger">Void</span>}
              {r.differs_from_statement && <span className="tag tag-warn">Amount changed</span>}
            </td>
            <td className="struck">{labels[r.category_id] || ''}</td>
            <td className="num struck">{money(r.amount)}</td>
            <td className="notes">
              {r.business_purpose}
              {r.notes && r.notes.trim() ? ` — ${r.notes}` : ''}
            </td>
          </tr>
        ))}
        {!rows.length && (
          <tr>
            <td colSpan={5} className="empty">
              No posted rows here.
            </td>
          </tr>
        )}
      </tbody>
      <tfoot>
        <tr className="total-row">
          <td colSpan={3}>Total</td>
          <td className="num" data-testid={testid ? `${testid}-total` : undefined}>
            {money(total)}
          </td>
          <td />
        </tr>
      </tfoot>
    </table>
  );
}
