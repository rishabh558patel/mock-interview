import { useNavigate, Link } from 'react-router-dom';
import { clearToken, getUserRole } from '../api';

export default function DashboardHome() {
  const navigate = useNavigate();
  const role = (getUserRole() || '').toLowerCase();
  const canCreate = role === 'admin' || role === 'operator';
  const canViewSummary = role === 'admin' || role === 'supervisor';

  const handleLogout = () => {
    clearToken();
    navigate('/login', { replace: true });
  };

  return (
    <div style={styles.page}>
      <header style={styles.header}>
        <h1 style={styles.headerTitle}>Dashboard</h1>
        <button type="button" onClick={handleLogout} style={styles.logoutBtn}>
          Log out
        </button>
      </header>
      <p style={styles.role}>Logged in as: <strong>{role || '—'}</strong></p>
      <div style={styles.actions}>
        {canCreate && (
          <Link to="/dashboard/create" style={styles.card}>
            <h2 style={styles.cardTitle}>Create Production</h2>
            <p style={styles.cardDesc}>Submit machine production data (output count, shift, timestamp).</p>
          </Link>
        )}
        {canViewSummary && (
          <Link to="/dashboard/summary" style={styles.card}>
            <h2 style={styles.cardTitle}>View Summary</h2>
            <p style={styles.cardDesc}>See total production, by machine and by shift, with filters.</p>
          </Link>
        )}
      </div>
      {!canCreate && !canViewSummary && (
        <p style={styles.noAccess}>No actions available for your role. Contact an administrator.</p>
      )}
    </div>
  );
}

const styles = {
  page: { maxWidth: 640, margin: '0 auto', padding: 24 },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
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
  role: { marginBottom: 24, color: '#666', fontSize: 14 },
  actions: { display: 'flex', flexDirection: 'column', gap: 16 },
  card: {
    display: 'block',
    padding: 24,
    background: '#fff',
    borderRadius: 8,
    boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
    textDecoration: 'none',
    color: 'inherit',
    border: '2px solid transparent',
  },
  cardTitle: { margin: '0 0 8px', fontSize: 18 },
  cardDesc: { margin: 0, color: '#666', fontSize: 14 },
  noAccess: { padding: 24, color: '#666' },
};
