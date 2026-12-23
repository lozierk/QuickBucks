'use client';
// The Summary tab: categories by month, with row, column and grand totals. Every total
// is a button that lists the rows behind it (US-18, R14, R15).

import { money, monthLabel } from '../format.js';

export default function SummaryGrid({ summary, onDrill }) {
  const { months, categories, month_totals: monthTotals, grand_total: grand, year } = summary;
  if (!categories.length) {
    return <p className="empty">No totals for {year}: every posted row this year is void.</p>;
  }
  const cell = (label, value, query, testid) => (
    <button type="button" className="link-cell" data-testid={testid} onClick={() => onDrill(label, query)}>
      {money(value)}
    </button>
  );
  return (
    <table className="grid summary-grid" data-testid="summary-grid">
      <thead>
        <tr>
          <th>Category</th>
          {months.map((m) => (
            <th key={m} className="num">
              {monthLabel(m)}
            </th>
          ))}
          <th className="num">Total</th>
        </tr>
      </thead>
      <tbody>
        {categories.map((c) => (
          <tr key={c.category_id}>
            <td>{c.label}</td>
            {months.map((m) => (
              <td key={m} className="num">
                {cell(`${c.label}, ${monthLabel(m)}`, c.by_month[m] || 0, { month: m, category_id: c.category_id }, `summary-cell-${c.category_id}-${m}`)}
              </td>
            ))}
            <td className="num strong">
              {cell(`${c.label}, ${year}`, c.total, { year: String(year), category_id: c.category_id }, `summary-total-${c.category_id}`)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr className="total-row">
          <td>Total</td>
          {months.map((m) => (
            <td key={m} className="num">
              {cell(`All categories, ${monthLabel(m)}`, monthTotals[m] || 0, { month: m }, `summary-month-total-${m}`)}
            </td>
          ))}
          <td className="num">{cell(`All categories, ${year}`, grand, { year: String(year) }, 'summary-grand-total')}</td>
        </tr>
      </tfoot>
    </table>
  );
}
