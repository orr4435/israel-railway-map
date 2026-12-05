import { useState } from 'react';
import { X, LogIn, Loader2, Lock, LogOut } from 'lucide-react';
import { signIn } from '../lib/db';

function LoginForm({ onSignedIn, autoFocus = true }: { onSignedIn: () => void; autoFocus?: boolean }) {
  const [email, setEmail]       = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy]         = useState(false);
  const [error, setError]       = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(null);
    try { await signIn(email, password); onSignedIn(); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="login-user" className="block text-sm font-medium text-gray-700 mb-1">שם משתמש או אימייל</label>
        <input id="login-user" type="text" required autoFocus={autoFocus} autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} dir="ltr"
          placeholder="maor"
          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
      </div>
      <div>
        <label htmlFor="login-pass" className="block text-sm font-medium text-gray-700 mb-1">סיסמה</label>
        <input id="login-pass" type="password" required autoComplete="current-password" value={password} onChange={e => setPassword(e.target.value)} dir="ltr"
          className="w-full px-3 py-2.5 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500" />
      </div>
      {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
      <button type="submit" disabled={busy}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-[#16244a] text-white rounded-lg hover:bg-[#22356a] disabled:opacity-60 font-medium">
        {busy ? <Loader2 size={16} className="animate-spin" /> : <LogIn size={16} />} כניסה
      </button>
    </form>
  );
}

/** Asks a signed-in viewer to sign in again as an editor (e.g. before adding a project). */
export function LoginModal({ reason, onClose, onSignedIn }: { reason?: string; onClose: () => void; onSignedIn: () => void }) {
  return (
    <div className="fixed inset-0 bg-black/50 z-[10000] flex items-center justify-center p-4" dir="rtl" onClick={onClose}>
      <div onClick={e => e.stopPropagation()} className="bg-white rounded-xl shadow-2xl p-6 w-full max-w-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-gray-800 flex items-center gap-2"><LogIn size={18} /> כניסת עורכים</h2>
          <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-700" title="סגור"><X size={18} /></button>
        </div>
        {reason && <p className="text-sm text-gray-600 bg-blue-50 border border-blue-100 rounded-lg p-2">{reason}</p>}
        <LoginForm onSignedIn={onSignedIn} />
      </div>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-[#16244a] flex items-center justify-center px-4 py-10" dir="rtl">
      <div className="w-full max-w-sm">
        <div className="text-center text-white mb-6">
          <div className="mx-auto mb-3 w-12 h-12 rounded-full bg-white/10 flex items-center justify-center"><Lock size={22} /></div>
          <h1 className="text-2xl font-bold">תחנות הרכבת בישראל</h1>
          <p className="text-xs text-blue-200 tracking-wider mt-1">VONOMAP</p>
        </div>
        <div className="bg-white rounded-2xl shadow-2xl p-6">{children}</div>
      </div>
    </div>
  );
}

/** The whole system is private: shown instead of the app until the user signs in. */
export function LoginScreen({ checking }: { checking?: boolean }) {
  return (
    <Shell>
      {checking
        ? <p className="text-sm text-gray-500 flex items-center justify-center gap-2 py-6"><Loader2 size={16} className="animate-spin" /> בודק התחברות…</p>
        : <>
            <h2 className="font-bold text-gray-900 mb-4">כניסה למערכת</h2>
            <LoginForm onSignedIn={() => undefined} />
            <p className="text-xs text-gray-400 mt-4">הגישה למערכת למשתמשים מורשים בלבד. אין לך משתמש? פנה למנהל המערכת.</p>
          </>}
    </Shell>
  );
}

/** Signed in, but the account is not on the users list. */
export function NoAccessScreen({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  return (
    <Shell>
      <h2 className="font-bold text-gray-900 mb-2">אין הרשאת גישה</h2>
      <p className="text-sm text-gray-600 mb-4">
        המשתמש <bdi dir="ltr" className="font-medium">{email}</bdi> מחובר, אבל אינו מוגדר במערכת. פנה למנהל המערכת כדי לקבל הרשאה.
      </p>
      <button onClick={onSignOut}
        className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border border-gray-300 rounded-lg hover:bg-gray-50 font-medium text-gray-700">
        <LogOut size={16} /> התנתק והתחבר עם משתמש אחר
      </button>
    </Shell>
  );
}
