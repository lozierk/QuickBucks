'use client';
// The Export panel (US-25, US-26): a year, one or more months or the whole year, and
// .xlsx or Year-to-date CSV. The file name comes from the server (R25).

import { useEffect, useState } from 'react';
import { api, saveBlob } from '../../lib/client.js';
import { monthLabel } from '../format.js';

export default function ExportPanel({ years, defaultYear, onClose }) {
  const [year, setYear] = useState(String(defaultYear));
  const [months, setMonths] = useState([]);
  const [chosen, setChosen] = useState([]);
  const [wholeYear, setWholeYear] = useState(true);
  const [format, setFormat] = useState('xlsx');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    let alive = true;
    setChosen([]);
    setWholeYear(true);
    api
      .summary(year)
      .then((s) => alive && setMonths(s.months))
      .catch((err) => alive && setMessage({ error: true, text: err.message }));
    return () => {
      alive = false;
    };
  }, [year]);

  function toggle(m) {
    setWholeYear(false);
    setChosen((c) => (c.includes(m) ? c.filter((x) => x !== m) : [...c, m].sort()));
  }

  const canDownload = format === 'ytd-csv' || wholeYear || chosen.length > 0;

  async function download() {
    setBusy(true);
    setMessage(null);
    try {
      const { blob, fileName } =
        format === 'xlsx' ? await api.exportXlsx(wholeYear ? { year } : { months: chosen }) : await api.exportYtdCsv(year);
      saveBlob(blob, fileName);
      setMessage({ error: false, text: `Downloaded ${fileName}` });
    } catch (err) {
      setMessage({ error: true, text: err.message });
    }
    setBusy(false);
  }

  return (
    <div className="export-panel" data-testid="export-panel" role="dialog" aria-label="Export">
      <div className="detail-head">
        <h2>Export</h2>
        <button type="button" className="btn btn-small btn-quiet" onClick={onClose}>
          Close
        </button>
      </div>
      <label className="field">
        <span>Year</span>
        <select data-testid="export-year" value={year} onChange={(e) => setYear(e.target.value)}>
          {years.map((y) => (
            <option key={y} value={String(y)}>
              {y}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="export-group">
        <legend>Format</legend>
        <label>
          <input type="radio" name="format" data-testid="export-xlsx" checked={format === 'xlsx'} onChange={() => setFormat('xlsx')} /> .xlsx
        </label>
        <label>
          <input type="radio" name="format" data-testid="export-ytd-csv" checked={format === 'ytd-csv'} onChange={() => setFormat('ytd-csv')} />{' '}
          Year-to-date CSV
        </label>
      </fieldset>

      {format === 'xlsx' && (
        <fieldset className="export-group">
          <legend>Months</legend>
          <label>
            <input
              type="checkbox"
              data-testid="export-whole-year"
              checked={wholeYear}
              onChange={(e) => {
                setWholeYear(e.target.checked);
                if (e.target.checked) setChosen([]);
              }}
            />{' '}
            Whole year
          </label>
          {months.map((m) => (
            <label key={m}>
              <input type="checkbox" data-testid={`export-month-${m}`} checked={!wholeYear && chosen.includes(m)} onChange={() => toggle(m)} />{' '}
              {monthLabel(m)}
            </label>
          ))}
        </fieldset>
      )}
      {format === 'ytd-csv' && <p className="muted small">Every posted row in {year} to date, grouped by Schedule C category, with totals.</p>}

      <button type="button" className="btn btn-primary" data-testid="export-download" disabled={busy || !canDownload} onClick={download}>
        {busy ? 'Preparing…' : 'Download'}
      </button>
      {message && (
        <p className={message.error ? 'form-error' : 'muted'} role="status" data-testid="export-message">
          {message.text}
        </p>
      )}
    </div>
  );
}
