import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity, ArrowDownRight, ArrowUpRight, Bell, Boxes, CheckCircle2, ChevronDown,
  CircleDollarSign, Clock3, CreditCard, Download, Eye, FileText, Filter, LayoutDashboard,
  Leaf, LogOut, Menu, Package, RefreshCw, Search, Settings, ShieldCheck, Tractor, Users,
  Wallet, X,
  MessageSquare,
} from 'lucide-react';

type Page = 'overview' | 'users' | 'listings' | 'machinery' | 'bookings' | 'transactions' | 'payments' | 'payouts' | 'disputes' | 'support' | 'verification' | 'audit';
type User = { id: string; name: string; email?: string; username?: string; phone: string; location: string; accountType?: 'BUYER' | 'FARMER' | 'BOTH'; isAdmin: boolean; isSuspended?: boolean; suspensionReason?: string | null; kycStatus: string; createdAt: string };
type Row = Record<string, any>;
type Overview = {
  metrics: Record<string, number>;
  recentTransactions: Row[];
  recentListings: Row[];
  recentUsers: User[];
};

const API = (import.meta.env.VITE_API_URL || 'http://localhost:3000').replace(/\/$/, '');
const nav: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'users', label: 'People', icon: Users },
  { id: 'listings', label: 'Produce listings', icon: Package },
  { id: 'machinery', label: 'Machinery', icon: Tractor },
  { id: 'bookings', label: 'Rental bookings', icon: Tractor },
  { id: 'transactions', label: 'Transactions', icon: CreditCard },
  { id: 'payments', label: 'Payments', icon: Wallet },
  { id: 'payouts', label: 'Payouts & refunds', icon: CircleDollarSign },
  { id: 'disputes', label: 'Disputes', icon: Activity },
  { id: 'support', label: 'Support', icon: MessageSquare },
  { id: 'verification', label: 'KYC review', icon: ShieldCheck },
  { id: 'audit', label: 'Audit history', icon: FileText },
];

const money = (n: number) => new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN', maximumFractionDigits: 0 }).format(Number(n || 0));
const date = (s?: string) => s ? new Date(s).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
const initials = (s = 'AgriFlow') => s.trim().split(/\s+/).slice(0, 2).map(x => x[0]).join('').toUpperCase();

function Brand() {
  return <div className="brand"><img src={import.meta.env.BASE_URL + 'agriflow-logo.png'} alt="AgriFlow" className="brand-logo" /></div>;
}

function Login({ onLogin }: { onLogin: (identifier: string, password: string) => Promise<void> }) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    try { await onLogin(identifier, password); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to sign in.'); }
    finally { setBusy(false); }
  }
  return <main className="login-shell">
    <section className="login-panel">
      <Brand />
      <div className="login-copy">
        <span className="login-icon"><ShieldCheck size={22} /></span>
        <h1>Good to have you<br />back.</h1>
        <p>Sign in with your AgriFlow administrator account to manage the marketplace.</p>
      </div>
      <form onSubmit={submit} className="login-form">
        <label>Admin email or username<input autoComplete="username" value={identifier} onChange={e => setIdentifier(e.target.value)} placeholder="you@agriflow.com" required /></label>
        <label>Password<input autoComplete="current-password" type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="Enter your password" required /></label>
        {error && <div className="form-error">{error}</div>}
        <button className="primary-btn login-submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in to admin'}</button>
      </form>
      <p className="login-foot"><ShieldCheck size={14} /> Protected administrator access</p>
    </section>
    <aside className="login-aside">
      <div className="aside-orbit orbit-one" /><div className="aside-orbit orbit-two" />
      <div className="aside-content">
          <h2>Every harvest.<br /><em>One clear view.</em></h2>
        <p>One place to oversee people, produce, equipment and the transactions that keep AgriFlow moving.</p>
        <div className="aside-stat"><span className="stat-leaf"><Leaf size={18} /></span><span><b>Built around the people who grow.</b><small>AgriFlow administration</small></span></div>
      </div>
    </aside>
  </main>;
}

