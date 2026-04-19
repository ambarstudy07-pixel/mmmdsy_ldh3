'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Building2, Users, Droplets, PaintBucket, Table2, Waves,
  Flag, Sparkles, RefreshCw, Download, Search, ChevronDown,
  AlertTriangle, CheckCircle2, TrendingUp, Info, Filter
} from 'lucide-react';

// ─── CSV Parser ──────────────────────────────────────────────────────────────
function parseCSV(text) {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return [];

  const parseRow = (line) => {
    const cols = [];
    let cur = '';
    let inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === ',' && !inQ) {
        cols.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    cols.push(cur.trim());
    return cols;
  };

  const headers = parseRow(lines[0]).map(h => h.replace(/^"|"$/g, '').trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const vals = parseRow(lines[i]).map(v => v.replace(/^"|"$/g, '').trim());
    const row = {};
    headers.forEach((h, idx) => { row[h] = vals[idx] ?? ''; });
    rows.push(row);
  }
  return rows;
}

// ─── Mock Data (fallback) ─────────────────────────────────────────────────────
const MOCK_DATA = [
  { 'Centre Name': 'AWC Ramnagar-1', 'Sub-Division': 'Ramnagar', 'Tehsil': 'Block A', 'No. of Chairs': '12', 'Hygiene': 'Yes', 'Whitewash Status': 'Done', 'Seating Arrangement': 'Available', 'Registration Table': 'Available', 'Safe Water Facility': 'Yes', 'Banners': 'Yes', 'Decoration': 'Done', 'Worker Name': 'Sunita Devi' },
  { 'Centre Name': 'AWC Ramnagar-2', 'Sub-Division': 'Ramnagar', 'Tehsil': 'Block A', 'No. of Chairs': '8',  'Hygiene': 'No',  'Whitewash Status': 'Pending','Seating Arrangement': 'Not Available', 'Registration Table': 'Not Available','Safe Water Facility': 'No', 'Banners': 'No', 'Decoration': 'Not Done','Worker Name': 'Meena Kumari' },
  { 'Centre Name': 'AWC Sadar-1',    'Sub-Division': 'Sadar',    'Tehsil': 'Block B', 'No. of Chairs': '15', 'Hygiene': 'Done','Whitewash Status': 'Yes',    'Seating Arrangement': 'Available', 'Registration Table': 'Yes',          'Safe Water Facility': 'Available','Banners': 'Available','Decoration': 'Yes', 'Worker Name': 'Rekha Singh'  },
  { 'Centre Name': 'AWC Sadar-2',    'Sub-Division': 'Sadar',    'Tehsil': 'Block B', 'No. of Chairs': '6',  'Hygiene': 'Yes', 'Whitewash Status': 'Done',    'Seating Arrangement': 'Not Available', 'Registration Table': 'Available','Safe Water Facility': 'Yes', 'Banners': 'Yes','Decoration': 'Done','Worker Name': 'Anita Sharma' },
  { 'Centre Name': 'AWC Palam-1',    'Sub-Division': 'Palam',    'Tehsil': 'Block C', 'No. of Chairs': '10', 'Hygiene': 'No',  'Whitewash Status': 'No',      'Seating Arrangement': 'Available', 'Registration Table': 'Not Available','Safe Water Facility': 'No', 'Banners': 'Available','Decoration': 'Not Done','Worker Name': 'Priya Verma' },
];

// ─── Column Detection Helpers ─────────────────────────────────────────────────
function findCol(headers, ...patterns) {
  for (const p of patterns) {
    const re = typeof p === 'string' ? new RegExp(p, 'i') : p;
    const found = headers.find(h => re.test(h));
    if (found) return found;
  }
  return null;
}

function isPositive(val) {
  if (!val) return false;
  return /^(yes|done|available|true|1)$/i.test(val.trim());
}

// ─── KPI Config ───────────────────────────────────────────────────────────────
function buildKPIConfig(headers) {
  const chairCol  = findCol(headers, 'chair', 'seat.*cap', 'no.*chair');
  const hygCol    = findCol(headers, 'hygien');
  const washCol   = findCol(headers, 'whitewash', 'wash');
  const seatCol   = findCol(headers, 'seating.*arr', 'seat.*arr');
  const regCol    = findCol(headers, 'registr.*table', 'reg.*table', 'table');
  const waterCol  = findCol(headers, 'safe.*water', 'water.*facil', 'water');
  const bannerCol = findCol(headers, 'banner');
  const decoCol   = findCol(headers, 'decor');
  const divCol    = findCol(headers, 'sub.?div', 'subdivision', 'tehsil', 'block', 'division');

  return { chairCol, hygCol, washCol, seatCol, regCol, waterCol, bannerCol, decoCol, divCol };
}

