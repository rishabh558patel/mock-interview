import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { createProduction, clearToken } from '../api';

export default function CreateProduction() {
  const navigate = useNavigate();
  const [machineId, setMachineId] = useState('');
  const [shift, setShift] = useState('A');
  const [outputCount, setOutputCount] = useState('');
  const [timestamp, setTimestamp] = useState(() => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 16);
  });
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    const count = Number(outputCount);
    if (!machineId.trim()) {
      setError('Machine ID is required');
      return;
    }
    if (shift !== 'A' && shift !== 'B' && shift !== 'C') {
      setError('Shift must be A, B, or C');
      return;
    }
    if (Number.isNaN(count) || count < 0) {
      setError('Output count must be a non-negative number');
      return;
    }
    const ts = new Date(timestamp);
    if (Number.isNaN(ts.getTime())) {
      setError('Invalid date and time');
      return;
    }
    setLoading(true);
    try {
      await createProduction({
        machineId: machineId.trim(),
        shift,
        outputCount: count,
        timestamp: ts.toISOString(),
      });
      setSuccess('Production record created successfully.');
      setMachineId('');
      setOutputCount('');
      setTimestamp(() => {
        const d = new Date();
        d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
        return d.toISOString().slice(0, 16);
      });
    } catch (err) {
      if (err.code === 'UNAUTHORIZED') {
        clearToken();
        navigate('/login', { replace: true });
        return;
      }
      setError(err.message || 'Failed to create production');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.headerTitle}>Create Production</h1>
        <Link to="/dashboard" style={styles.backLink}>← Dashboard</Link>
      </header>

      <form onSubmit={handleSubmit} style={styles.form}>
        {error && <div style={styles.error}>{error}</div>}
        {success && <div style={styles.success}>{success}</div>}
        <label style={styles.label}>
          Machine ID *
          <input
            type="text"
            value={machineId}
            onChange={(e) => setMachineId(e.target.value)}
            placeholder="e.g. M-001"
            required
            style={styles.input}
          />
        </label>
        <label style={styles.label}>
          Shift *
          <select value={shift} onChange={(e) => setShift(e.target.value)} style={styles.input}>
            <option value="A">A</option>
            <option value="B">B</option>
            <option value="C">C</option>
          </select>
        </label>
        <label style={styles.label}>
          Output count *
          <input
            type="number"
            min={0}
            value={outputCount}
            onChange={(e) => setOutputCount(e.target.value)}
            placeholder="0"
            required
            style={styles.input}
          />
        </label>
        <label style={styles.label}>
          Date & time *
          <input
            type="datetime-local"
            value={timestamp}
            onChange={(e) => setTimestamp(e.target.value)}
            required
            style={styles.input}
          />
        </label>
        <button type="submit" disabled={loading} style={styles.button}>
          {loading ? 'Submitting…' : 'Submit'}
        </button>
      </form>
    </div>
  );
}

const styles = {
  page: { maxWidth: 480, margin: '0 auto', padding: 24 },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
    paddingBottom: 16,
    borderBottom: '1px solid #ddd',
  },
  headerTitle: { margin: 0, fontSize: 22 },
  backLink: { fontSize: 14, color: '#1976d2', textDecoration: 'none' },
  form: { display: 'flex', flexDirection: 'column', gap: 16 },
  label: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 14 },
  input: { padding: '10px 12px', border: '1px solid #ccc', borderRadius: 6, fontSize: 16 },
  button: {
    padding: 12,
    background: '#1976d2',
    color: '#fff',
    border: 'none',
    borderRadius: 6,
    fontSize: 16,
    cursor: 'pointer',
  },
  error: { padding: 12, background: '#f8d7da', color: '#721c24', borderRadius: 6 },
  success: { padding: 12, background: '#d4edda', color: '#155724', borderRadius: 6 },
};
