import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from './supabaseClient';
import {
  LayoutDashboard, Users, UserPlus, Settings, Armchair, Clock,
  Lock, Wallet, LogOut, CheckCircle, MessageCircle, Trash2,
  CreditCard, QrCode, Search, Phone, ShieldAlert, Sparkles, UserCheck
} from 'lucide-react';

const DAY_MS = 86400000;
const formatINR = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
const calcDays = (exp) => Math.ceil((exp - Date.now()) / DAY_MS);

export default function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);

  // Auth states
  const [authMode, setAuthMode] = useState('login'); // 'login' | 'signup'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authError, setAuthError] = useState('');

  // Library & Data states
  const [lib, setLib] = useState(null);
  const [students, setStudents] = useState([]);
  const [trialsEnq, setTrialsEnq] = useState([]);
  const [expenses, setExpenses] = useState([]);

  // Navigation & Role
  const [tab, setTab] = useState('dash'); // 'dash' | 'list' | 'add' | 'acc' | 'sub' | 'pay' | 'setup'
  const [subTab, setSubTab] = useState('');
  const [role, setRole] = useState('admin'); // 'admin' | 'mgr'
  const [mgrName, setMgrName] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState(null);
  const [payViewMode, setPayViewMode] = useState('pay'); // 'pay' | 'receipt' | 'idcard'

  // Filters
  const [searchQ, setSearchQ] = useState('');
  const [filterType, setFilterType] = useState('all');

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      if (session) fetchAllData(session.user.id);
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (session) fetchAllData(session.user.id);
      else {
        setLib(null);
        setStudents([]);
        setLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const fetchAllData = async (userId) => {
    setLoading(true);
    const { data: libData } = await supabase
      .from('libraries')
      .select('*')
      .eq('owner_id', userId)
      .maybeSingle();

    if (!libData) {
      setLib(null);
      setTab('setup');
      setLoading(false);
      return;
    }

    setLib(libData);
    const [stRes, teRes, exRes] = await Promise.all([
      supabase.from('students').select('*').eq('library_id', libData.id),
      supabase.from('trials_enquiries').select('*').eq('library_id', libData.id),
      supabase.from('expenses').select('*').eq('library_id', libData.id),
    ]);

    setStudents(stRes.data || []);
    setTrialsEnq(teRes.data || []);
    setExpenses(exRes.data || []);
    setTab(role === 'mgr' ? 'list' : 'dash');
    setLoading(false);
  };

  const handleAuth = async (e) => {
    e.preventDefault();
    setAuthError('');
    if (authMode === 'login') {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setAuthError(error.message);
    } else {
      const { error } = await supabase.auth.signUp({ email, password });
      if (error) setAuthError(error.message);
      else setAuthError('Account created! Please check email or login directly if auto-confirmed.');
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setRole('admin');
    setMgrName('');
  };

  // Image compressor helper
  const compressImage = (file, maxDim = 400, quality = 0.7) => {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = img.width * scale;
          canvas.height = img.height * scale;
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  };

  // Seat conflict logic
  const getSeatOccupant = (shiftName, seatNum) => {
    const isConflictShift = (s1, s2) => s1 === s2 || /^Full/.test(s1) || /^Full/.test(s2);
    const st = students.find(s => String(s.seat) === String(seatNum) && isConflictShift(s.s, shiftName));
    if (st) return { ...st, kind: 'student' };
    const tr = trialsEnq.find(t => t.type === 'trial' && t.end_date >= Date.now() && String(t.seat) === String(seatNum) && isConflictShift(t.s, shiftName));
    if (tr) return { ...tr, kind: 'trial' };
    const en = trialsEnq.find(t => t.type === 'enquiry' && String(t.seat) === String(seatNum) && isConflictShift(t.s, shiftName));
    if (en) return { ...en, kind: 'enquiry' };
    return null;
  };

  // Dashboard Metrics
  const stats = useMemo(() => {
    const now = new Date();
    const m = now.getMonth(), y = now.getFullYear();
    let active = 0, expired = 0, unpaid = 0, collected = 0, expected = 0, tempCount = 0;

    students.forEach(s => {
      const d = calcDays(s.exp);
      expected += Number(s.fee || 0);
      if (s.st === 'temp') {
        unpaid += Number(s.fee || 0);
        tempCount++;
      } else if (d < 0) {
        expired++;
        unpaid += Number(s.fee || 0);
      } else {
        active++;
      }
      (s.paid || []).forEach(p => {
        const pd = new Date(p.d);
        if (pd.getMonth() === m && pd.getFullYear() === y) collected += Number(p.amt || 0);
      });
    });

    const activeTrials = trialsEnq.filter(t => t.type === 'trial' && t.end_date >= Date.now()).length;
    const totalEnq = trialsEnq.filter(t => t.type === 'enquiry').length;

    return { active, expired, unpaid, collected, expected, tempCount, activeTrials, totalEnq };
  }, [students, trialsEnq]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-center">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-3"></div>
          <p className="text-slate-600 font-medium">Loading Library Manager...</p>
        </div>
      </div>
    );
  }

  // LOGIN / SIGNUP SCREEN
  if (!session) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-blue-600 to-indigo-800">
        <div className="bg-white w-full max-w-md rounded-3xl p-6 shadow-xl">
          <div className="text-center mb-6">
            <div className="w-14 h-14 bg-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mx-auto mb-3 text-2xl font-bold">📚</div>
            <h1 className="text-2xl font-bold text-slate-900">Library Manager SaaS</h1>
            <p className="text-sm text-slate-500 mt-1">Manage seats, fees, WhatsApp receipts & ID cards</p>
          </div>

          <div className="flex bg-slate-100 p-1 rounded-xl mb-5">
            <button
              onClick={() => setAuthMode('login')}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold transition ${authMode === 'login' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}
            >
              Owner Login
            </button>
            <button
              onClick={() => setAuthMode('signup')}
              className={`flex-1 py-2 rounded-lg text-sm font-semibold transition ${authMode === 'signup' ? 'bg-white text-blue-600 shadow-sm' : 'text-slate-600'}`}
            >
              New Library Signup
            </button>
          </div>

          {authError && (
            <div className="bg-red-50 text-red-700 text-xs p-3 rounded-xl mb-4 border border-red-200">
              {authError}
            </div>
          )}

          <form onSubmit={handleAuth} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Email Address</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@library.com"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">Password</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 focus:outline-none focus:border-blue-600"
              />
            </div>
            <button
              type="submit"
              className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-3.5 rounded-xl shadow-md transition"
            >
              {authMode === 'login' ? 'Login to Dashboard' : 'Start 15-Day Free Trial'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // SUBSCRIPTION EXPIRED LOCK SCREEN
  const subDaysLeft = lib ? Math.ceil((lib.sub_expiry - Date.now()) / DAY_MS) : 15;
  if (lib && subDaysLeft < 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 bg-slate-900">
        <div className="bg-white w-full max-w-md rounded-3xl p-6 text-center shadow-2xl">
          <div className="w-16 h-16 bg-red-100 text-red-600 rounded-full flex items-center justify-center mx-auto mb-4">
            <ShieldAlert size={32} />
          </div>
          <h2 className="text-2xl font-bold text-slate-900">Subscription Expired</h2>
          <p className="text-sm text-slate-600 mt-2">
            Your subscription for <strong>{lib.name}</strong> expired {-subDaysLeft} days ago. Please contact support to renew your plan.
          </p>
          <div className="mt-6 space-y-3">
            <a
              href={`https://wa.me/919876543210?text=${encodeURIComponent(`Hello, I want to renew my Library Manager subscription for ${lib.name} (ID: ${lib.id})`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="block w-full bg-green-600 text-white font-bold py-3.5 rounded-xl"
            >
              Renew via WhatsApp
            </a>
            <button onClick={handleLogout} className="w-full py-3 text-slate-500 text-sm font-semibold">
              Logout
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 pb-24">
      {/* HEADER */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20 px-4 py-3">
        <div className="max-w-xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            {lib?.logo_url ? (
              <img src={lib.logo_url} alt="Logo" className="w-9 h-9 rounded-full object-cover border" />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">📚</div>
            )}
            <div>
              <h1 className="font-bold text-base text-slate-900 leading-tight">
                {lib ? lib.name : 'Library Setup'} {role === 'mgr' && <span className="text-xs text-amber-600">({mgrName})</span>}
              </h1>
              <p className="text-xs text-slate-500">
                {new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' })}
              </p>
            </div>
          </div>
          <button onClick={handleLogout} className="p-2 text-slate-400 hover:text-red-600" title="Logout">
            <LogOut size={20} />
          </button>
        </div>
      </header>

      {/* MAIN CONTENT */}
      <main className="max-w-xl mx-auto p-3.5">
        {tab === 'setup' && (
          <SetupView
            lib={lib}
            userId={session.user.id}
            compressImage={compressImage}
            onSaved={() => fetchAllData(session.user.id)}
          />
        )}

        {tab === 'dash' && role === 'admin' && lib && (
          <DashboardView
            stats={stats}
            onFilter={(f) => { setFilterType(f); setSearchQ(''); setTab('list'); }}
            onSub={(s) => { setSubTab(s); setTab('sub'); }}
            onAdd={() => setTab('add')}
            onSetup={() => setTab('setup')}
          />
        )}

        {tab === 'list' && lib && (
          <StudentListView
            students={students}
            lib={lib}
            searchQ={searchQ}
            setSearchQ={setSearchQ}
            filterType={filterType}
            setFilterType={setFilterType}
            onRefresh={() => fetchAllData(session.user.id)}
            onAction={(id, mode) => {
              setSelectedStudentId(id);
              setPayViewMode(mode);
              setTab('pay');
            }}
          />
        )}

        {tab === 'add' && lib && (
          <AddStudentView
            lib={lib}
            getSeatOccupant={getSeatOccupant}
            compressImage={compressImage}
            onAdded={(newId) => {
              fetchAllData(session.user.id);
              setSelectedStudentId(newId);
              setPayViewMode('pay');
              setTab('pay');
            }}
          />
        )}

        {tab === 'pay' && lib && (
          <PaymentReceiptIdView
            student={students.find(s => s.id === selectedStudentId)}
            lib={lib}
            mode={payViewMode}
            onUpdated={() => fetchAllData(session.user.id)}
            onBack={() => setTab('list')}
          />
        )}

        {tab === 'acc' && lib && (
          <AccountView
            lib={lib}
            role={role}
            mgrName={mgrName}
            subDaysLeft={subDaysLeft}
            enqCount={trialsEnq.filter(t => t.type === 'enquiry').length}
            onOpenSetup={() => setTab('setup')}
            onSub={(s) => { setSubTab(s); setTab('sub'); }}
            onSwitchAdmin={(mob) => {
              if (mob === lib.mobile) {
                setRole('admin');
                setMgrName('');
                setTab('dash');
              } else {
                alert('Invalid Library Mobile Number');
              }
            }}
          />
        )}

        {tab === 'sub' && lib && (
          <SubPagesView
            subTab={subTab}
            lib={lib}
            students={students}
            trialsEnq={trialsEnq}
            expenses={expenses}
            getSeatOccupant={getSeatOccupant}
            onBack={() => setTab('acc')}
            onRefresh={() => fetchAllData(session.user.id)}
            onEnterMgr={(name) => { setRole('mgr'); setMgrName(name); setTab('list'); }}
            onOpenPay={(id, mode) => { setSelectedStudentId(id); setPayViewMode(mode); setTab('pay'); }}
          />
        )}
      </main>

      {/* BOTTOM NAVIGATION */}
      {tab !== 'setup' && lib && (
        <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-slate-200 flex z-20">
          {role === 'admin' && (
            <button
              onClick={() => setTab('dash')}
              className={`flex-1 py-2.5 flex flex-col items-center text-xs font-semibold ${tab === 'dash' ? 'text-blue-600' : 'text-slate-500'}`}
            >
              <LayoutDashboard size={20} className="mb-1" />
              Dashboard
            </button>
          )}
          <button
            onClick={() => setTab('list')}
            className={`flex-1 py-2.5 flex flex-col items-center text-xs font-semibold ${tab === 'list' ? 'text-blue-600' : 'text-slate-500'}`}
          >
            <Users size={20} className="mb-1" />
            Students
          </button>
          <button
            onClick={() => setTab('add')}
            className={`flex-1 py-2.5 flex flex-col items-center text-xs font-semibold ${tab === 'add' ? 'text-blue-600' : 'text-slate-500'}`}
          >
            <UserPlus size={20} className="mb-1" />
            Add
          </button>
          <button
            onClick={() => setTab('acc')}
            className={`flex-1 py-2.5 flex flex-col items-center text-xs font-semibold ${tab === 'acc' || tab === 'sub' ? 'text-blue-600' : 'text-slate-500'}`}
          >
            <Settings size={20} className="mb-1" />
            Account
          </button>
        </nav>
      )}
    </div>
  );
}

/* ---------------- DASHBOARD VIEW ---------------- */
function DashboardView({ stats, onFilter, onSub, onAdd, onSetup }) {
  return (
    <div className="space-y-3">
      <div className="bg-amber-100 border border-amber-200 rounded-2xl p-4 text-amber-950">
        <span className="text-xs font-semibold text-amber-800 uppercase tracking-wider">Expected Earnings This Month</span>
        <div className="text-3xl font-extrabold mt-1">{formatINR(stats.expected)}</div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div onClick={() => onFilter('all')} className="bg-white p-4 rounded-2xl border border-slate-200 cursor-pointer active:scale-95 transition">
          <span className="text-xs text-slate-500 font-medium">Total Students ›</span>
          <div className="text-2xl font-bold mt-1">{stats.active + stats.expired + stats.tempCount}</div>
        </div>
        <div onClick={() => onFilter('act')} className="bg-white p-4 rounded-2xl border border-slate-200 cursor-pointer active:scale-95 transition">
          <span className="text-xs text-slate-500 font-medium">Active ›</span>
          <div className="text-2xl font-bold text-green-600 mt-1">{stats.active}</div>
        </div>
        <div onClick={() => onFilter('exp')} className="bg-white p-4 rounded-2xl border border-slate-200 cursor-pointer active:scale-95 transition">
          <span className="text-xs text-slate-500 font-medium">Expired ›</span>
          <div className="text-2xl font-bold text-red-600 mt-1">{stats.expired}</div>
        </div>
        <div onClick={() => onFilter('unp')} className="bg-white p-4 rounded-2xl border border-slate-200 cursor-pointer active:scale-95 transition">
          <span className="text-xs text-slate-500 font-medium">Unpaid Fees ›</span>
          <div className="text-2xl font-bold text-slate-900 mt-1">{formatINR(stats.unpaid)}</div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div onClick={() => onSub('trial')} className="bg-white p-4 rounded-2xl border border-slate-200 cursor-pointer active:scale-95 transition">
          <span className="text-xs text-slate-500 font-medium">On Trial ›</span>
          <div className="text-2xl font-bold text-blue-600 mt-1">{stats.activeTrials}</div>
        </div>
        <div onClick={() => onSub('enq')} className="bg-white p-4 rounded-2xl border border-slate-200 cursor-pointer active:scale-95 transition">
          <span className="text-xs text-slate-500 font-medium">Enquiries ›</span>
          <div className="text-2xl font-bold text-purple-600 mt-1">{stats.totalEnq}</div>
        </div>
      </div>

      <div onClick={() => onFilter('temp')} className="bg-white p-4 rounded-2xl border border-slate-200 cursor-pointer flex justify-between items-center">
        <div>
          <span className="text-xs text-slate-500 font-medium">Temporary Admission (Payment Pending) ›</span>
          <div className="text-xl font-bold text-amber-600 mt-0.5">{stats.tempCount}</div>
        </div>
      </div>

      <div className="bg-white p-4 rounded-2xl border border-slate-200">
        <span className="text-xs text-slate-500 font-medium">Collected This Month</span>
        <div className="text-2xl font-bold text-green-600 mt-1">{formatINR(stats.collected)}</div>
      </div>

      <button onClick={onAdd} className="w-full bg-blue-600 text-white font-bold py-3.5 rounded-2xl shadow-sm">
        + Add New Student
      </button>
      <button onClick={onSetup} className="w-full bg-slate-600 text-white font-semibold py-3 rounded-2xl">
        ⚙ Library Details & QR
      </button>
    </div>
  );
}

/* ---------------- STUDENT LIST VIEW ---------------- */
function StudentListView({ students, lib, searchQ, setSearchQ, filterType, setFilterType, onRefresh, onAction }) {
  const [expandedId, setExpandedId] = useState(null);
  const [confirmDelId, setConfirmDelId] = useState(null);

  const filtered = useMemo(() => {
    return students
      .slice()
      .sort((a, b) => a.exp - b.exp)
      .filter((s) => {
        const d = calcDays(s.exp);
        const q = searchQ.toLowerCase();
        if (q && !(s.n + s.p + (s.a || '') + (s.sid || '')).toLowerCase().includes(q)) return false;
        if (filterType === 'exp' && (d >= 0 || s.st === 'temp')) return false;
        if (filterType === 'act' && (d < 0 || s.st === 'temp')) return false;
        if (filterType === 'soon' && (d < 0 || d > 7 || s.st === 'temp')) return false;
        if (filterType === 'temp' && s.st !== 'temp') return false;
        if (filterType === 'unp' && !(s.st === 'temp' || d < 0)) return false;
        return true;
      });
  }, [students, searchQ, filterType]);

  const handleRenewFee = async (s) => {
    const base = Math.max(s.exp, Date.now());
    const newExp = base + 30 * DAY_MS;
    const newPaid = [...(s.paid || []), { d: Date.now(), amt: s.fee, mode: 'Cash' }];
    await supabase.from('students').update({ exp: newExp, paid: newPaid }).eq('id', s.id);
    onRefresh();
  };

  const handleDelete = async (id) => {
    if (confirmDelId !== id) {
      setConfirmDelId(id);
      setTimeout(() => setConfirmDelId(null), 3000);
      return;
    }
    await supabase.from('students').delete().eq('id', id);
    setConfirmDelId(null);
    onRefresh();
  };

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
        <input
          value={searchQ}
          onChange={(e) => setSearchQ(e.target.value)}
          placeholder="Search by name, phone, ID..."
          className="w-full pl-10 pr-4 py-3 rounded-2xl border border-slate-200 bg-white text-sm"
        />
      </div>

      <select
        value={filterType}
        onChange={(e) => setFilterType(e.target.value)}
        className="w-full p-3 rounded-2xl border border-slate-200 bg-white text-sm font-medium"
      >
        <option value="all">All Students ({students.length})</option>
        <option value="exp">Expired</option>
        <option value="soon">Expiring Soon (7 days)</option>
        <option value="act">Active</option>
        <option value="temp">Temporary (Payment Pending)</option>
        <option value="unp">Unpaid (Expired + Temporary)</option>
      </select>

      {filtered.length === 0 ? (
        <div className="bg-white p-6 rounded-2xl border border-slate-200 text-center text-slate-500 text-sm">
          No students found matching your filter.
        </div>
      ) : (
        filtered.map((s) => {
          const d = calcDays(s.exp);
          const waMsg = encodeURIComponent(
            `Hello ${s.n}, your library fee of ${formatINR(s.fee)} ${
              d < 0 ? 'is overdue' : 'will be due on ' + new Date(s.exp).toLocaleDateString('en-IN')
            }. Please pay your fee at your earliest convenience. - ${lib.name}`
          );

          return (
            <div key={s.id} className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <div className="flex justify-between items-start gap-2">
                <div className="flex gap-3">
                  {s.ph ? (
                    <img src={s.ph} alt="" className="w-11 h-11 rounded-full object-cover border" />
                  ) : (
                    <div className="w-11 h-11 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
                      {s.n.charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 className="font-bold text-slate-900">{s.n}</h3>
                    <p className="text-xs text-slate-500">
                      ID {s.sid || '-'} · Seat {s.seat || '-'} · {s.s}
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5 flex items-center gap-1">
                      <Phone size={12} /> {s.p}
                    </p>
                  </div>
                </div>

                <div className="text-right">
                  {s.st === 'temp' ? (
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                      Temp · Pending
                    </span>
                  ) : d < 0 ? (
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-red-100 text-red-800">
                      Expired {-d}d
                    </span>
                  ) : d <= 7 ? (
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800">
                      {d}d left
                    </span>
                  ) : (
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-green-100 text-green-800">
                      Active · {d}d
                    </span>
                  )}
                  <div className="font-bold text-base mt-1">{formatINR(s.fee)}</div>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-slate-100">
                {s.st === 'temp' ? (
                  <button
                    onClick={() => onAction(s.id, 'pay')}
                    className="px-3 py-1.5 rounded-xl bg-green-600 text-white text-xs font-semibold"
                  >
                    Confirm Payment
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => handleRenewFee(s)}
                      className="px-3 py-1.5 rounded-xl bg-green-600 text-white text-xs font-semibold"
                    >
                      Fee Paid ✓
                    </button>
                    <button
                      onClick={() => onAction(s.id, 'receipt')}
                      className="px-3 py-1.5 rounded-xl bg-blue-600 text-white text-xs font-semibold"
                    >
                      Receipt
                    </button>
                  </>
                )}

                <a
                  href={`https://wa.me/91${s.p}?text=${waMsg}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                >
                  <MessageCircle size={13} /> WhatsApp
                </a>

                <button
                  onClick={() => onAction(s.id, 'idcard')}
                  className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-semibold"
                >
                  ID Card
                </button>

                <button
                  onClick={() => setExpandedId(expandedId === s.id ? null : s.id)}
                  className="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                >
                  {expandedId === s.id ? 'Hide' : 'Details'}
                </button>

                <button
                  onClick={() => handleDelete(s.id)}
                  className="px-3 py-1.5 rounded-xl border border-red-200 text-red-600 text-xs font-semibold"
                >
                  {confirmDelId === s.id ? 'Confirm?' : 'Delete'}
                </button>
              </div>

              {expandedId === s.id && (
                <div className="mt-3 p-3 bg-slate-50 rounded-xl text-xs text-slate-600 space-y-1">
                  <p><strong>Address:</strong> {s.a || '-'}</p>
                  <p><strong>Parent:</strong> {s.par || '-'} ({s.parp || '-'})</p>
                  <p><strong>DOB:</strong> {s.dob || '-'}</p>
                  <p><strong>ID Proof:</strong> {s.idt || '-'}</p>
                  <p><strong>Locker:</strong> {s.lk || '-'}</p>
                  <p><strong>Valid Till:</strong> {new Date(s.exp).toLocaleDateString('en-IN')}</p>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}

/* ---------------- ADD STUDENT VIEW ---------------- */
function AddStudentView({ lib, getSeatOccupant, compressImage, onAdded }) {
  const shifts = lib.shifts || [];
  const [form, setForm] = useState({
    n: '', p: '', a: '',
    s: shifts[0]?.n || 'Full-day 12 hours',
    seat: '',
    fee: shifts[0]?.f || 1200,
    jd: new Date().toISOString().slice(0, 10),
    par: '', parp: '', dob: '', idt: 'Aadhaar',
    ph: '', idf: '', idb: ''
  });
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const handleShiftChange = (val) => {
    const found = shifts.find(x => x.n === val);
    setForm({ ...form, s: val, fee: found ? found.f : form.fee });
  };

  const handleFile = async (e, key) => {
    const file = e.target.files[0];
    if (!file) return;
    const dataUrl = await compressImage(file, key === 'ph' ? 240 : 600, 0.65);
    setForm({ ...form, [key]: dataUrl });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErr('');
    if (!form.n.trim() || form.p.length !== 10 || !form.fee) {
      setErr('Please enter valid Name, 10-digit WhatsApp number, and Fee.');
      return;
    }
    if (form.seat && getSeatOccupant(form.s, form.seat)) {
      setErr(`Seat ${form.seat} is already occupied in ${form.s} shift!`);
      return;
    }

    setSaving(true);
    const nextSeq = (lib.seq || 0) + 1;
    const sid = `${lib.prefix || 'LIB'}-${String(nextSeq).padStart(4, '0')}`;
    const startTs = form.jd ? new Date(form.jd).getTime() : Date.now();
    const newId = Date.now();

    const { error } = await supabase.from('students').insert([{
      id: newId,
      library_id: lib.id,
      sid,
      st: 'temp',
      n: form.n.trim(),
      p: form.p.trim(),
      a: form.a,
      s: form.s,
      seat: form.seat,
      fee: Number(form.fee),
      exp: startTs + 30 * DAY_MS,
      paid: [],
      par: form.par,
      parp: form.parp,
      dob: form.dob,
      idt: form.idt,
      ph: form.ph,
      idf: form.idf,
      idb: form.idb
    }]);

    if (error) {
      setErr(error.message);
      setSaving(false);
      return;
    }

    await supabase.from('libraries').update({ seq: nextSeq }).eq('id', lib.id);
    setSaving(false);
    onAdded(newId);
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
      <h2 className="font-bold text-lg">New Student Admission</h2>
      {err && <div className="p-3 bg-red-50 text-red-700 text-xs rounded-xl border border-red-200">{err}</div>}

      <div>
        <label className="text-xs text-slate-500">Student Name *</label>
        <input required value={form.n} onChange={e => setForm({ ...form, n: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">WhatsApp Number (10 digits) *</label>
        <input required type="tel" maxLength={10} value={form.p} onChange={e => setForm({ ...form, p: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">Address</label>
        <input value={form.a} onChange={e => setForm({ ...form, a: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-slate-500">Shift</label>
          <select value={form.s} onChange={e => handleShiftChange(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 mt-1 bg-white">
            {shifts.map(x => <option key={x.n} value={x.n}>{x.n}</option>)}
          </select>
        </div>
        <div>
          <label className="text-xs text-slate-500">Seat No</label>
          <input type="number" value={form.seat} onChange={e => setForm({ ...form, seat: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-slate-500">Monthly Fee (₹) *</label>
          <input required type="number" value={form.fee} onChange={e => setForm({ ...form, fee: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
        </div>
        <div>
          <label className="text-xs text-slate-500">Joining Date</label>
          <input type="date" value={form.jd} onChange={e => setForm({ ...form, jd: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
        </div>
      </div>

      <div>
        <label className="text-xs text-slate-500">Student Photo</label>
        <input type="file" accept="image/*" onChange={e => handleFile(e, 'ph')} className="w-full text-xs mt-1" />
        {form.ph && <img src={form.ph} alt="Preview" className="h-24 rounded-xl mt-2 border" />}
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-slate-500">Parent Name</label>
          <input value={form.par} onChange={e => setForm({ ...form, par: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
        </div>
        <div>
          <label className="text-xs text-slate-500">Parent Mobile</label>
          <input type="tel" maxLength={10} value={form.parp} onChange={e => setForm({ ...form, parp: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-xs text-slate-500">Date of Birth</label>
          <input type="date" value={form.dob} onChange={e => setForm({ ...form, dob: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
        </div>
        <div>
          <label className="text-xs text-slate-500">ID Type</label>
          <select value={form.idt} onChange={e => setForm({ ...form, idt: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1 bg-white">
            <option>Aadhaar</option>
            <option>Voter ID</option>
            <option>Driving Licence</option>
            <option>College / School ID</option>
          </select>
        </div>
      </div>

      <button disabled={saving} type="submit" className="w-full bg-blue-600 text-white font-bold py-3.5 rounded-xl">
        {saving ? 'Saving...' : 'Save Admission'}
      </button>
    </form>
  );
}

/* ---------------- PAYMENT / RECEIPT / ID CARD VIEW ---------------- */
function PaymentReceiptIdView({ student, lib, mode, onUpdated, onBack }) {
  const [idCardDataUrl, setIdCardDataUrl] = useState('');

  useEffect(() => {
    if (student && mode === 'idcard') {
      generateIdCard();
    }
  }, [student, mode]);

  if (!student) return null;

  const confirmPayment = async (payMode) => {
    const newPaid = [...(student.paid || []), { d: Date.now(), amt: student.fee, mode: payMode }];
    await supabase
      .from('students')
      .update({ st: 'ok', exp: Date.now() + 30 * DAY_MS, paid: newPaid })
      .eq('id', student.id);
    onUpdated();
  };

  const generateIdCard = () => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 380;
    const x = c.getContext('2d');

    const drawCard = (stuImg, logoImg) => {
      const bg = x.createLinearGradient(0, 0, 600, 380);
      bg.addColorStop(0, '#eef2ff');
      bg.addColorStop(1, '#fdf2f8');
      x.fillStyle = bg;
      x.fillRect(0, 0, 600, 380);

      const gr = x.createLinearGradient(0, 0, 600, 0);
      gr.addColorStop(0, '#7c3aed');
      gr.addColorStop(1, '#ec4899');
      x.fillStyle = gr;
      x.fillRect(0, 0, 600, 96);

      if (logoImg) {
        x.fillStyle = '#fff';
        x.beginPath();
        x.arc(52, 48, 36, 0, Math.PI * 2);
        x.fill();
        const lr = Math.min(56 / logoImg.width, 56 / logoImg.height);
        x.drawImage(logoImg, 52 - (logoImg.width * lr) / 2, 48 - (logoImg.height * lr) / 2, logoImg.width * lr, logoImg.height * lr);
      }

      x.fillStyle = '#fff';
      x.textAlign = 'center';
      x.font = 'bold 23px sans-serif';
      x.fillText(lib.name.slice(0, 32), logoImg ? 330 : 300, 44);
      x.font = '14px sans-serif';
      x.fillText((lib.address || '').slice(0, 65), logoImg ? 330 : 300, 72);

      x.fillStyle = '#7c3aed';
      x.fillRect(26, 108, 156, 186);
      x.fillStyle = '#c7d2fe';
      x.fillRect(30, 112, 148, 178);

      if (stuImg) {
        const r = Math.max(148 / stuImg.width, 178 / stuImg.height);
        const w = stuImg.width * r, h = stuImg.height * r;
        x.save();
        x.beginPath();
        x.rect(30, 112, 148, 178);
        x.clip();
        x.drawImage(stuImg, 30 + (148 - w) / 2, 112 + (178 - h) / 2, w, h);
        x.restore();
      } else {
        x.fillStyle = '#6366f1';
        x.font = 'bold 68px sans-serif';
        x.fillText(student.n.charAt(0).toUpperCase(), 104, 222);
      }

      x.textAlign = 'left';
      const fields = [
        ['Name', student.n],
        ['Student ID', student.sid || '-'],
        ['Shift', student.s],
        ['Seat', student.seat || '-'],
        ['Mobile', student.p]
      ];
      fields.forEach((f, i) => {
        x.fillStyle = '#7c3aed';
        x.font = '13px sans-serif';
        x.fillText(f[0], 205, 130 + i * 37);
        x.fillStyle = '#0f172a';
        x.font = 'bold 19px sans-serif';
        x.fillText(String(f[1]).slice(0, 26), 205, 151 + i * 37);
      });

      const fg = x.createLinearGradient(0, 0, 600, 0);
      if (student.st === 'temp') {
        fg.addColorStop(0, '#f59e0b');
        fg.addColorStop(1, '#ea580c');
      } else {
        fg.addColorStop(0, '#06b6d4');
        fg.addColorStop(1, '#7c3aed');
      }
      x.fillStyle = fg;
      x.fillRect(0, 330, 600, 50);
      x.fillStyle = '#fff';
      x.textAlign = 'center';
      x.font = 'bold 17px sans-serif';
      x.fillText(
        student.st === 'temp'
          ? 'TEMPORARY ADMISSION - Payment Pending'
          : 'Valid till ' + new Date(student.exp).toLocaleDateString('en-IN'),
        300,
        361
      );

      setIdCardDataUrl(c.toDataURL('image/png'));
    };

    const loadImg = (src) =>
      new Promise((res) => {
        if (!src) return res(null);
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => res(null);
        im.src = src;
      });

    Promise.all([loadImg(student.ph), loadImg(lib.logo_url)]).then(([sIm, lIm]) => drawCard(sIm, lIm));
  };

  if (mode === 'idcard') {
    return (
      <div className="space-y-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 text-center">
          <h3 className="font-bold text-base mb-3">Student ID Card</h3>
          {idCardDataUrl && <img src={idCardDataUrl} alt="ID Card" className="w-full rounded-xl shadow" />}
          <p className="text-xs text-slate-500 mt-3">
            Long-press the ID card image to save or share on WhatsApp.
          </p>
        </div>
        <button onClick={onBack} className="w-full bg-slate-600 text-white font-semibold py-3 rounded-xl">
          Back to Students List
        </button>
      </div>
    );
  }

  if (student.st === 'temp') {
    return (
      <div className="space-y-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200">
          <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800">
            Temporary Admission
          </span>
          <h2 className="text-xl font-bold mt-2">{student.n}</h2>
          <p className="text-xs text-slate-500">
            ID {student.sid} · Seat {student.seat || '-'} · {student.s}
          </p>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 text-center">
          <span className="text-xs text-slate-500">Fee Payable</span>
          <div className="text-3xl font-extrabold my-1">{formatINR(student.fee)}</div>
          {lib.qr_url && (
            <div className="my-3">
              <img src={lib.qr_url} alt="Payment QR" className="max-w-[220px] mx-auto rounded-xl border p-2" />
              {lib.upi_id && <p className="text-xs text-slate-600 mt-1">UPI ID: {lib.upi_id}</p>}
            </div>
          )}
          <div className="flex gap-2 mt-4">
            <button onClick={() => confirmPayment('Cash')} className="flex-1 bg-green-600 text-white font-bold py-3 rounded-xl">
              Cash Received ✓
            </button>
            <button onClick={() => confirmPayment('UPI')} className="flex-1 bg-blue-600 text-white font-bold py-3 rounded-xl">
              UPI Received ✓
            </button>
          </div>
        </div>
        <button onClick={onBack} className="w-full bg-slate-600 text-white font-semibold py-3 rounded-xl">
          Back to Students List
        </button>
      </div>
    );
  }

  // Receipt View
  const lastPay = (student.paid || [])[student.paid.length - 1] || { d: Date.now(), amt: student.fee, mode: 'Cash' };
  const rcNo = 'R' + String(lastPay.d).slice(-6);
  const validTill = new Date(student.exp).toLocaleDateString('en-IN');
  const payDate = new Date(lastPay.d).toLocaleDateString('en-IN');
  const rows = [
    ['Receipt No', rcNo],
    ['Date', payDate],
    ['Student', student.n],
    ['Student ID', student.sid || '-'],
    ['Mobile', student.p],
    ['Shift', student.s],
    ['Seat', student.seat || '-'],
    ['Fee Paid', `${formatINR(lastPay.amt)} (${lastPay.mode || 'Cash'})`],
    ['Valid Till', validTill],
  ];

  const waReceipt = encodeURIComponent(
    `*${lib.name}*\n${lib.address}\nPh: ${lib.mobile}\n\nPAYMENT RECEIPT\n` +
      rows.map((r) => `${r[0]}: ${r[1]}`).join('\n') +
      `\n\n${lib.refund_policy || ''}`
  );

  return (
    <div className="space-y-3">
      <div className="bg-white p-5 rounded-2xl border border-slate-200">
        <div className="text-center mb-4">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">
            Admission & Payment Complete ✓
          </span>
          <h2 className="text-lg font-bold mt-2">{lib.name}</h2>
          <p className="text-xs text-slate-500">{lib.address} · Ph: {lib.mobile}</p>
        </div>

        <div className="divide-y divide-dashed divide-slate-200 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="py-2 flex justify-between">
              <span className="text-slate-500">{k}</span>
              <span className="font-bold text-slate-900">{v}</span>
            </div>
          ))}
        </div>

        <p className="text-[11px] text-red-600 font-bold text-center mt-4">{lib.refund_policy}</p>

        <a
          href={`https://wa.me/91${student.p}?text=${waReceipt}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 block w-full text-center bg-green-600 text-white font-bold py-3 rounded-xl"
        >
          Send Receipt on WhatsApp
        </a>
      </div>

      <button onClick={onBack} className="w-full bg-slate-600 text-white font-semibold py-3 rounded-xl">
        Back to Students List
      </button>
    </div>
  );
}

/* ---------------- SETUP / PROFILE VIEW ---------------- */
function SetupView({ lib, userId, compressImage, onSaved }) {
  const [form, setForm] = useState({
    name: lib?.name || '',
    owner_name: lib?.owner_name || '',
    mobile: lib?.mobile || '',
    address: lib?.address || '',
    upi_id: lib?.upi_id || '',
    refund_policy: lib?.refund_policy || 'NO REFUND: Fee once paid is non-refundable.',
    logo_url: lib?.logo_url || '',
    qr_url: lib?.qr_url || '',
  });
  const [saving, setSaving] = useState(false);

  const handleImg = async (e, key) => {
    const file = e.target.files[0];
    if (!file) return;
    const url = await compressImage(file, key === 'logo_url' ? 200 : 500, 0.75);
    setForm({ ...form, [key]: url });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name || form.mobile.length !== 10 || !form.address) {
      alert('Please fill Library Name, 10-digit Mobile, and Address.');
      return;
    }
    setSaving(true);
    const prefix = form.name
      .replace(/[^A-Za-z0-9 ]/g, '')
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .slice(0, 3)
      .toUpperCase() || 'LIB';

    if (lib) {
      await supabase.from('libraries').update(form).eq('id', lib.id);
    } else {
      await supabase.from('libraries').insert([{ ...form, owner_id: userId, prefix }]);
    }
    setSaving(false);
    onSaved();
  };

  return (
    <form onSubmit={handleSave} className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
      <h2 className="font-bold text-lg">Library Details & Branding</h2>
      <p className="text-xs text-slate-500">These details appear on student ID cards and WhatsApp receipts.</p>

      <div>
        <label className="text-xs text-slate-500">Library Name *</label>
        <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="S R Library Self Study Centre" className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">Owner / Admin Name</label>
        <input value={form.owner_name} onChange={e => setForm({ ...form, owner_name: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">Library Mobile (10 digits) *</label>
        <input required type="tel" maxLength={10} value={form.mobile} onChange={e => setForm({ ...form, mobile: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">Library Address *</label>
        <input required value={form.address} onChange={e => setForm({ ...form, address: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">UPI ID</label>
        <input value={form.upi_id} onChange={e => setForm({ ...form, upi_id: e.target.value })} placeholder="yourname@upi" className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">Refund Policy</label>
        <input value={form.refund_policy} onChange={e => setForm({ ...form, refund_policy: e.target.value })} className="w-full p-3 rounded-xl border border-slate-200 mt-1" />
      </div>
      <div>
        <label className="text-xs text-slate-500">Library Logo</label>
        <input type="file" accept="image/*" onChange={e => handleImg(e, 'logo_url')} className="w-full text-xs mt-1" />
        {form.logo_url && <img src={form.logo_url} alt="Logo" className="h-16 rounded-xl mt-2 border" />}
      </div>
      <div>
        <label className="text-xs text-slate-500">UPI Payment QR Image</label>
        <input type="file" accept="image/*" onChange={e => handleImg(e, 'qr_url')} className="w-full text-xs mt-1" />
        {form.qr_url && <img src={form.qr_url} alt="QR" className="h-32 rounded-xl mt-2 border" />}
      </div>

      <button disabled={saving} type="submit" className="w-full bg-blue-600 text-white font-bold py-3.5 rounded-xl">
        {saving ? 'Saving...' : 'Save Library Details'}
      </button>
    </form>
  );
}

/* ---------------- ACCOUNT MENU VIEW ---------------- */
function AccountView({ lib, role, mgrName, subDaysLeft, enqCount, onOpenSetup, onSub, onSwitchAdmin }) {
  const [adminMobInput, setAdminMobInput] = useState('');

  return (
    <div className="space-y-3">
      {role === 'mgr' ? (
        <div className="bg-amber-50 border border-amber-200 p-4 rounded-2xl">
          <h3 className="font-bold text-amber-900">Manager Mode: {mgrName}</h3>
          <p className="text-xs text-amber-700 mt-1">Dashboard & Subscription settings are restricted.</p>
          <div className="flex gap-2 mt-3">
            <input
              type="tel"
              placeholder="Enter Library Mobile"
              value={adminMobInput}
              onChange={(e) => setAdminMobInput(e.target.value)}
              className="flex-1 p-2.5 rounded-xl border border-amber-300 text-sm bg-white"
            />
            <button
              onClick={() => onSwitchAdmin(adminMobInput)}
              className="px-4 py-2 bg-amber-600 text-white font-semibold rounded-xl text-xs"
            >
              Switch Admin
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className="text-xs font-bold text-purple-800 tracking-wider px-1">● ACCOUNT</p>
          <div onClick={onOpenSetup} className="bg-white p-4 rounded-2xl border-l-4 border-purple-600 shadow-sm cursor-pointer">
            <h3 className="font-bold">Library Profile & QR</h3>
            <p className="text-xs text-slate-500">Name, Mobile, UPI ID, Logo, Refund Policy</p>
          </div>
          <div onClick={() => onSub('subs')} className="bg-white p-4 rounded-2xl border-l-4 border-amber-500 shadow-sm cursor-pointer flex justify-between items-center">
            <div>
              <h3 className="font-bold">Subscription Plan ({lib.plan})</h3>
              <p className="text-xs text-slate-500">{subDaysLeft} days remaining</p>
            </div>
            <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">Active</span>
          </div>
        </>
      )}

      <p className="text-xs font-bold text-orange-700 tracking-wider px-1 pt-2">● LIBRARY SETUP</p>
      <div onClick={() => onSub('seat')} className="bg-white p-4 rounded-2xl border-l-4 border-green-600 shadow-sm cursor-pointer">
        <h3 className="font-bold">🪑 Seat Map</h3>
        <p className="text-xs text-slate-500">Interactive seat occupancy by shift</p>
      </div>
      <div onClick={() => onSub('shift')} className="bg-white p-4 rounded-2xl border-l-4 border-blue-600 shadow-sm cursor-pointer">
        <h3 className="font-bold">⏰ Shifts & Fees</h3>
        <p className="text-xs text-slate-500">Add shifts or update monthly fees</p>
      </div>
      <div onClick={() => onSub('lock')} className="bg-white p-4 rounded-2xl border-l-4 border-slate-600 shadow-sm cursor-pointer">
        <h3 className="font-bold">🔒 Lockers</h3>
        <p className="text-xs text-slate-500">Generate and assign student lockers</p>
      </div>
      {role === 'admin' && (
        <div onClick={() => onSub('mgr')} className="bg-white p-4 rounded-2xl border-l-4 border-purple-600 shadow-sm cursor-pointer">
          <h3 className="font-bold">👥 Staff / Managers</h3>
          <p className="text-xs text-slate-500">Manage up to 3 staff members</p>
        </div>
      )}
      <div onClick={() => onSub('exp')} className="bg-white p-4 rounded-2xl border-l-4 border-red-500 shadow-sm cursor-pointer">
        <h3 className="font-bold">💸 Library Expenses</h3>
        <p className="text-xs text-slate-500">Track electricity, rent, wifi, cleaning</p>
      </div>

      <p className="text-xs font-bold text-green-800 tracking-wider px-1 pt-2">● LEADS & TRIALS</p>
      <div onClick={() => onSub('trial')} className="bg-white p-4 rounded-2xl border-l-4 border-amber-500 shadow-sm cursor-pointer">
        <h3 className="font-bold">⏱ Trial Students</h3>
        <p className="text-xs text-slate-500">Register 1 to 15-day trial students</p>
      </div>
      <div onClick={() => onSub('enq')} className="bg-white p-4 rounded-2xl border-l-4 border-indigo-500 shadow-sm cursor-pointer">
        <h3 className="font-bold">📋 Enquiries ({enqCount})</h3>
        <p className="text-xs text-slate-500">Track walk-in leads and convert to admission</p>
      </div>
    </div>
  );
}

/* ---------------- SUB PAGES (SEAT MAP, SHIFTS, LOCKERS, EXPENSES, TRIALS, ENQUIRIES, MANAGERS) ---------------- */
function SubPagesView({ subTab, lib, students, trialsEnq, expenses, getSeatOccupant, onBack, onRefresh, onEnterMgr, onOpenPay }) {
  const [selectedShiftIdx, setSelectedShiftIdx] = useState(0);
  const [selectedSeat, setSelectedSeat] = useState(null);

  // Inputs for various sub-tabs
  const [newShiftName, setNewShiftName] = useState('');
  const [newShiftFee, setNewShiftFee] = useState('');
  const [lkFrom, setLkFrom] = useState('');
  const [lkTo, setLkTo] = useState('');
  const [selLk, setSelLk] = useState('');
  const [selStuForLk, setSelStuForLk] = useState('');
  const [expTitle, setExpTitle] = useState('');
  const [expAmt, setExpAmt] = useState('');
  const [mgrN, setMgrN] = useState('');
  const [mgrP, setMgrP] = useState('');
  const [mgrPin, setMgrPin] = useState('');

  // Trial / Enquiry form
  const [leadN, setLeadN] = useState('');
  const [leadP, setLeadP] = useState('');
  const [leadA, setLeadA] = useState('');
  const [leadS, setLeadS] = useState(lib.shifts?.[0]?.n || '');
  const [leadSeat, setLeadSeat] = useState('');
  const [leadDays, setLeadDays] = useState(3);
  const [leadNote, setLeadNote] = useState('');

  const shifts = lib.shifts || [];
  const lockers = lib.lockers || [];
  const managers = lib.managers || [];

  const updateLibField = async (patch) => {
    await supabase.from('libraries').update(patch).eq('id', lib.id);
    onRefresh();
  };

  return (
    <div className="space-y-3">
      <button onClick={onBack} className="px-4 py-2 bg-slate-600 text-white text-xs font-bold rounded-xl">
        ‹ Back to Account
      </button>

      {/* SEAT MAP */}
      {subTab === 'seat' && (
        <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-3">
          <h2 className="font-bold text-lg">Seat Map</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-slate-500">Select Shift</label>
              <select
                value={selectedShiftIdx}
                onChange={(e) => { setSelectedShiftIdx(Number(e.target.value)); setSelectedSeat(null); }}
                className="w-full p-2.5 rounded-xl border border-slate-200 bg-white text-sm mt-1"
              >
                {shifts.map((x, idx) => <option key={x.n} value={idx}>{x.n}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-500">Total Seats</label>
              <input
                type="number"
                defaultValue={lib.total_seats || 30}
                onBlur={(e) => updateLibField({ total_seats: Math.max(1, Math.min(300, Number(e.target.value) || 30)) })}
                className="w-full p-2.5 rounded-xl border border-slate-200 text-sm mt-1"
              />
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            🟢 Empty · 🔴 Occupied · 🟠 Temp · 🔵 Trial · 🟣 Enquiry
          </p>

          <div className="grid grid-cols-6 gap-1.5">
            {Array.from({ length: lib.total_seats || 30 }, (_, i) => i + 1).map((num) => {
              const occ = getSeatOccupant(shifts[selectedShiftIdx]?.n || '', num);
              let bg = 'bg-green-600';
              if (occ) {
                if (occ.kind === 'trial') bg = 'bg-blue-600';
                else if (occ.kind === 'enquiry') bg = 'bg-purple-600';
                else if (occ.st === 'temp') bg = 'bg-amber-500';
                else bg = 'bg-red-600';
              }
              return (
                <button
                  key={num}
                  onClick={() => setSelectedSeat(num)}
                  className={`${bg} text-white font-bold py-2.5 rounded-xl text-sm shadow-sm`}
                >
                  {num}
                </button>
              );
            })}
          </div>

          {selectedSeat && (
            <div className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50 mt-3">
              {(() => {
                const occ = getSeatOccupant(shifts[selectedShiftIdx]?.n || '', selectedSeat);
                if (!occ) {
                  return <p className="font-bold text-slate-800">Seat #{selectedSeat} is currently empty.</p>;
                }
                return (
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <h4 className="font-bold text-base">{occ.n} (Seat #{selectedSeat})</h4>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200 font-semibold">{occ.kind}</span>
                    </div>
                    <p className="text-xs text-slate-600">Shift: {occ.s} · Mobile: {occ.p}</p>
                    {occ.kind === 'student' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          onClick={() => onOpenPay(occ.id, occ.st === 'temp' ? 'pay' : 'receipt')}
                          className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-xl"
                        >
                          {occ.st === 'temp' ? 'Confirm Payment' : 'View Receipt'}
                        </button>
                        <button
                          onClick={async () => {
                            await supabase.from('students').update({ seat: '' }).eq('id', occ.id);
                            setSelectedSeat(null);
                            onRefresh();
                          }}
                          className="px-3 py-1.5 border border-red-300 text-red-600 text-xs font-semibold rounded-xl"
                        >
                          Vacate Seat
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* SHIFTS */}
      {subTab === 'shift' && (
        <div className="space-y-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h2 className="font-bold text-lg">Manage Shifts</h2>
            {shifts.map((sh, idx) => (
              <div key={sh.n} className="flex justify-between items-center py-2 border-b border-dashed border-slate-200">
                <div>
                  <div className="font-semibold text-sm">{sh.n}</div>
                  <div className="text-xs text-slate-500">{formatINR(sh.f)} / month</div>
                </div>
                {shifts.length > 1 && (
                  <button
                    onClick={() => updateLibField({ shifts: shifts.filter((_, i) => i !== idx) })}
                    className="px-3 py-1 text-xs border border-red-200 text-red-600 rounded-xl"
                  >
                    Delete
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h3 className="font-bold text-base">Add New Shift</h3>
            <input
              placeholder="Shift Name (e.g., Night 6 hours)"
              value={newShiftName}
              onChange={(e) => setNewShiftName(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />
            <input
              type="number"
              placeholder="Monthly Fee (₹)"
              value={newShiftFee}
              onChange={(e) => setNewShiftFee(e.target.value)}
              className="w-full p-3 rounded-xl border border-slate-200 text-sm"
            />
            <button
              onClick={() => {
                if (!newShiftName || !newShiftFee) return;
                updateLibField({ shifts: [...shifts, { n: newShiftName, f: Number(newShiftFee) }] });
                setNewShiftName('');
                setNewShiftFee('');
              }}
              className="w-full bg-blue-600 text-white font-bold py-3 rounded-xl text-sm"
            >
              Add Shift
            </button>
          </div>
        </div>
      )}

      {/* LOCKERS */}
      {subTab === 'lock' && (
        <div className="space-y-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h2 className="font-bold text-lg">Generate Lockers</h2>
            <div className="flex gap-2">
              <input type="number" placeholder="From (1)" value={lkFrom} onChange={e => setLkFrom(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
              <input type="number" placeholder="To (20)" value={lkTo} onChange={e => setLkTo(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            </div>
            <button
              onClick={() => {
                const a = Number(lkFrom), z = Number(lkTo);
                if (!a || !z || z < a) return;
                const copy = [...lockers];
                for (let n = a; n <= z; n++) {
                  if (!copy.some(l => l.no === String(n))) copy.push({ no: String(n), sid: 0 });
                }
                copy.sort((x, y) => Number(x.no) - Number(y.no));
                updateLibField({ lockers: copy });
                setLkFrom('');
                setLkTo('');
              }}
              className="w-full bg-blue-600 text-white font-bold py-3 rounded-xl text-sm"
            >
              Create Lockers
            </button>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h3 className="font-bold text-base">Assign Locker</h3>
            <select value={selLk} onChange={e => setSelLk(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 bg-white text-sm">
              <option value="">Select Empty Locker</option>
              {lockers.filter(l => !l.sid).map(l => <option key={l.no} value={l.no}>Locker #{l.no}</option>)}
            </select>
            <select value={selStuForLk} onChange={e => setSelStuForLk(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 bg-white text-sm">
              <option value="">Select Student</option>
              {students.filter(s => !s.lk).map(s => <option key={s.id} value={s.id}>{s.n} ({s.sid})</option>)}
            </select>
            <button
              onClick={async () => {
                if (!selLk || !selStuForLk) return;
                const updatedLockers = lockers.map(l => l.no === selLk ? { ...l, sid: Number(selStuForLk) } : l);
                await supabase.from('students').update({ lk: selLk }).eq('id', Number(selStuForLk));
                await updateLibField({ lockers: updatedLockers });
                setSelLk('');
                setSelStuForLk('');
              }}
              className="w-full bg-green-600 text-white font-bold py-3 rounded-xl text-sm"
            >
              Assign Locker
            </button>
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h3 className="font-bold text-base">All Lockers ({lockers.length})</h3>
            {lockers.map(l => {
              const st = l.sid ? students.find(s => s.id === l.sid) : null;
              return (
                <div key={l.no} className="flex justify-between items-center py-2 border-b border-dashed border-slate-200 text-sm">
                  <span className="font-bold">#{l.no}</span>
                  <span>{st ? `${st.n} (${st.sid})` : 'Empty'}</span>
                  {st ? (
                    <button
                      onClick={async () => {
                        const updated = lockers.map(x => x.no === l.no ? { ...x, sid: 0 } : x);
                        await supabase.from('students').update({ lk: '' }).eq('id', st.id);
                        await updateLibField({ lockers: updated });
                      }}
                      className="text-xs px-2.5 py-1 border border-red-200 text-red-600 rounded-lg"
                    >
                      Free
                    </button>
                  ) : (
                    <button
                      onClick={() => updateLibField({ lockers: lockers.filter(x => x.no !== l.no) })}
                      className="text-xs px-2.5 py-1 border border-slate-200 text-slate-500 rounded-lg"
                    >
                      Remove
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* EXPENSES */}
      {subTab === 'exp' && (
        <div className="space-y-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h2 className="font-bold text-lg">Add Library Expense</h2>
            <input placeholder="Title (Electricity, Rent, Wifi...)" value={expTitle} onChange={e => setExpTitle(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            <input type="number" placeholder="Amount (₹)" value={expAmt} onChange={e => setExpAmt(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            <button
              onClick={async () => {
                if (!expTitle || !expAmt) return;
                await supabase.from('expenses').insert([{
                  id: Date.now(),
                  library_id: lib.id,
                  title: expTitle,
                  amount: Number(expAmt),
                  exp_date: Date.now()
                }]);
                setExpTitle('');
                setExpAmt('');
                onRefresh();
              }}
              className="w-full bg-red-600 text-white font-bold py-3 rounded-xl text-sm"
            >
              Add Expense
            </button>
          </div>

          {expenses.slice().sort((a, b) => b.exp_date - a.exp_date).map(ex => (
            <div key={ex.id} className="bg-white p-3.5 rounded-2xl border border-slate-200 flex justify-between items-center">
              <div>
                <div className="font-bold text-sm">{ex.title}</div>
                <div className="text-xs text-slate-500">{new Date(ex.exp_date).toLocaleDateString('en-IN')}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-bold text-red-600">{formatINR(ex.amount)}</span>
                <button
                  onClick={async () => {
                    await supabase.from('expenses').delete().eq('id', ex.id);
                    onRefresh();
                  }}
                  className="text-xs px-2 py-1 border border-slate-200 rounded-lg text-slate-500"
                >
                  X
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MANAGERS */}
      {subTab === 'mgr' && (
        <div className="space-y-3">
          <div className="bg-blue-50 border border-blue-200 p-4 rounded-2xl text-xs text-blue-900">
            <strong>Manager Access Rules:</strong> Managers can register students, collect fees, and manage seats, but cannot see total library earnings or subscription plans (Max 3 managers).
          </div>

          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h2 className="font-bold text-lg">Managers ({managers.length}/3)</h2>
            {managers.map((m, idx) => (
              <div key={idx} className="flex justify-between items-center py-2 border-b border-dashed border-slate-200">
                <div>
                  <div className="font-bold text-sm">{m.n}</div>
                  <div className="text-xs text-slate-500">{m.p} · PIN: {m.pin}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => onEnterMgr(m.n)} className="px-3 py-1.5 bg-blue-600 text-white text-xs font-semibold rounded-xl">
                    Switch Mode
                  </button>
                  <button
                    onClick={() => updateLibField({ managers: managers.filter((_, i) => i !== idx) })}
                    className="px-2.5 py-1.5 border border-red-200 text-red-600 text-xs rounded-xl"
                  >
                    X
                  </button>
                </div>
              </div>
            ))}
          </div>

          {managers.length < 3 && (
            <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
              <h3 className="font-bold text-base">Add New Manager</h3>
              <input placeholder="Manager Name" value={mgrN} onChange={e => setMgrN(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
              <input type="tel" maxLength={10} placeholder="Mobile (10 digits)" value={mgrP} onChange={e => setMgrP(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
              <input type="tel" maxLength={4} placeholder="4-Digit PIN" value={mgrPin} onChange={e => setMgrPin(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
              <button
                onClick={() => {
                  if (!mgrN || mgrP.length !== 10 || mgrPin.length !== 4) return;
                  updateLibField({ managers: [...managers, { n: mgrN, p: mgrP, pin: mgrPin }] });
                  setMgrN(''); setMgrP(''); setMgrPin('');
                }}
                className="w-full bg-purple-600 text-white font-bold py-3 rounded-xl text-sm"
              >
                Add Manager
              </button>
            </div>
          )}
        </div>
      )}

      {/* TRIALS & ENQUIRIES */}
      {(subTab === 'trial' || subTab === 'enq') && (
        <div className="space-y-3">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2">
            <h2 className="font-bold text-lg">{subTab === 'trial' ? 'Register Trial Student' : 'New Admission Enquiry'}</h2>
            <input placeholder="Student Name *" value={leadN} onChange={e => setLeadN(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            <input type="tel" maxLength={10} placeholder="Mobile Number *" value={leadP} onChange={e => setLeadP(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            <input placeholder="Address" value={leadA} onChange={e => setLeadA(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            <select value={leadS} onChange={e => setLeadS(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 bg-white text-sm">
              {shifts.map(x => <option key={x.n} value={x.n}>{x.n}</option>)}
            </select>
            <input type="number" placeholder="Seat No (Optional)" value={leadSeat} onChange={e => setLeadSeat(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            {subTab === 'trial' ? (
              <select value={leadDays} onChange={e => setLeadDays(Number(e.target.value))} className="w-full p-3 rounded-xl border border-slate-200 bg-white text-sm">
                {Array.from({ length: 15 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d} Days Trial</option>)}
              </select>
            ) : (
              <input placeholder="Note (e.g., Joining next Monday)" value={leadNote} onChange={e => setLeadNote(e.target.value)} className="w-full p-3 rounded-xl border border-slate-200 text-sm" />
            )}
            <button
              onClick={async () => {
                if (!leadN || leadP.length !== 10) return;
                const now = Date.now();
                await supabase.from('trials_enquiries').insert([{
                  id: now,
                  library_id: lib.id,
                  type: subTab === 'trial' ? 'trial' : 'enquiry',
                  n: leadN,
                  p: leadP,
                  a: leadA,
                  s: leadS,
                  seat: leadSeat,
                  days: subTab === 'trial' ? leadDays : null,
                  start_date: now,
                  end_date: subTab === 'trial' ? now + leadDays * DAY_MS : null,
                  note: leadNote
                }]);
                setLeadN(''); setLeadP(''); setLeadA(''); setLeadSeat(''); setLeadNote('');
                onRefresh();
              }}
              className="w-full bg-blue-600 text-white font-bold py-3 rounded-xl text-sm"
            >
              Save {subTab === 'trial' ? 'Trial' : 'Enquiry'}
            </button>
          </div>

          {trialsEnq
            .filter(t => t.type === (subTab === 'trial' ? 'trial' : 'enquiry'))
            .map(item => (
              <div key={item.id} className="bg-white p-4 rounded-2xl border border-slate-200">
                <div className="flex justify-between items-start">
                  <div>
                    <h4 className="font-bold">{item.n}</h4>
                    <p className="text-xs text-slate-500">{item.s} {item.seat ? `· Seat ${item.seat}` : ''}</p>
                    <p className="text-xs text-slate-600">{item.p}</p>
                  </div>
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 font-bold">
                    {item.type === 'trial' ? `${Math.max(0, calcDays(item.end_date))}d left` : 'Enquiry'}
                  </span>
                </div>
                <div className="flex gap-2 mt-3">
                  <button
                    onClick={async () => {
                      const shObj = shifts.find(x => x.n === item.s);
                      const nextSeq = (lib.seq || 0) + 1;
                      const sid = `${lib.prefix || 'LIB'}-${String(nextSeq).padStart(4, '0')}`;
                      const newId = Date.now();
                      await supabase.from('students').insert([{
                        id: newId,
                        library_id: lib.id,
                        sid,
                        st: 'temp',
                        n: item.n,
                        p: item.p,
                        a: item.a,
                        s: item.s,
                        seat: item.seat || '',
                        fee: shObj ? shObj.f : 1000,
                        exp: Date.now() + 30 * DAY_MS,
                        paid: []
                      }]);
                      await supabase.from('trials_enquiries').delete().eq('id', item.id);
                      await supabase.from('libraries').update({ seq: nextSeq }).eq('id', lib.id);
                      onRefresh();
                      onOpenPay(newId, 'pay');
                    }}
                    className="px-3 py-1.5 bg-green-600 text-white text-xs font-semibold rounded-xl"
                  >
                    Convert to Admission
                  </button>
                  <button
                    onClick={async () => {
                      await supabase.from('trials_enquiries').delete().eq('id', item.id);
                      onRefresh();
                    }}
                    className="px-3 py-1.5 border border-red-200 text-red-600 text-xs font-semibold rounded-xl"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* SUBSCRIPTION DETAILS */}
      {subTab === 'subs' && (
        <div className="bg-white p-5 rounded-2xl border border-slate-200 space-y-3">
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">Active Plan</span>
          <h2 className="text-2xl font-bold">{lib.plan}</h2>
          <p className="text-sm text-slate-600">
            Valid until: <strong>{new Date(lib.sub_expiry).toLocaleDateString('en-IN')}</strong>
          </p>
          <p className="text-xs text-slate-500">
            Includes unlimited students, interactive seat map, lockers, expenses, WhatsApp receipts, ID card generator, and up to 3 staff accounts.
          </p>
        </div>
      )}
    </div>
  );
}