// ─── Main Dashboard ───────────────────────────────────────────────────────────
const CSV_URL =
  'https://docs.google.com/spreadsheets/d/1QXbnS5VY9vkM0g251hoTuwgqjWbrMXG7X_aVUwMAmY8/export?format=csv&gid=0';

export default function AnganwadiDashboard() {
  const [rawData,   setRawData]   = useState([]);
  const [headers,   setHeaders]   = useState([]);
  const [loading,   setLoading]   = useState(true);
  const [mockMode,  setMockMode]  = useState(false);
  const [lastFetch, setLastFetch] = useState(null);

  // Filters
  const [search,      setSearch]      = useState('');
  const [subdivision, setSubdivision] = useState('All');
  const [facilityFlags, setFacilityFlags] = useState(['All']);

  const kpi = useMemo(() => buildKPIConfig(headers), [headers]);

  // ── Fetch ──
  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const res  = await fetch(CSV_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const text = await res.text();
      const rows = parseCSV(text);
      if (!rows.length) throw new Error('Empty sheet');
      setHeaders(Object.keys(rows[0]));
      setRawData(rows);
      setMockMode(false);
    } catch {
      setHeaders(Object.keys(MOCK_DATA[0]));
      setRawData(MOCK_DATA);
      setMockMode(true);
    } finally {
      setLoading(false);
      setLastFetch(new Date());
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  // ── Derived values ──
  const subdivisions = useMemo(() => {
    if (!kpi.divCol) return [];
    return ['All', ...new Set(rawData.map(r => r[kpi.divCol]).filter(Boolean))];
  }, [rawData, kpi.divCol]);

  const FACILITY_PILLS = [
    { id: 'All',          label: 'All',                check: () => true },
    { id: 'Hygiene',      label: 'Hygiene',            check: (r) => kpi.hygCol    && isPositive(r[kpi.hygCol])    },
    { id: 'Whitewash',    label: 'Whitewash Done',     check: (r) => kpi.washCol   && isPositive(r[kpi.washCol])   },
    { id: 'Seating',      label: 'Seating Arrangement',check: (r) => kpi.seatCol   && isPositive(r[kpi.seatCol])   },
    { id: 'RegTable',     label: 'Registration Table', check: (r) => kpi.regCol    && isPositive(r[kpi.regCol])    },
    { id: 'SafeWater',    label: 'Safe Water Facility',check: (r) => kpi.waterCol  && isPositive(r[kpi.waterCol])  },
    { id: 'Banners',      label: 'Banners',            check: (r) => kpi.bannerCol && isPositive(r[kpi.bannerCol]) },
    { id: 'Decoration',   label: 'Decoration',         check: (r) => kpi.decoCol   && isPositive(r[kpi.decoCol])   },
  ];

  const togglePill = (id) => {
    if (id === 'All') { setFacilityFlags(['All']); return; }
    setFacilityFlags(prev => {
      const next = prev.filter(x => x !== 'All');
      if (next.includes(id)) {
        const removed = next.filter(x => x !== id);
        return removed.length ? removed : ['All'];
      }
      return [...next, id];
    });
  };

  const filteredData = useMemo(() => {
    return rawData.filter(row => {
      // Search filter
      if (search) {
        const q = search.toLowerCase();
        if (!Object.values(row).some(v => v.toLowerCase().includes(q))) return false;
      }
      // Subdivision filter
      if (subdivision !== 'All' && kpi.divCol) {
        if (row[kpi.divCol] !== subdivision) return false;
      }
      // Facility flags (OR logic)
      if (!facilityFlags.includes('All')) {
        const matches = FACILITY_PILLS.filter(p => facilityFlags.includes(p.id));
        if (!matches.some(m => m.check(row))) return false;
      }
      return true;
    });
  }, [rawData, search, subdivision, facilityFlags, kpi]);

  // ── KPI counts ──
  const total      = filteredData.length;
  const cnt = useMemo(() => ({
    seating : filteredData.filter(r => kpi.chairCol  && parseInt(r[kpi.chairCol]  || 0) >= 10).length,
    hygiene : filteredData.filter(r => kpi.hygCol    && isPositive(r[kpi.hygCol]   )).length,
    wash    : filteredData.filter(r => kpi.washCol   && isPositive(r[kpi.washCol]  )).length,
    reg     : filteredData.filter(r => kpi.regCol    && isPositive(r[kpi.regCol]   )).length,
    water   : filteredData.filter(r => kpi.waterCol  && isPositive(r[kpi.waterCol] )).length,
    banners : filteredData.filter(r => kpi.bannerCol && isPositive(r[kpi.bannerCol])).length,
    deco    : filteredData.filter(r => kpi.decoCol   && isPositive(r[kpi.decoCol]  )).length,
  }), [filteredData, kpi]);

  const pct = (n) => total > 0 ? Math.round((n / total) * 100) : 0;

  // ── Export CSV ──
  const exportCSV = () => {
    const rows = [headers.join(','), ...filteredData.map(r => headers.map(h => `"${(r[h] || '').replace(/"/g, '""')}"`).join(','))];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = Object.assign(document.createElement('a'), { href: url, download: 'anganwadi_filtered.csv' });
    a.click(); URL.revokeObjectURL(url);
  };

  // ── KPI Card Config ──
  const kpiCards = [
    { label: 'Total Centers Surveyed', value: total,        icon: Building2,   bg: 'bg-blue-50',    iconColor: 'text-blue-600',    border: 'border-blue-100',    pctBg: null,              pctClr: null,             barClr: null,              isTotal: true },
    { label: 'Adequate Seating',       value: cnt.seating,  icon: Users,        bg: 'bg-violet-50',  iconColor: 'text-violet-600',  border: 'border-violet-100',  pctBg: 'bg-violet-100',   pctClr: 'text-violet-800', barClr: 'bg-violet-500' },
    { label: 'Hygiene',                value: cnt.hygiene,  icon: Sparkles,     bg: 'bg-teal-50',    iconColor: 'text-teal-600',    border: 'border-teal-100',    pctBg: 'bg-teal-100',     pctClr: 'text-teal-800',   barClr: 'bg-teal-500'   },
    { label: 'Whitewash Done',         value: cnt.wash,     icon: PaintBucket,  bg: 'bg-orange-50',  iconColor: 'text-orange-600',  border: 'border-orange-100',  pctBg: 'bg-orange-100',   pctClr: 'text-orange-800', barClr: 'bg-orange-500' },
    { label: 'Registration Table',     value: cnt.reg,      icon: Table2,       bg: 'bg-sky-50',     iconColor: 'text-sky-600',     border: 'border-sky-100',     pctBg: 'bg-sky-100',      pctClr: 'text-sky-800',    barClr: 'bg-sky-500'    },
    { label: 'Safe Water',             value: cnt.water,    icon: Droplets,     bg: 'bg-cyan-50',    iconColor: 'text-cyan-600',    border: 'border-cyan-100',    pctBg: 'bg-cyan-100',     pctClr: 'text-cyan-800',   barClr: 'bg-cyan-500'   },
    { label: 'Banners Available',      value: cnt.banners,  icon: Flag,         bg: 'bg-rose-50',    iconColor: 'text-rose-600',    border: 'border-rose-100',    pctBg: 'bg-rose-100',     pctClr: 'text-rose-800',   barClr: 'bg-rose-500'   },
    { label: 'Decoration Done',        value: cnt.deco,     icon: Waves,        bg: 'bg-emerald-50', iconColor: 'text-emerald-600', border: 'border-emerald-100', pctBg: 'bg-emerald-100',  pctClr: 'text-emerald-800',barClr: 'bg-emerald-500'},
  ];

  const progressBars = [
    { label: 'Adequate Seating (≥10 chairs)', value: cnt.seating, color: 'bg-violet-500' },
    { label: 'Hygiene',                        value: cnt.hygiene, color: 'bg-teal-500'   },
    { label: 'Whitewash Done',                 value: cnt.wash,    color: 'bg-orange-500' },
    { label: 'Registration Table',             value: cnt.reg,     color: 'bg-sky-500'    },
    { label: 'Safe Water Facility',            value: cnt.water,   color: 'bg-cyan-500'   },
    { label: 'Banners Available',              value: cnt.banners, color: 'bg-rose-500'   },
    { label: 'Decoration Done',                value: cnt.deco,    color: 'bg-emerald-500'},
  ];

  return (
    <div className="min-h-screen" style={{ backgroundColor: '#F8FAFC', fontFamily: "'Inter', sans-serif" }}>

      {/* ── Header ── */}
      <div className="bg-white border-b border-slate-100 px-6 py-5 sticky top-0 z-20 shadow-sm">
        <div className="max-w-screen-2xl mx-auto flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold text-slate-900 tracking-tight">
              Anganwadi Centre Monitoring Dashboard
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
              </span>
              <p className="text-sm text-slate-500">Live data pulled dynamically from Google Sheet</p>
              {lastFetch && <span className="text-xs text-slate-400">· {lastFetch.toLocaleTimeString()}</span>}
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={fetchData}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50 transition-colors"
            >
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
              Refresh Data
            </button>
            <button
              onClick={exportCSV}
              className="flex items-center gap-2 px-4 py-2 text-sm font-medium text-white rounded-xl hover:opacity-90 transition-opacity"
              style={{ backgroundColor: '#0f766e' }}
            >
              <Download size={14} />
              Export Filtered CSV
            </button>
          </div>
        </div>
      </div>

      <div className="max-w-screen-2xl mx-auto px-6 py-6 space-y-6">

        {/* ── Mock Mode Warning ── */}
        {mockMode && (
          <div className="flex items-start gap-3 bg-amber-50 border border-amber-200 rounded-2xl px-5 py-4">
            <AlertTriangle size={18} className="text-amber-600 mt-0.5 flex-shrink-0" />
            <div>
              <p className="text-sm font-semibold text-amber-800">CORS / Network Warning</p>
              <p className="text-sm text-amber-700 mt-0.5">
                Could not fetch live data from Google Sheets (likely a CORS restriction in this environment). Showing <strong>5 mock rows</strong> so the dashboard UI remains functional. Filters, export, and KPIs all work on this mock dataset.
              </p>
            </div>
          </div>
        )}

        {/* ── Filter Bar ── */}
        <div className="bg-white border border-slate-100 rounded-2xl shadow-sm p-5 space-y-4">
          <div className="flex items-center gap-2 mb-1">
            <Filter size={15} className="text-slate-400" />
            <span className="text-sm font-semibold text-slate-600">Filters</span>
          </div>

          {/* Row 1: Search + Subdivision */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                placeholder="Search across all columns…"
                value={search}
                onChange={e => setSearch(e.target.value)}
                className="w-full pl-9 pr-4 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-transparent placeholder:text-slate-400"
              />
            </div>
            <div className="relative">
              <select
                value={subdivision}
                onChange={e => setSubdivision(e.target.value)}
                className="appearance-none pl-4 pr-10 py-2.5 text-sm border border-slate-200 rounded-xl bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-400 cursor-pointer text-slate-700 min-w-[200px]"
              >
                {subdivisions.map(s => <option key={s}>{s}</option>)}
                {!subdivisions.length && <option>All</option>}
              </select>
              <ChevronDown size={13} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            </div>
          </div>

          {/* Row 2: Facility Pills */}
          <div className="flex flex-wrap gap-2">
            {FACILITY_PILLS.map(pill => {
              const active = facilityFlags.includes(pill.id);
              return (
                <button
                  key={pill.id}
                  onClick={() => togglePill(pill.id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full border transition-all ${
                    active
                      ? 'border-teal-600 text-teal-800 bg-teal-50'
                      : 'border-slate-200 text-slate-600 bg-white hover:border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {active && <CheckCircle2 size={11} className="inline mr-1 text-teal-600" />}
                  {pill.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ── KPI Cards ── */}
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-100 shadow-sm p-4 animate-pulse h-28" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-4">
            {kpiCards.map(({ label, value, icon: Icon, bg, iconColor, border, pctBg, pctClr, barClr, isTotal }) => {
              const p = isTotal ? null : pct(value);
              return (
                <div key={label} className={`bg-white rounded-2xl border ${border} shadow-sm p-4 flex flex-col gap-2`}>
                  <div className="flex items-start justify-between gap-1">
                    <div className={`w-8 h-8 rounded-xl ${bg} flex items-center justify-center flex-shrink-0`}>
                      <Icon size={15} className={iconColor} />
                    </div>
                    {!isTotal && (
                      <span className={`text-xs font-semibold rounded-full px-2 py-0.5 ${pctBg} ${pctClr}`}>{p}%</span>
                    )}
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-slate-900 leading-none">{value.toLocaleString()}</p>
                    <p className="text-xs text-slate-500 mt-1 leading-snug">{label}</p>
                  </div>
                  {!isTotal && (
                    <div className="w-full bg-slate-100 rounded-full h-1">
                      <div className={`${barClr} h-1 rounded-full transition-all duration-700`} style={{ width: `${p}%` }} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* ── Mid Section ── */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

          {/* Left: Progress Bars */}
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-5">
              <TrendingUp size={16} className="text-teal-600" />
              <h2 className="text-sm font-semibold text-slate-800">Current Status</h2>
              <span className="ml-auto text-xs text-slate-400">{total} centres</span>
            </div>
            <div className="space-y-4">
              {progressBars.map(({ label, value, color }) => (
                <div key={label}>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-600 font-medium">{label}</span>
                    <span className="text-slate-500">{value} <span className="text-slate-400">/ {total}</span> <span className="font-semibold text-slate-700 ml-1">{pct(value)}%</span></span>
                  </div>
                  <div className="w-full bg-slate-100 rounded-full h-2">
                    <div
                      className={`${color} h-2 rounded-full transition-all duration-700`}
                      style={{ width: `${pct(value)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right: Definitions */}
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-6">
            <div className="flex items-center gap-2 mb-4">
              <Info size={16} className="text-slate-500" />
              <h2 className="text-sm font-semibold text-slate-800">Definitions Used</h2>
            </div>
            <ul className="space-y-3 text-xs text-slate-600">
              {[
                { term: 'Adequate Seating Capacity', def: 'Centre has 10 or more chairs (No. of Chairs ≥ 10).' },
                { term: 'Hygiene',                   def: 'Hygiene column value is "Yes" or "Done".' },
                { term: 'Whitewash Done',             def: 'Whitewash Status is "Yes" or "Done".' },
                { term: 'Seating Arrangement',        def: 'Seating Arrangement is "Yes" or "Available".' },
                { term: 'Registration Table',         def: 'Registration Table is "Yes" or "Available".' },
                { term: 'Safe Water',                 def: 'Safe Water Facility is "Yes" or "Available".' },
                { term: 'Banners',                    def: 'Banners column is "Yes" or "Available".' },
                { term: 'Decoration',                 def: 'Decoration column is "Yes" or "Done".' },
              ].map(({ term, def }) => (
                <li key={term} className="flex flex-col">
                  <span className="font-semibold text-slate-700">{term}</span>
                  <span className="text-slate-500 mt-0.5">{def}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* ── Data Table ── */}
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-800">Raw Data</h2>
            <span className="text-xs text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
              Showing {filteredData.length} {filteredData.length === 1 ? 'entry' : 'entries'}
            </span>
          </div>
          <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
            {loading ? (
              <div className="p-10 text-center text-sm text-slate-400">Loading data…</div>
            ) : filteredData.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-400">No records match the current filters.</div>
            ) : (
              <table className="w-full text-xs text-left">
                <thead className="sticky top-0 z-10">
                  <tr className="bg-slate-50 border-b border-slate-100">
                    <th className="px-4 py-3 font-semibold text-slate-500 whitespace-nowrap">#</th>
                    {headers.map(h => (
                      <th key={h} className="px-4 py-3 font-semibold text-slate-500 whitespace-nowrap">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50">
                  {filteredData.map((row, i) => (
                    <tr key={i} className="hover:bg-slate-50/60 transition-colors">
                      <td className="px-4 py-2.5 text-slate-400 tabular-nums">{i + 1}</td>
                      {headers.map(h => {
                        const val = row[h] || '';
                        const isPos = isPositive(val);
                        const isNeg = /^(no|pending|not done|not available|false|0)$/i.test(val.trim());
                        return (
                          <td key={h} className="px-4 py-2.5 whitespace-nowrap text-slate-700">
                            {isPos ? (
                              <span className="inline-flex items-center gap-1 bg-emerald-50 text-emerald-700 border border-emerald-100 rounded-full px-2 py-0.5">{val}</span>
                            ) : isNeg ? (
                              <span className="inline-flex items-center gap-1 bg-red-50 text-red-600 border border-red-100 rounded-full px-2 py-0.5">{val}</span>
                            ) : val}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

      </div>

      <footer className="mt-8 mb-4 text-center text-xs text-slate-400">
        Anganwadi Centre Monitoring Dashboard · Powered by Next.js + Tailwind CSS
      </footer>
    </div>
  );
}