function App() {
  const [token, setToken] = useState(() => localStorage.getItem('agriflow_admin_token') || '');
  const [admin, setAdmin] = useState<User | null>(() => {
    try { return JSON.parse(localStorage.getItem('agriflow_admin_user') || 'null'); } catch { return null; }
  });
  const [page, setPage] = useState<Page>('overview');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mobileNav, setMobileNav] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.admin-menu-wrap')) setMenuOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('mousedown', close); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', close); document.removeEventListener('keydown', esc); };
  }, [menuOpen]);

  const logout = useCallback(() => {
    localStorage.removeItem('agriflow_admin_token');
    localStorage.removeItem('agriflow_admin_user');
    setToken(''); setAdmin(null); setOverview(null); setRows([]);
  }, []);

  const request = useCallback(async (path: string, currentToken = token, init: RequestInit = {}) => {
    const response = await fetch(API + path, {
      ...init,
      headers: { Authorization: 'Bearer ' + currentToken, 'Content-Type': 'application/json', ...(init.headers || {}) },
    });
    if (response.status === 401 || response.status === 403) {
      if (response.status === 401) logout();
      throw new Error(response.status === 403 ? 'Administrator permission is required.' : 'Your session has expired. Sign in again.');
    }
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.message || 'Unable to load this section.');
    }
    return response.json();
  }, [token, logout]);

  async function login(identifier: string, password: string) {
    const response = await fetch(API + '/admin/auth/login', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier, password }),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || 'Invalid administrator credentials.');
    if (!body.user?.isAdmin || !body.token) throw new Error('This account does not have administrator access.');
    localStorage.setItem('agriflow_admin_token', body.token);
    localStorage.setItem('agriflow_admin_user', JSON.stringify(body.user));
    setToken(body.token); setAdmin(body.user);
  }

  const loadPage = useCallback(async (target: Page, search = '') => {
    if (!token) return;
    setLoading(true); setError('');
    try {
      if (target === 'overview') {
        const data = await request('/admin/overview');
        setOverview(data); setLastUpdated(new Date());
      } else {
        const endpoint: Record<Exclude<Page, 'overview'>, string> = {
          users: 'users', listings: 'listings', machinery: 'machinery', bookings: 'bookings', transactions: 'transactions', payments: 'payments', payouts: 'settlements', disputes: 'disputes', support: 'support', verification: 'verifications', audit: 'audit-logs',
        };
        const data = await request('/admin/' + endpoint[target] + (search ? '?q=' + encodeURIComponent(search) : ''));
        setRows(data); setLastUpdated(new Date());
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Something went wrong.'); }
    finally { setLoading(false); }
  }, [token, request]);

  useEffect(() => { if (token) loadPage(page, query); }, [token, page, loadPage]);
  useEffect(() => {
    if (!token || page === 'overview') return;
    const timer = window.setTimeout(() => loadPage(page, query), 300);
    return () => window.clearTimeout(timer);
  }, [query, token, page, loadPage]);

  const manageUser = async (id: string, action: 'suspend' | 'reinstate') => {
    const reason = action === 'suspend' ? window.prompt('Reason for suspending this account:') : '';
    if (reason === null) return;
    if (!window.confirm(action === 'suspend' ? 'Suspend this account?' : 'Reinstate this account?')) return;
    try {
      await request('/admin/users/' + id + '/' + action, token, {
        method: 'PATCH', body: JSON.stringify(action === 'suspend' ? { reason } : {}),
      });
      await loadPage('users', query);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to update account.'); }
  };

  const verifyByHand = async (r: Row) => {
    const verified = r.kycStatus === 'VERIFIED';
    if (verified) {
      if (!window.confirm('Remove verification from ' + r.name + '? They will not be able to post listings until verified again.')) return;
    }
    const reason = verified ? '' : window.prompt('Verify ' + r.name + ' without an ID check.\n\nWhy are you vouching for them? (kept in the audit log)');
    if (reason === null) return;
    if (!verified && reason.trim().length < 3) { setError('Give a short reason to verify someone manually.'); return; }
    try {
      await request('/farmer/admin/' + r.id + '/' + (verified ? 'unverify' : 'manual-verify'), token, {
        method: 'PATCH', body: JSON.stringify(verified ? {} : { note: reason }),
      });
      await loadPage('users', query);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to change verification.'); }
  };

  const removeListing = async (id: string) => {
    if (!window.confirm('Remove this available listing from the marketplace?')) return;
    const reason = window.prompt('Reason for removal (optional):');
    if (reason === null) return;
    try {
      await request('/admin/listings/' + id, token, { method: 'DELETE', body: JSON.stringify({ reason }) });
      await loadPage('listings', query);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to remove listing.'); }
  };

  const reviewVerification = async (id: string, action: 'verify' | 'reject') => {
    const note = action === 'reject' ? window.prompt('Reason for rejecting (shown to the farmer):') : '';
    if (note === null) return;
    if (action === 'reject' && !note.trim()) { setError('A reason is required to reject a verification.'); return; }
    try {
      await request('/farmer/admin/' + id + '/' + action, token, {
        method: 'PATCH',
        body: JSON.stringify(action === 'reject' ? { note } : {}),
      });
      await loadPage('verification', query);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update verification.');
    }
  };

  const saveUser = async (id: string, fields: Record<string, string>) => {
    await request('/admin/users/' + id, token, { method: 'PATCH', body: JSON.stringify(fields) });
    setEditing(null);
    await loadPage('users', query);
  };

  const deleteUser = async (r: Row) => {
    const typed = window.prompt('This permanently deletes ' + r.name + ' and their listings. It cannot be undone.\n\nType DELETE to confirm:');
    if (typed === null) return;
    if (typed.trim() !== 'DELETE') { setError('Deletion cancelled: you did not type DELETE.'); return; }
    try {
      await request('/admin/users/' + r.id, token, { method: 'DELETE' });
      await loadPage('users', query);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to delete this account.'); }
  };

  const moneyAction = async (kind: string, r: Row) => {
    if (kind === 'edit-user') { setEditing(r); return; }
    if (kind === 'delete-user') { await deleteUser(r); return; }
    if (kind === 'toggle-verify') { await verifyByHand(r); return; }
    let path = '';
    let body: Record<string, string> = {};
    let reload: Page = 'payments';
    if (kind === 'confirm') {
      if (!window.confirm('Confirm that ' + money(r.amount) + ' (reference ' + r.reference + ') has arrived in the AgriFlow bank account?')) return;
      path = '/admin/payments/' + r.id + '/confirm';
    } else if (kind === 'reject') {
      const note = window.prompt('Why was this transfer not accepted? (shown to the buyer)');
      if (!note) return;
      path = '/admin/payments/' + r.id + '/reject'; body = { note };
    } else if (kind === 'refunded') {
      const reference = window.prompt('Refund reference or note (for example the transfer reference):');
      if (!reference) return;
      path = '/admin/payments/' + r.id + '/refunded'; body = { reference };
    } else if (kind === 'settle') {
      const verb = r.kind === 'REFUND' ? 'refund' : 'payout';
      const reference = window.prompt('You have sent the ' + verb + ' of ' + money(r.amount) + '. Enter the bank transfer reference:');
      if (!reference) return;
      path = '/admin/settlements/' + r.id + '/complete'; body = { reference }; reload = 'payouts';
    } else if (kind === 'auto-send') {
      if (!window.confirm('Send ' + money(r.amount) + (r.kind === 'REFUND' ? ' back to the buyer' : ' to the farmer') + ' automatically now? This moves real money.')) return;
      path = '/admin/settlements/' + r.id + '/auto'; reload = 'payouts';
    } else if (kind === 'check-send') {
      path = '/admin/settlements/' + r.id + '/check'; reload = 'payouts';
    } else if (kind === 'auto-refund') {
      if (!window.confirm('Refund ' + money(r.amount) + ' to the buyer\'s card now?')) return;
      path = '/admin/payments/' + r.id + '/auto-refund';
    } else if (kind === 'resolve-support') {
      const note = window.prompt('Reply to ' + r.name + ' (they will see this in the app). You can leave it empty:');
      if (note === null) return;
      path = '/admin/support/' + r.id + '/resolve'; body = { note }; reload = 'support';
    } else if (kind === 'release' || kind === 'refund') {
      const note = window.prompt(kind === 'release' ? 'Release the money to the farmer. Note explaining the decision:' : 'Refund the buyer. Note explaining the decision:');
      if (!note) return;
      path = '/admin/disputes/' + r.id + '/resolve'; body = { decision: kind === 'release' ? 'RELEASE' : 'REFUND', note }; reload = 'disputes';
    } else return;
    try {
      await request(path, token, { method: 'POST', body: JSON.stringify(body) });
      await loadPage(reload, query);
    } catch (err) { setError(err instanceof Error ? err.message : 'Unable to complete this action.'); }
  };

  const viewKycDocument = async (id: string) => {
    const preview = window.open('about:blank', '_blank');
    if (!preview) {
      setError('Allow pop-ups to view the private identity document.');
      return;
    }
    try {
      const response = await fetch(API + '/admin/verifications/' + encodeURIComponent(id) + '/document', {
        headers: { Authorization: 'Bearer ' + token },
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        throw new Error(body.message || 'Unable to load the identity document.');
      }
      const imageUrl = URL.createObjectURL(await response.blob());
      preview.location.href = imageUrl;
      window.setTimeout(() => URL.revokeObjectURL(imageUrl), 60_000);
    } catch (err) {
      preview.close();
      setError(err instanceof Error ? err.message : 'Unable to load the identity document.');
    }
  };

  const title = nav.find(n => n.id === page)?.label || 'Overview';
  const filteredRows = useMemo(() => rows, [rows]);

  if (!token || !admin?.isAdmin) return <Login onLogin={login} />;

  return <div className="admin-shell">
    <aside className={'sidebar ' + (mobileNav ? 'sidebar-open' : '')}>
      <div className="sidebar-top"><Brand /><button className="icon-btn close-nav" onClick={() => setMobileNav(false)} aria-label="Close menu"><X size={19} /></button></div>
      <nav className="side-nav">
        {nav.map(item => {
          const Icon = item.icon;
          return <button key={item.id} className={'nav-link ' + (page === item.id ? 'selected' : '')} onClick={() => { setPage(item.id); setMobileNav(false); }}>
            <Icon size={18} strokeWidth={1.9} /><span>{item.label}</span>
            {item.id === 'transactions' && (overview?.metrics.pendingTransactions || 0) > 0 && <i className="nav-count">{overview?.metrics.pendingTransactions}</i>}
          </button>;
        })}
      </nav>
      <div className="sidebar-bottom">
        <div className="secure-note"><ShieldCheck size={17} /><span><b>Administrator access</b><small>Role verified by server</small></span></div>
        <button className="logout-btn" onClick={logout}><LogOut size={17} /> Sign out</button>
      </div>
    </aside>

    <main className="main-area">
      <header className="topbar">
        <button className="icon-btn menu-toggle" onClick={() => setMobileNav(true)} aria-label="Open menu"><Menu size={21} /></button>
        <div className="crumb"><span>AgriFlow</span><b>/</b>{title}</div>
        <div className="top-actions"><span className="live-status"><i /> Live platform</span><button className="icon-btn" onClick={() => loadPage(page, query)} aria-label="Refresh"><RefreshCw size={17} /></button><div className="admin-menu-wrap">
          <button className="admin-menu-btn" onClick={() => setMenuOpen(o => !o)} aria-haspopup="menu" aria-expanded={menuOpen}>
            <span className="admin-avatar">{initials(admin.name)}</span>
            <span className="admin-identity"><b>{admin.name}</b><small>Administrator</small></span>
            <ChevronDown size={15} className={'muted-icon chev ' + (menuOpen ? 'chev-open' : '')} />
          </button>
          {menuOpen && <div className="admin-menu" role="menu">
            <div className="admin-menu-head"><b>{admin.name}</b><small>{admin.email || admin.username || admin.phone}</small></div>
            <button role="menuitem" onClick={() => { setMenuOpen(false); loadPage(page, query); }}><RefreshCw size={15} /> Refresh data</button>
            <button role="menuitem" onClick={() => { setMenuOpen(false); setPage('users'); }}><Users size={15} /> Manage people</button>
            <button role="menuitem" className="danger" onClick={() => { setMenuOpen(false); logout(); }}><LogOut size={15} /> Sign out</button>
          </div>}
        </div></div>
      </header>

      <div className="page-wrap">
        <div className="page-heading">
          <div><h1>{page === 'overview' ? 'Good morning' : title}<span>{page === 'overview' ? ', ' + (admin.name?.split(' ')[0] || 'Admin') + '.' : ''}</span></h1><p className="page-description">{page === 'overview' ? 'Here is what is happening across AgriFlow today.' : page === 'users' ? 'Review registered marketplace accounts and administrators.' : page === 'listings' ? 'Monitor every produce listing on the marketplace.' : page === 'machinery' ? 'Keep track of equipment owners and rental availability.' : page === 'verification' ? 'Review identity documents through authenticated, administrator-only delivery.' : page === 'audit' ? 'Review administrator actions and account changes.' : 'Follow offers, payment status and completed deals.'}</p></div>
          <div className="heading-tools"><span className="updated-label">{lastUpdated ? 'Updated ' + lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live overview'}</span><button className="secondary-btn" onClick={() => loadPage(page, query)}><RefreshCw size={15} /> Refresh</button></div>
        </div>

        {error && <div className="error-banner"><span>{error}</span><button onClick={() => loadPage(page, query)}>Try again</button></div>}
        {page === 'overview' && <OverviewPage data={overview} loading={loading} onNavigate={setPage} />}
        {page !== 'overview' && <DataPage page={page} rows={filteredRows} query={query} setQuery={setQuery} loading={loading} onReview={reviewVerification} onViewDocument={viewKycDocument} onUserAction={manageUser} onRemoveListing={removeListing} onMoney={moneyAction} />}
        {editing && <EditUserModal user={editing} onClose={() => setEditing(null)} onSave={saveUser} />}
        <footer className="page-footer"><span>AgriFlow administration</span><span>Operations console <b>•</b> {new Date().getFullYear()}</span></footer>
      </div>
    </main>
  </div>;
}

function OverviewPage({ data, loading, onNavigate }: { data: Overview | null; loading: boolean; onNavigate: (p: Page) => void }) {
  const m = data?.metrics;
  const stats = [
    { label: 'Registered accounts', value: m?.totalUsers, note: 'Farmers and administrators', icon: Users, tone: 'green' },
    { label: 'Produce listings', value: m?.totalListings, note: (m?.activeListings || 0) + ' currently available', icon: Package, tone: 'blue' },
    { label: 'Machinery listed', value: m?.totalMachinery, note: (m?.availableMachinery || 0) + ' available to rent', icon: Tractor, tone: 'violet' },
    { label: 'Transactions', value: m?.totalTransactions, note: (m?.pendingTransactions || 0) + ' offers awaiting action', icon: Activity, tone: 'slate' },
  ];
  return <div className="overview-content">
    <section className="metric-grid">
      {stats.map(s => { const Icon = s.icon; return <article className="metric-card" key={s.label}><div className={'metric-icon ' + s.tone}><Icon size={19} /></div><p>{s.label}</p><strong>{loading ? '—' : (s.value ?? 0).toLocaleString()}</strong><small>{s.note}</small></article>; })}
    </section>
    <section className="money-grid">
      <article className="money-card volume-card"><div><span className="money-icon"><Wallet size={18} /></span><p>Transaction volume</p><strong>{money(m?.transactionVolume || 0)}</strong><small>Total value of offers and deals recorded</small></div><ArrowUpRight size={20} /></article>
      <article className="money-card revenue-card"><div><span className="money-icon"><CircleDollarSign size={18} /></span><p>Platform revenue</p><strong>{money(m?.platformRevenue || 0)}</strong><small>Service fees on completed transactions</small></div><ArrowDownRight size={20} /></article>
    </section>
    <section className="overview-columns">
      <article className="content-card"><div className="card-heading"><div><h2>Recent transactions</h2><p>The latest activity across the marketplace</p></div><button className="text-btn" onClick={() => onNavigate('transactions')}>View all <span>→</span></button></div>
        {loading && <div className="empty-state">Loading activity…</div>}
        {!loading && !data?.recentTransactions?.length && <div className="empty-state">No transactions recorded yet.</div>}
        {data?.recentTransactions?.map((t: Row) => <div className="activity-row" key={t.id}><span className="activity-symbol"><CreditCard size={16} /></span><div className="activity-main"><b>{t.product?.crop || 'Marketplace transaction'}</b><small>{t.buyer?.name || 'Buyer'} with {t.farmer?.name || 'Farmer'}</small></div><div className="activity-end"><b>{money(t.totalAmount)}</b><Status value={t.status} /></div></div>)}
      </article>
      <article className="content-card"><div className="card-heading"><div><h2>New accounts</h2><p>Recently joined the community</p></div><button className="text-btn" onClick={() => onNavigate('users')}>View all <span>→</span></button></div>
        {data?.recentUsers?.map(u => <div className="person-row" key={u.id}><span className="person-avatar">{initials(u.name)}</span><div><b>{u.name}</b><small>{u.location || 'Location not provided'}</small></div><span className={'kyc-status ' + (u.kycStatus || '').toLowerCase()}>{u.kycStatus || 'UNVERIFIED'}</span></div>)}
        {!loading && !data?.recentUsers?.length && <div className="empty-state">No accounts yet.</div>}
      </article>
    </section>
    <section className="content-card listing-preview"><div className="card-heading"><div><h2>Latest produce listings</h2><p>Recently posted by farmers</p></div><button className="text-btn" onClick={() => onNavigate('listings')}>View all <span>→</span></button></div>
      <div className="table-scroll"><table><thead><tr><th>Produce</th><th>Farmer</th><th>Location</th><th>Price</th><th>Status</th></tr></thead><tbody>{data?.recentListings?.map((l: Row) => <tr key={l.id}><td><b>{l.crop}</b><small>{l.quantity} {l.unit}</small></td><td>{l.farmer?.name || '—'}</td><td>{l.location}</td><td>{money(l.price)}</td><td><Status value={l.status} /></td></tr>)}</tbody></table></div>
      {!loading && !data?.recentListings?.length && <div className="empty-state">No listings have been posted yet.</div>}
    </section>
  </div>;
}

function EditUserModal({ user, onClose, onSave }: { user: Row; onClose: () => void; onSave: (id: string, fields: Record<string, string>) => Promise<void> }) {
  const [form, setForm] = useState({
    name: user.name || '', location: user.location || '', phone: user.phone || '',
    email: user.email || '', username: user.username || '', accountType: user.accountType || 'BOTH', newPassword: '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm(f => ({ ...f, [k]: e.target.value }));
  async function submit(e: FormEvent) {
    e.preventDefault(); setBusy(true); setError('');
    const changes: Record<string, string> = {};
    (['name', 'location', 'phone', 'email', 'username', 'accountType'] as const).forEach(k => {
      if (form[k] !== (user[k] || (k === 'accountType' ? 'BOTH' : ''))) changes[k] = form[k];
    });
    if (form.newPassword) changes.newPassword = form.newPassword;
    if (!Object.keys(changes).length) { setError('You have not changed anything.'); setBusy(false); return; }
    try { await onSave(user.id, changes); }
    catch (err) { setError(err instanceof Error ? err.message : 'Unable to save.'); setBusy(false); }
  }
  return <div className="modal-back" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <form className="modal-card" onSubmit={submit} role="dialog" aria-modal="true" aria-label="Edit account">
      <div className="modal-head"><h2>Edit account</h2><button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><X size={17} /></button></div>
      <label>Full name<input value={form.name} onChange={set('name')} required /></label>
      <label>Location<input value={form.location} onChange={set('location')} required /></label>
      <div className="modal-row">
        <label>Phone<input value={form.phone} onChange={set('phone')} required /></label>
        <label>Account type<select value={form.accountType} onChange={set('accountType')}><option value="BOTH">Farmer + Buyer</option><option value="FARMER">Farmer</option><option value="BUYER">Buyer</option></select></label>
      </div>
      <div className="modal-row">
        <label>Email<input type="email" value={form.email} onChange={set('email')} /></label>
        <label>Username<input value={form.username} onChange={set('username')} /></label>
      </div>
      <label>Set a new password <small>(leave empty to keep the current one; signs them out everywhere)</small><input type="text" autoComplete="off" value={form.newPassword} onChange={set('newPassword')} placeholder="At least 8 characters" /></label>
      {error && <div className="form-error">{error}</div>}
      <div className="modal-actions"><button type="button" className="secondary-btn" onClick={onClose}>Cancel</button><button className="primary-btn" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div>
    </form>
  </div>;
}

function Status({ value }: { value?: string }) {
  const state = (value || 'unknown').toLowerCase().replace(/_/g, ' ');
  return <span className={'status status-' + state.replace(/\s/g, '-')}>{state}</span>;
}

function DataPage({ page, rows, query, setQuery, loading, onReview, onViewDocument, onUserAction, onRemoveListing, onMoney }: { onMoney: (kind: string, row: Row) => void; page: Page; rows: Row[]; query: string; setQuery: (v: string) => void; loading: boolean; onReview: (id: string, action: 'verify' | 'reject') => void; onViewDocument: (id: string) => void; onUserAction: (id: string, action: 'suspend' | 'reinstate') => void; onRemoveListing: (id: string) => void }) {
  const config: Record<Exclude<Page, 'overview'>, { search: string; columns: { label: string; render: (r: Row) => ReactNode }[] }> = {
    users: { search: 'Search by name, phone, email or location', columns: [
      { label: 'Account', render: r => <div className="table-person"><span className="person-avatar">{initials(r.name)}</span><span><b>{r.name}</b><small>{r.email || r.username || r.phone}</small></span></div> },
      { label: 'Phone', render: r => r.phone || '—' }, { label: 'Location', render: r => r.location || '—' },
      { label: 'Verification', render: r => <Status value={r.kycStatus} /> },
      { label: 'Role', render: r => <span className={r.isAdmin ? 'role-admin' : 'role-user'}>{r.isAdmin ? 'Administrator' : r.accountType === 'BUYER' ? 'Buyer' : r.accountType === 'BOTH' ? 'Farmer + Buyer' : 'Farmer'}</span> },
      { label: 'Joined', render: r => date(r.createdAt) },
      { label: 'Account control', render: r => r.isAdmin ? <span className="role-admin">Protected admin</span> : <div style={{ display: 'flex', gap: 6 }}><button className={r.kycStatus === 'VERIFIED' ? 'secondary-btn' : 'approve-btn'} style={r.kycStatus === 'VERIFIED' ? { height: 30 } : undefined} onClick={() => onMoney('toggle-verify', r)}>{r.kycStatus === 'VERIFIED' ? 'Unverify' : 'Verify'}</button><button className="secondary-btn" style={{ height: 30 }} onClick={() => onMoney('edit-user', r)}>Edit</button><button className={r.isSuspended ? 'approve-btn' : 'reject-btn'} onClick={() => onUserAction(r.id, r.isSuspended ? 'reinstate' : 'suspend')}>{r.isSuspended ? 'Reinstate' : 'Suspend'}</button><button className="reject-btn" onClick={() => onMoney('delete-user', r)}>Delete</button></div> },
    ] },
    listings: { search: 'Search produce, farmer or location', columns: [
      { label: 'Produce', render: r => <div><b>{r.crop}</b><small className="cell-sub">{r.quantity} {r.unit}</small></div> },
      { label: 'Farmer', render: r => r.farmer?.name || '—' }, { label: 'Location', render: r => r.location || '—' },
      { label: 'Price', render: r => money(r.price) }, { label: 'Status', render: r => <Status value={r.status} /> }, { label: 'Listed', render: r => date(r.createdAt) },
      { label: 'Moderation', render: r => r.status === 'AVAILABLE' ? <button className="reject-btn" onClick={() => onRemoveListing(r.id)}>Remove listing</button> : <span className="cell-sub">Not removable</span> },
    ] },
    machinery: { search: 'Search equipment, owner or location', columns: [
      { label: 'Equipment', render: r => <div><b>{r.name}</b><small className="cell-sub">{r.type}</small></div> },
      { label: 'Owner', render: r => r.owner?.name || '—' }, { label: 'Location', render: r => r.location || '—' },
      { label: 'Rental rate', render: r => money(r.rentalRate) + ' / ' + r.rateUnit }, { label: 'Availability', render: r => <Status value={r.availability} /> }, { label: 'Added', render: r => date(r.createdAt) },
    ] },
    verification: { search: 'Search by farmer name, phone or email', columns: [
      { label: 'Farmer', render: r => <div className="table-person"><span className="person-avatar">{initials(r.name)}</span><span><b>{r.name}</b><small>{r.phone}</small></span></div> },
      { label: 'Document', render: r => <div><button className="text-btn" disabled={!r.documentAvailable} onClick={() => onViewDocument(r.id)}>{r.documentAvailable ? 'View secure ID' : 'No document'}</button><small className="cell-sub">{r.kycIdType || 'ID document'}{r.kycNinLast4 ? ' ending ' + r.kycNinLast4 : ''}</small></div> },
      { label: 'Location', render: r => r.location || '—' },
      { label: 'Submitted', render: r => date(r.kycSubmittedAt) },
      { label: 'Review', render: r => <div style={{ display: "flex", gap: 6 }}><button className="approve-btn" disabled={!r.documentAvailable} onClick={() => onReview(r.id, 'verify')}>Approve</button><button className="reject-btn" onClick={() => onReview(r.id, 'reject')}>Reject</button></div> },
    ] },
    audit: { search: 'Search is not available for audit history', columns: [
      { label: 'Action', render: r => <b>{String(r.action || '').replace(/_/g, ' ')}</b> },
      { label: 'Administrator ID', render: r => r.adminId || '—' },
      { label: 'Entity', render: r => r.entity + ' / ' + String(r.entityId || '').slice(0, 8) },
      { label: 'Details', render: r => r.metadata ? JSON.stringify(r.metadata) : '—' },
      { label: 'Time', render: r => date(r.createdAt) + ' ' + new Date(r.createdAt).toLocaleTimeString('en-NG') },
    ] },
    payments: { search: 'Bank transfers to check appear first', columns: [
      { label: 'Reference', render: r => <div><b>{r.reference}</b><small className="cell-sub">{String(r.method).replace(/_/g, ' ').toLowerCase()}</small></div> },
      { label: 'Deal', render: r => <div><b>{r.crop || '—'}</b><small className="cell-sub">{r.buyerName || ''} {r.buyerPhone || ''}</small></div> },
      { label: 'Amount', render: r => money(r.amount) },
      { label: 'Paid from', render: r => <div>{r.senderName || '—'}{r.receiptUrl && <small className="cell-sub"><a href={r.receiptUrl} target="_blank" rel="noreferrer">View receipt</a></small>}</div> },
      { label: 'Status', render: r => <Status value={r.status} /> },
      { label: 'Date', render: r => date(r.createdAt) },
      { label: 'Action', render: r => r.status === 'PENDING_REVIEW'
        ? <div style={{ display: 'flex', gap: 6 }}><button className="approve-btn" onClick={() => onMoney('confirm', r)}>Money received</button><button className="reject-btn" onClick={() => onMoney('reject', r)}>Reject</button></div>
        : (r.status === 'NEEDS_REFUND' || r.status === 'AMOUNT_MISMATCH') ? <div style={{ display: 'flex', gap: 6 }}>{r.method !== 'BANK_TRANSFER' && <button className="approve-btn" onClick={() => onMoney('auto-refund', r)}>Refund to card</button>}<button className="reject-btn" onClick={() => onMoney('refunded', r)}>Mark refunded</button></div>
        : <span className="cell-sub">{r.note || '—'}</span> },
    ] },
    payouts: { search: 'Money AgriFlow still has to send is listed first', columns: [
      { label: 'Type', render: r => <b>{r.kind === 'REFUND' ? 'Refund to buyer' : 'Payout to farmer'}</b> },
      { label: 'Deal', render: r => <div><b>{r.crop}</b><small className="cell-sub">{r.id.slice(0, 8)}</small></div> },
      { label: 'Send', render: r => <b>{money(r.amount)}</b> },
      { label: 'To', render: r => r.kind === 'REFUND'
        ? <div><b>{r.buyer?.name}</b><small className="cell-sub">{r.buyer?.phone} (ask the buyer for bank details)</small></div>
        : r.farmer?.bankAccountNumber
          ? <div><b>{r.farmer.bankAccountName}</b><small className="cell-sub">{r.farmer.bankName} · {r.farmer.bankAccountNumber}</small></div>
          : <div><b>{r.farmer?.name}</b><small className="cell-sub">No bank details yet · {r.farmer?.phone}</small></div> },
      { label: 'Fee kept', render: r => r.kind === 'REFUND' ? '—' : money(r.serviceFee) },
      { label: 'Status', render: r => <Status value={r.settlementStatus} /> },
      { label: 'Action', render: r => ['PAYOUT_PENDING', 'PAYOUT_FAILED', 'REFUND_PENDING'].includes(r.settlementStatus)
        ? <div><div style={{ display: 'flex', gap: 6 }}>{r.canAuto && <button className="approve-btn" onClick={() => onMoney('auto-send', r)}>Send automatically</button>}<button className="reject-btn" onClick={() => onMoney('settle', r)}>Mark as sent</button></div>{r.settlementNote && <small className="cell-sub">{r.settlementNote}</small>}</div>
        : r.settlementStatus === 'PAYOUT_PROCESSING'
          ? <div><div style={{ display: 'flex', gap: 6 }}><button className="approve-btn" onClick={() => onMoney('check-send', r)}>Check status</button><button className="reject-btn" onClick={() => onMoney('settle', r)}>Mark as sent</button></div><small className="cell-sub">{r.settlementNote || 'Sending…'}</small></div>
          : <span className="cell-sub">{r.settlementReference || '—'}</span> },
    ] },
    disputes: { search: 'Reported problems on paid deals', columns: [
      { label: 'Deal', render: r => <div><b>{r.crop}</b><small className="cell-sub">{money(r.amount)}</small></div> },
      { label: 'Buyer', render: r => <div><b>{r.buyer?.name}</b><small className="cell-sub">{r.buyer?.phone}</small></div> },
      { label: 'Farmer', render: r => <div><b>{r.farmer?.name}</b><small className="cell-sub">{r.farmer?.phone}</small></div> },
      { label: 'Problem reported', render: r => <div>{r.disputeReason || '—'}{(r.disputeImages || []).length > 0 && <small className="cell-sub">{(r.disputeImages as string[]).map((u, i) => <a key={u} href={u} target="_blank" rel="noreferrer" style={{ marginRight: 8 }}>Photo {i + 1}</a>)}</small>}</div> },
      { label: 'Status', render: r => <Status value={r.disputeStatus} /> },
      { label: 'Decision', render: r => r.disputeStatus === 'OPEN'
        ? <div style={{ display: 'flex', gap: 6 }}><button className="approve-btn" onClick={() => onMoney('release', r)}>Pay farmer</button><button className="reject-btn" onClick={() => onMoney('refund', r)}>Refund buyer</button></div>
        : <span className="cell-sub">{r.disputeNote || '—'}</span> },
    ] },
    bookings: { search: 'Machinery rental requests', columns: [
      { label: 'Equipment', render: r => <div><b>{r.equipmentName || '—'}</b><small className="cell-sub">{r.units} unit(s)</small></div> },
      { label: 'Renter', render: r => <div><b>{r.renter?.name || '—'}</b><small className="cell-sub">{r.renter?.phone}</small></div> },
      { label: 'Owner', render: r => <div><b>{r.owner?.name || '—'}</b><small className="cell-sub">{r.owner?.phone}</small></div> },
      { label: 'Dates', render: r => date(r.startDate) + ' – ' + date(r.endDate) },
      { label: 'Total', render: r => money(r.totalAmount) },
      { label: 'Status', render: r => <Status value={r.status} /> },
    ] },
    support: { search: 'Messages from users', columns: [
      { label: 'From', render: r => <div><b>{r.name}</b><small className="cell-sub">{r.contact}</small></div> },
      { label: 'Subject', render: r => <b>{r.subject}</b> },
      { label: 'Message', render: r => <span style={{ whiteSpace: 'pre-wrap' }}>{r.message}</span> },
      { label: 'Status', render: r => <Status value={r.status} /> },
      { label: 'Date', render: r => date(r.createdAt) },
      { label: 'Action', render: r => r.status === 'OPEN' ? <button className="approve-btn" onClick={() => onMoney('resolve-support', r)}>Reply &amp; resolve</button> : <span className="cell-sub">{r.adminNote || 'Resolved'}</span> },
    ] },
    transactions: { search: 'Search crop, buyer, farmer or status', columns: [
      { label: 'Produce', render: r => <div><b>{r.product?.crop || '—'}</b><small className="cell-sub">{r.id.slice(0, 8)}</small></div> },
      { label: 'Buyer', render: r => r.buyer?.name || '—' }, { label: 'Farmer', render: r => r.farmer?.name || '—' },
      { label: 'Amount', render: r => money(r.totalAmount) }, { label: 'Service fee', render: r => money(r.serviceFee) },
      { label: 'Status', render: r => <Status value={r.status} /> }, { label: 'Date', render: r => date(r.createdAt) },
    ] },
  };
  if (page === 'overview') return null;
  const cfg = config[page];
  return <section className="content-card data-card">
    <div className="data-toolbar"><div className="search-field"><Search size={17} /><input value={query} onChange={e => setQuery(e.target.value)} placeholder={cfg.search} /></div><span className="result-count">{rows.length} records</span></div>
    <div className="table-scroll"><table><thead><tr>{cfg.columns.map(c => <th key={c.label}>{c.label}</th>)}</tr></thead><tbody>
      {rows.map((r, i) => <tr key={r.id || i}>{cfg.columns.map(c => <td key={c.label}>{c.render(r)}</td>)}</tr>)}
    </tbody></table></div>
    {loading && <div className="empty-state">Loading records…</div>}
    {!loading && !rows.length && <div className="empty-state">No matching records found.</div>}
    <div className="table-note">Showing the latest {rows.length} records. Search filters are applied across the platform data.</div>
  </section>;
}

export default App;
