import { useState, type FormEvent } from 'react';
import { ArrowLeft, KeyRound, Loader2, Mail, ShieldCheck, UserRound } from 'lucide-react';
import type { User } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginViewProps {
  isSupabaseMode: boolean;
  users: User[];
  onEmailLogin: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onDemoLogin: (userId: string, password: string) => Promise<boolean>;
  onQuickSwitch: (userId: string) => void;
}

export function LoginView({
  isSupabaseMode,
  users,
  onEmailLogin,
  onDemoLogin,
  onQuickSwitch,
}: LoginViewProps) {
  const [selectedUserId, setSelectedUserId] = useState<string>(users[0]?.id ?? '');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState(isSupabaseMode ? '' : '1234');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);

    try {
      if (isSupabaseMode) {
        const res = await onEmailLogin(email, password);
        if (!res.ok) {
          setError(res.error ?? 'تعذر تسجيل الدخول.');
        }
      } else {
        const targetId = selectedUserId || users[0]?.id;
        if (!targetId) {
          setError('يرجى اختيار اسم المستخدم.');
          return;
        }
        const ok = await onDemoLogin(targetId, password);
        if (!ok) {
          setError('كلمة المرور غير صحيحة. كلمة المرور التجريبية هي: 1234');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#F4F6F9] flex flex-col justify-center items-center p-4 sm:p-6">
      <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">
        {/* Right brand panel (RTL start) */}
        <div className="lg:col-span-5 bg-[#0F2A4A] text-white p-7 sm:p-9 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-3 mb-8">
              <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <svg viewBox="0 0 48 48" className="w-7 h-7" fill="none" aria-hidden="true">
                  <path
                    d="M10 34V18L24 10L38 18V34"
                    stroke="#FFFFFF"
                    strokeWidth="3.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <path d="M7 34H41" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" />
                  <rect
                    x="19"
                    y="23"
                    width="10"
                    height="11"
                    stroke="#60A5FA"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                  />
                  <circle cx="24" cy="17" r="2.2" fill="#34D399" />
                </svg>
              </div>
              <div>
                <h1 className="text-xl font-bold leading-tight">رصد الإنشاءات</h1>
                <p className="text-xs text-slate-300 mt-0.5">دائرة الإنشاءات</p>
              </div>
            </div>

            <h2 className="text-2xl font-bold leading-snug text-balance mb-3">
              منصة المراقبة والمتابعة والتقييم الميداني
            </h2>
            <p className="text-sm text-slate-200/90 leading-relaxed">
              توثيق الملاحظات الهندسية من موقع العمل بالصور والإحداثيات الجغرافية، مراجعتها واعتمادها،
              وإصدار تقارير واتساب اليومية وملفات Word الدورية بسهولة.
            </p>
          </div>

          <div className="mt-8 pt-6 border-t border-white/15 space-y-2 text-xs text-slate-300">
            {isSupabaseMode ? (
              <p>متصل بقاعدة بيانات Supabase (مصادقة وحماية RLS نشطة)</p>
            ) : (
              <>
                <p>الفريق المصرح له: 4 مستخدمين (رئيس القسم + 3 مهندسين)</p>
                <p className="font-mono tabular-nums" dir="ltr">
                  Demo Passcode: 1234
                </p>
              </>
            )}
            <div className="pt-2">
              <PWAInstallButton variant="compact" />
            </div>
          </div>
        </div>

        {/* Left form panel */}
        <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-between">
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
            <div>
              <h3 className="text-lg font-bold text-slate-900">تسجيل الدخول</h3>
              <p className="text-sm text-slate-500 mt-1">
                {isSupabaseMode
                  ? 'أدخل بريدك الإلكتروني وكلمة المرور المسجلة في Supabase Auth.'
                  : 'اختر حسابك للمتابعة إلى لوحة الملاحظات الميدانية المشتركة.'}
              </p>
            </div>

            {isSupabaseMode ? (
              <div>
                <label htmlFor="auth-email" className="block text-sm font-semibold text-slate-700 mb-1.5">
                  البريد الإلكتروني
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    dir="ltr"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@construction.gov"
                    className="w-full min-h-[46px] pr-10 pl-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
                  />
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                <label className="block text-sm font-semibold text-slate-700">حساب المستخدم</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {users.map((user) => {
                    const isSelected = (selectedUserId || users[0]?.id) === user.id;
                    const isHead = user.role === 'head';
                    return (
                      <button
                        key={user.id}
                        type="button"
                        onClick={() => {
                          setSelectedUserId(user.id);
                          setError('');
                        }}
                        className={`text-right p-3.5 rounded-xl border transition-colors cursor-pointer min-h-[68px] flex items-start gap-3 ${
                          isSelected
                            ? 'border-[#0F2A4A] bg-[#F3F7FB]'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div
                          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                            isHead
                              ? 'bg-[#0F2A4A] text-white'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {isHead ? (
                            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <UserRound className="w-4 h-4" aria-hidden="true" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{user.name}</p>
                          <p className="text-xs text-slate-500 mt-0.5 truncate">
                            {isHead ? 'رئيس القسم' : 'عضو / مهندس'}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="block text-sm font-semibold text-slate-700 mb-1.5">
                {isSupabaseMode ? 'كلمة المرور' : 'كلمة المرور التجريبية'}
              </label>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="auth-password"
                  type="password"
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={isSupabaseMode ? '••••••••' : 'أدخل 1234'}
                  className="w-full min-h-[46px] pr-10 pl-4 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
                />
              </div>
              {error && (
                <p className="mt-2 text-xs font-semibold text-red-700" role="alert">
                  {error}
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full min-h-[48px] rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>جاري التحقق...</span>
                </>
              ) : (
                <>
                  <span>دخول إلى النظام</span>
                  <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          </form>

          {!isSupabaseMode && (
            <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
              <span>تجربة سريعة للصلاحيات:</span>
              <div className="flex items-center gap-2">
                {users[0] && (
                  <button
                    type="button"
                    onClick={() => onQuickSwitch(users[0].id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-[#0F2A4A] font-semibold hover:bg-slate-50 cursor-pointer min-h-[36px] whitespace-nowrap"
                  >
                    رئيس القسم
                  </button>
                )}
                {users[1] && (
                  <button
                    type="button"
                    onClick={() => onQuickSwitch(users[1].id)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer min-h-[36px] whitespace-nowrap"
                  >
                    عضو ميداني
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
