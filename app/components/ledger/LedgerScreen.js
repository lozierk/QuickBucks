'use client';
// /ledger: month tabs, a Year tab and a Summary tab (US-17, US-18), the row detail panel
// (US-19 to US-24) and the Export panel (US-25, US-26). It opens on the newest year with
// posted rows (L18), taken from GET /api/ledger/summary called with no year.

import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/client.js';
import { categoryLabels, money, monthLabel } from '../format.js';
import LedgerTable from './LedgerTable.js';
import SummaryGrid from './SummaryGrid.js';
import DetailPanel from './DetailPanel.js';
import ExportPanel from './ExportPanel.js';

export default function LedgerScreen() {
  const [categories, setCategories] = useState([]);
  const [summary, setSummary] = useState(null);
  const [year, setYear] = useState(null);
  const [tab, setTab] = useState(null);
  const [tabData, setTabData] = useState(null);
  const [drill, setDrill] = useState(null);
  const [openRow, setOpenRow] = useState(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [error, setError] = useState('');

  const loadSummary = useCallback(async (y) => {
    try {
      const s = await api.summary(y || undefined);
      setSummary(s);
      return s;
    } catch (err) {
      setError(err.message);
      return null;
    }
  }, []);

  // First load: categories and the newest year.
  useEffect(() => {
    (async () => {
      try {
        setCategories(await api.categories());
      } catch (err) {
        setError(err.message);
      }
      const s = await loadSummary();
      if (s && s.year) {
        setYear(s.year);
        setTab(s.months.length ? s.months[s.months.length - 1] : 'year');
      }
    })();
  }, [loadSummary]);

  const loadTab = useCallback(async () => {
    if (!tab || tab === 'summary' || !year) return;
    try {
      const params = tab === 'year' ? { year: String(year) } : { month: tab };
      setTabData(await api.ledgerRows(params));
    } catch (err) {
      setError(err.message);
    }
  }, [tab, year]);

  useEffect(() => {
    setTabData(null);
    loadTab();
  }, [loadTab]);

  async function changeYear(y) {
    const s = await loadSummary(y);
    if (!s) return;
    setYear(s.year);
    setDrill(null);
    setTab(s.months.length ? s.months[s.months.length - 1] : 'year');
  }

  async function drillInto(title, query) {
    try {
      const res = await api.ledgerRows(query);
      setDrill({ title, query, rows: res.rows, total: res.total });
    } catch (err) {
      setError(err.message);
    }
  }

  // After an edit or a void, refresh what is on screen.
  async function afterChange() {
    const s = await loadSummary(year);
    // A date edit can empty a month (or a year): fall back to a tab that still exists.
    if (s && s.year !== year) return changeYear(undefined);
    if (s && tab !== 'year' && tab !== 'summary' && !s.months.includes(tab)) setTab('year');
    else loadTab();
    if (drill) drillInto(drill.title, drill.query);
  }

  const labels = categoryLabels(categories);
  const tabs = summary && summary.year ? summary.months : [];

  return (
    <div className={`ledger ${openRow ? 'with-panel' : ''}`}>
      <div className="toolbar">
        <h1>Ledger</h1>
        {summary && summary.years.length > 1 && (
          <label className="inline-label">
            Year{' '}
            <select data-testid="ledger-year" value={String(year)} onChange={(e) => changeYear(e.target.value)}>
              {summary.years.map((y) => (
                <option key={y} value={String(y)}>
                  {y}
                </option>
              ))}
            </select>
          </label>
        )}
        <button type="button" className="btn btn-primary" data-testid="export-button" disabled={!summary || !summary.year} onClick={() => setExportOpen((o) => !o)}>
          Export
        </button>
        {error && (
          <span className="notice notice-error" role="alert">
            {error}
          </span>
        )}
      </div>

      {exportOpen && summary && summary.year && (
        <ExportPanel years={summary.years} defaultYear={year} onClose={() => setExportOpen(false)} />
      )}

      {summary && !summary.year && (
        <p className="empty" data-testid="ledger-empty">
          No posted rows yet
        </p>
      )}
      {!summary && !error && <p className="page-loading">Loading…</p>}

      {summary && summary.year && (
        <>
          <div className="tabs" role="tablist" aria-label="Ledger tabs">
            {tabs.map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={tab === m}
                className={`tab ${tab === m ? 'tab-active' : ''}`}
                data-testid={`tab-${m}`}
                onClick={() => setTab(m)}
              >
                {monthLabel(m)}
              </button>
            ))}
            <button type="button" role="tab" aria-selected={tab === 'year'} className={`tab ${tab === 'year' ? 'tab-active' : ''}`} data-testid="tab-year" onClick={() => setTab('year')}>
              Year
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'summary'}
              className={`tab ${tab === 'summary' ? 'tab-active' : ''}`}
              data-testid="tab-summary"
              onClick={() => setTab('summary')}
            >
              Summary
            </button>
          </div>

          {tab === 'summary' ? (
            <div className="summary">
              <SummaryGrid summary={summary} onDrill={drillInto} />
              {drill && (
                <section className="subsection" data-testid="drill-down">
                  <h3>
                    Rows behind {drill.title}: {money(drill.total)}
                  </h3>
                  <LedgerTable rows={drill.rows} total={drill.total} labels={labels} selectedId={openRow} onOpen={setOpenRow} testid="drill-table" />
                </section>
              )}
            </div>
          ) : tabData ? (
            <LedgerTable rows={tabData.rows} total={tabData.total} labels={labels} selectedId={openRow} onOpen={setOpenRow} testid="ledger-table" />
          ) : (
            <p className="page-loading">Loading…</p>
          )}
        </>
      )}

      {openRow && (
        <DetailPanel key={openRow} rowId={openRow} categories={categories} labels={labels} onClose={() => setOpenRow(null)} onChanged={afterChange} />
      )}
    </div>
  );
}
