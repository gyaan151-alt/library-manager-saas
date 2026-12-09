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
              href={`https://wa.me/919876543210?text=${encodeURIComponent(`Hello, I want to renew my Library Manager subscription for ${lib.name} (ID:${lib.id})`)}`}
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
