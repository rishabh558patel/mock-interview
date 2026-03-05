import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { getSummary, clearToken } from '../api';

const DEBOUNCE_MS = 400;
const CIRCUIT_BREAKER_FAILURES = 3;
const CIRCUIT_BREAKER_COOLDOWN_MS = 30000;
const PAGE_SIZE = 10;

export default function Dashboard() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [shift, setShift] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [machineId, setMachineId] = useState('');
  const [machineIdDebounced, setMachineIdDebounced] = useState('');
  const [datesDebounced, setDatesDebounced] = useState({ startDate: '', endDate: '' });
  const [circuitOpen, setCircuitOpen] = useState(false);
  const [failureCount, setFailureCount] = useState(0);
  const [machinePage, setMachinePage] = useState(0);
  const [shiftPage, setShiftPage] = useState(0);
  const debounceRef = useRef(null);
  const dateDebounceRef = useRef(null);
  const abortRef = useRef(null);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      setMachineIdDebounced(machineId);
      debounceRef.current = null;
    }, DEBOUNCE_MS);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [machineId]);

  useEffect(() => {
    if (dateDebounceRef.current) clearTimeout(dateDebounceRef.current);
    dateDebounceRef.current = setTimeout(() => {
      setDatesDebounced({ startDate, endDate });
      dateDebounceRef.current = null;
    }, DEBOUNCE_MS);
    return () => {
      if (dateDebounceRef.current) clearTimeout(dateDebounceRef.current);
    };
  }, [startDate, endDate]);

  const fetchSummary = useCallback(async (skipCache = false) => {
    if (circuitOpen) return;
    setLoading(true);
    setError('');
    if (abortRef.current) abortRef.current.abort();
    abortRef.current = new AbortController();
    try {
      const params = {};
      if (datesDebounced.startDate) params.startDate = datesDebounced.startDate;
      if (datesDebounced.endDate) params.endDate = datesDebounced.endDate;
      if (shift) params.shift = shift;
      if (machineIdDebounced.trim()) params.machineId = machineIdDebounced.trim();

      const res = await getSummary(params, { signal: abortRef.current.signal, skipCache });
      setData(res.data);
      setFailureCount(0);
    } catch (err) {
      if (err.name === 'AbortError') return;
      if (err.code === 'UNAUTHORIZED') {
        clearToken();
        navigate('/login', { replace: true });
        return;
      }
      setFailureCount((c) => {
        const next = c + 1;
        if (next >= CIRCUIT_BREAKER_FAILURES) {
          setCircuitOpen(true);
          setTimeout(() => {
            setCircuitOpen(false);
            setFailureCount(0);
          }, CIRCUIT_BREAKER_COOLDOWN_MS);
        }
        return next;
      });
      setError(err.message || 'Failed to load summary');
      setData(null);
    } finally {
      setLoading(false);
      abortRef.current = null;
    }
  }, [shift, datesDebounced, machineIdDebounced, circuitOpen, navigate]);

  useEffect(() => {
    fetchSummary();
    return () => {
      if (abortRef.current) abortRef.current.abort();
    };
  }, [shift, datesDebounced.startDate, datesDebounced.endDate, machineIdDebounced]);

  const handleRetry = () => {
    setError('');
    setFailureCount(0);
    fetchSummary(true);
  };

  const handleLogout = () => {
    clearToken();
    navigate('/login', { replace: true });
  };

  const byMachine = data?.byMachine ?? [];
  const byShift = data?.byShift ?? [];
  const machinePaginated = byMachine.slice(machinePage * PAGE_SIZE, (machinePage + 1) * PAGE_SIZE);
  const shiftPaginated = byShift.slice(shiftPage * PAGE_SIZE, (shiftPage + 1) * PAGE_SIZE);
  const machineTotalPages = Math.ceil(byMachine.length / PAGE_SIZE) || 1;
  const shiftTotalPages = Math.ceil(byShift.length / PAGE_SIZE) || 1;

  useEffect(() => {
    setMachinePage(0);
    setShiftPage(0);
  }, [data]);

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.headerTitle}>Production Dashboard</h1>
        <button type="button" onClick={handleLogout} style={styles.logoutBtn}>
          Log out
        </button>
      </header>

      <section style={styles.filters}>
        <h2 style={styles.sectionTitle}>Filters</h2>
        <div style={styles.filterRow}>
          <label style={styles.label}>
            Machine ID
            <input
              type="text"
              placeholder="e.g. M-001"
              value={machineId}
              onChange={(e) => setMachineId(e.target.value)}
              style={styles.input}
            />
          </label>
          <label style={styles.label}>
            Shift
            <select value={shift} onChange={(e) => setShift(e.target.value)} style={styles.select}>
              <option value="">All</option>
              <option value="A">A</option>
              <option value="B">B</option>
              <option value="C">C</option>
            </select>
          </label>
          <label style={styles.label}>
            Start date
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              style={styles.input}
            />
          </label>
          <label style={styles.label}>
            End date
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              style={styles.input}
            />
          </label>
        </div>
      </section>

      {circuitOpen && (
        <div style={styles.circuitMsg}>
          Service temporarily unavailable after repeated failures. Retry in 30 seconds or click Retry below.
        </div>
      )}

      {error && (
        <div style={styles.errorBox}>
          <span>{error}</span>
          <button type="button" onClick={handleRetry} style={styles.retryBtn}>
            Retry
          </button>
        </div>
      )}

      {loading && (
        <div style={styles.loadingBox}>
          <div style={styles.spinner} />
          <span>Loading summary…</span>
        </div>
      )}

      {!loading && data && (
        <>
          <section style={styles.section}>
            <h2 style={styles.sectionTitle}>Total Production</h2>
            <div style={styles.totalCard}>
              <span style={styles.totalValue}>{Number(data.totalProduction).toLocaleString()}</span>
              <span style={styles.totalLabel}>units</span>
            </div>
          </section>

          <section style={styles.section}>
            <h2 style={styles.sectionTitle}>By Machine ({byMachine.length})</h2>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Machine ID</th>
                  <th style={styles.th}>Total Output</th>
                  <th style={styles.th}>Records</th>
                </tr>
              </thead>
              <tbody>
                {machinePaginated.length > 0 ? (
                  machinePaginated.map((row) => (
                    <tr key={row.machineId}>
                      <td style={styles.td}>{String(row.machineId)}</td>
                      <td style={styles.td}>{Number(row.totalOutput).toLocaleString()}</td>
                      <td style={styles.td}>{row.recordCount}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={3} style={styles.td}>
                      No data
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {machineTotalPages > 1 && (
              <div style={styles.pagination}>
                <button
                  type="button"
                  disabled={machinePage === 0}
                  onClick={() => setMachinePage((p) => p - 1)}
                  style={styles.pageBtn}
                >
                  Previous
                </button>
                <span style={styles.pageInfo}>
                  Page {machinePage + 1} of {machineTotalPages}
                </span>
                <button
                  type="button"
                  disabled={machinePage >= machineTotalPages - 1}
                  onClick={() => setMachinePage((p) => p + 1)}
                  style={styles.pageBtn}
                >
                  Next
                </button>
              </div>
            )}
          </section>

          <section style={styles.section}>
            <h2 style={styles.sectionTitle}>By Shift ({byShift.length})</h2>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.th}>Shift</th>
                  <th style={styles.th}>Total Output</th>
                  <th style={styles.th}>Records</th>
                </tr>
              </thead>
              <tbody>
                {shiftPaginated.length > 0 ? (
                  shiftPaginated.map((row) => (
                    <tr key={row.shift}>
                      <td style={styles.td}>{String(row.shift)}</td>
                      <td style={styles.td}>{Number(row.totalOutput).toLocaleString()}</td>
                      <td style={styles.td}>{row.recordCount}</td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={3} style={styles.td}>
                      No data
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
            {shiftTotalPages > 1 && (
              <div style={styles.pagination}>
                <button
                  type="button"
                  disabled={shiftPage === 0}
                  onClick={() => setShiftPage((p) => p - 1)}
                  style={styles.pageBtn}
                >
                  Previous
                </button>
                <span style={styles.pageInfo}>
                  Page {shiftPage + 1} of {shiftTotalPages}
                </span>
                <button
                  type="button"
                  disabled={shiftPage >= shiftTotalPages - 1}
                  onClick={() => setShiftPage((p) => p + 1)}
                  style={styles.pageBtn}
                >
                  Next
                </button>
              </div>
            )}
          </section>
        </>
      )}

      {!loading && !data && !error && !circuitOpen && (
        <div style={styles.empty}>No data to display. Adjust filters or retry.</div>
      )}
    </div>
  );
}

const styles = {
  page: { maxWidth: 900, margin: '0 auto', padding: 24 },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
    paddingBottom: 16,
    borderBottom: '1px solid #ddd',
  },
  headerTitle: { margin: 0, fontSize: 22 },
  logoutBtn: {
    padding: '8px 16px',
    background: '#666',
    color: '#fff',
    border: 'none',
    borderRadius: 6,
    cursor: 'pointer',
  },
  filters: { marginBottom: 24 },
  section: { marginBottom: 32 },
  sectionTitle: { margin: '0 0 12px', fontSize: 18 },
  filterRow: { display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'flex-end' },
  label: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14 },
  select: { padding: '8px 12px', minWidth: 100, borderRadius: 6, border: '1px solid #ccc' },
  input: { padding: '8px 12px', borderRadius: 6, border: '1px solid #ccc' },
  circuitMsg: {
    padding: 12,
    marginBottom: 16,
    background: '#fff3cd',
    borderRadius: 6,
    color: '#856404',
  },
  errorBox: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    marginBottom: 16,
    background: '#f8d7da',
    color: '#721c24',
    borderRadius: 6,
  },
  retryBtn: {
    padding: '6px 12px',
    background: '#721c24',
    color: '#fff',
    border: 'none',
    borderRadius: 6,
    cursor: 'pointer',
  },
  loadingBox: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: 24,
    marginBottom: 16,
  },
  spinner: {
    width: 24,
    height: 24,
    border: '3px solid #eee',
    borderTopColor: '#1976d2',
    borderRadius: '50%',
    animation: 'spin 0.8s linear infinite',
  },
  totalCard: {
    background: '#fff',
    padding: 24,
    borderRadius: 8,
    boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
    display: 'inline-block',
  },
  totalValue: { fontSize: 28, fontWeight: 'bold', display: 'block' },
  totalLabel: { fontSize: 14, color: '#666' },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    background: '#fff',
    borderRadius: 8,
    overflow: 'hidden',
    boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
  },
  th: {
    textAlign: 'left',
    padding: 12,
    background: '#f5f5f5',
    borderBottom: '1px solid #ddd',
  },
  td: { padding: 12, borderBottom: '1px solid #eee' },
  pagination: { display: 'flex', alignItems: 'center', gap: 12, marginTop: 12 },
  pageBtn: {
    padding: '6px 12px',
    border: '1px solid #ccc',
    borderRadius: 6,
    background: '#fff',
    cursor: 'pointer',
  },
  pageInfo: { fontSize: 14, color: '#666' },
  empty: { padding: 24, color: '#666' },
};
