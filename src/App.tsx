import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  FileText,
  Home,
  Loader2,
  LogOut,
  Plus,
  Settings,
  ShieldCheck,
  UserRound,
} from 'lucide-react';
import { HomeView } from './components/HomeView';
import { LoginView } from './components/LoginView';
import { ObservationFormView } from './components/ObservationFormView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RecordsView, type RecordsFilterState } from './components/RecordsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { supabase } from './lib/supabaseClient';
import {
  dataService,
  initializeDataStore,
  isLiveSupabase,
} from './services/dataService';
import type {
  AppRoute,
  Department,
  FieldObservation,
  NewObservationInput,
  ObservationStatus,
  User,
} from './types';

const DEFAULT_FILTER: RecordsFilterState = {
  departmentId: 'all',
  status: 'all',
  date: '',
  project: 'all',
  search: '',
};

export default function App() {
  const [users, setUsers] = useState<User[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [observations, setObservations] = useState<FieldObservation[]>([]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [route, setRoute] = useState<AppRoute>('home');
  const [editingObservation, setEditingObservation] = useState<FieldObservation | null>(null);
  const [recordsFilter, setRecordsFilter] = useState<RecordsFilterState>(DEFAULT_FILTER);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((prev) => (prev === message ? null : prev));
    }, 3200);
  }, []);

  const refreshStore = useCallback(async () => {
    const [nextUsers, nextDepts, nextObs] = await Promise.all([
      dataService.getUsers(),
      dataService.getDepartments(),
      dataService.getObservations(),
    ]);
    setUsers(nextUsers);
    setDepartments(nextDepts);
    setObservations(nextObs);
  }, []);

  useEffect(() => {
    let active = true;
    const bootstrap = async () => {
      try {
        initializeDataStore();
        const sessionUser = await dataService.getCurrentSessionUser();
        if (!active) return;

        if (isLiveSupabase) {
          if (sessionUser) {
            setCurrentUser(sessionUser);
            await refreshStore();
          }
        } else {
          await refreshStore();
          if (sessionUser) setCurrentUser(sessionUser);
        }
      } catch (err) {
        if (active) {
          setBootError(err instanceof Error ? err.message : 'تعذر تحميل البيانات.');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void bootstrap();

    if (supabase) {
      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (!session?.user && active) {
          setCurrentUser(null);
          setObservations([]);
          setDepartments([]);
          setUsers([]);
        }
      });
      return () => {
        active = false;
        subscription.unsubscribe();
      };
    }

    return () => {
      active = false;
    };
  }, [refreshStore]);

  const suggestions = useMemo(
    () => dataService.computeAutocompleteSuggestions(observations),
    [observations]
  );

  const pendingCount = useMemo(
    () => observations.filter((o) => o.status === 'pending_review').length,
    [observations]
  );

  const handleEmailLogin = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const user = await dataService.signInWithEmail(email, password);
      setCurrentUser(user);
      await refreshStore();
      setRoute('home');
      showToast(`مرحباً ${user.name}`);
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'تعذر تسجيل الدخول.',
      };
    }
  };

  const handleEmailSignUp = async (
    name: string,
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string; message?: string }> => {
    if (!supabase) {
      return { ok: false, error: 'الاتصال بـ Supabase غير مفعّل.' };
    }
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { name, full_name: name },
      },
    });
    if (error) {
      return { ok: false, error: error.message };
    }
    return {
      ok: true,
      message:
        'تم إنشاء الحساب بنجاح! افتح بريدك الإلكتروني واضغط على رابط التأكيد لتفعيل حسابك، ثم سجّل الدخول.',
    };
  };

  const handleDemoLogin = async (userId: string, password: string): Promise<boolean> => {
    const user = await dataService.signInDemo(userId, password);
    if (!user) return false;
    setCurrentUser(user);
    setRoute('home');
    showToast(`مرحباً ${user.name}`);
    return true;
  };

  const handleSwitchUser = async (userId: string) => {
    if (isLiveSupabase) return;
    const user = await dataService.switchDemoUser(userId);
    if (!user) return;
    setCurrentUser(user);
    showToast(
      `تم التبديل إلى: ${user.name} (${user.role === 'head' ? 'رئيس القسم' : 'عضو'})`
    );
  };

  const handleLogout = async () => {
    await dataService.logout();
    setCurrentUser(null);
    setEditingObservation(null);
    setRoute('home');
  };

  const handleOpenAddForm = () => {
    setEditingObservation(null);
    setRoute('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenEditForm = (obs: FieldObservation) => {
    setEditingObservation(obs);
    setRoute('form');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSaveObservation = async (input: NewObservationInput, existingId?: string) => {
    if (!currentUser) return;
    if (existingId) {
      const updated = await dataService.updateObservation(existingId, input, currentUser);
      await refreshStore();
      setHighlightedId(updated.id);
      setEditingObservation(null);
      setRoute('records');
      showToast('تم حفظ تعديلات الملاحظة بنجاح');
    } else {
      const created = await dataService.createObservation(input, currentUser);
      await refreshStore();
      setHighlightedId(created.id);
      setRecordsFilter(DEFAULT_FILTER);
      setRoute('records');
      showToast('تم حفظ الملاحظة وإرسالها للمراجعة');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteObservation = async (id: string) => {
    if (!currentUser) return;
    try {
      await dataService.deleteObservation(id, currentUser);
      await refreshStore();
      showToast('تم حذف الملاحظة');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حذف الملاحظة');
    }
  };

  const handleReviewObservation = async (
    id: string,
    status: 'approved' | 'needs_edit',
    reviewNote: string
  ) => {
    if (!currentUser) return;
    try {
      await dataService.reviewObservation(id, status, reviewNote, currentUser);
      await refreshStore();
      showToast(status === 'approved' ? 'تم اعتماد الملاحظة' : 'تم إرسال طلب التعديل');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تنفيذ المراجعة');
    }
  };

  const handleOpenRecordsWithFilter = (partial?: {
    departmentId?: string;
    status?: ObservationStatus | 'all';
    date?: string;
  }) => {
    setRecordsFilter({
      departmentId: partial?.departmentId ?? 'all',
      status: partial?.status ?? 'all',
      date: partial?.date ?? '',
      project: 'all',
      search: '',
    });
    setHighlightedId(null);
    setRoute('records');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleViewObservation = (id: string) => {
    setRecordsFilter(DEFAULT_FILTER);
    setHighlightedId(id);
    setRoute('records');
    window.setTimeout(() => {
      document.getElementById(`obs-card-${id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 80);
  };

  const handleAddDepartment = async (name: string, code: string) => {
    await dataService.addDepartment(name, code);
    await refreshStore();
  };

  const handleUpdateDepartment = async (id: string, name: string) => {
    try {
      await dataService.updateDepartment(id, name);
      await refreshStore();
      showToast('تم تحديث اسم القسم');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث القسم');
    }
  };

  const handleDeleteDepartment = async (id: string) => {
    const res = await dataService.deleteDepartment(id);
    if (res.ok) await refreshStore();
    return res;
  };

  const handleUpdateUser = async (userId: string, name: string, title: string) => {
    try {
      await dataService.updateUser(userId, { name, title });
      await refreshStore();
      if (currentUser?.id === userId) {
        setCurrentUser((prev) => (prev ? { ...prev, name, title } : prev));
      }
      showToast('تم تحديث بيانات العضو');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحديث بيانات العضو');
    }
  };

  const handleResetSeed = () => {
    dataService.resetSeedData();
    void refreshStore();
    setRecordsFilter(DEFAULT_FILTER);
    showToast('تمت استعادة البيانات التجريبية');
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#F4F6F9] flex flex-col items-center justify-center gap-3 text-[#0F2A4A]">
        <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" />
        <p className="text-sm font-semibold">جاري تحميل نظام رصد الإنشاءات...</p>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="min-h-[100dvh] bg-[#F4F6F9] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-red-200 p-6 text-center space-y-3">
          <h1 className="text-base font-bold text-red-700">تعذر الاتصال بقاعدة البيانات</h1>
          <p className="text-sm text-slate-600">{bootError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-5 min-h-[44px] rounded-xl bg-[#0F2A4A] text-white text-sm font-bold cursor-pointer"
          >
            إعادة المحاولة
          </button>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginView
          isSupabaseMode={isLiveSupabase}
          users={users}
          onEmailLogin={handleEmailLogin}
          onEmailSignUp={handleEmailSignUp}
          onDemoLogin={handleDemoLogin}
          onQuickSwitch={(id) => {
            void handleSwitchUser(id);
            setRoute('home');
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const navItems: Array<{
    id: Exclude<AppRoute, 'form'>;
    label: string;
    mobileLabel: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: 'home', label: 'الرئيسية', mobileLabel: 'الرئيسية', icon: Home },
    {
      id: 'records',
      label: 'السجل المشترك',
      mobileLabel: 'السجل',
      icon: ClipboardList,
      badge: currentUser.role === 'head' && pendingCount > 0 ? pendingCount : undefined,
    },
    { id: 'reports', label: 'التقارير', mobileLabel: 'التقارير', icon: FileText },
    { id: 'settings', label: 'الإعدادات', mobileLabel: 'الإعدادات', icon: Settings },
  ];

  const activeNav = route === 'form' ? 'records' : route;
  const showFab = route === 'home' || route === 'records';

  return (
    <div className="min-h-[100dvh] bg-[#F4F6F9] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop RTL Right Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-l border-slate-200 sticky top-0 h-[100dvh] p-4">
        <div className="flex items-center gap-3 px-2 py-2 mb-5">
          <div className="w-10 h-10 rounded-xl bg-[#0F2A4A] flex items-center justify-center shrink-0">
            <svg viewBox="0 0 48 48" className="w-6 h-6" fill="none" aria-hidden="true">
              <path
                d="M10 34V18L24 10L38 18V34"
                stroke="#FFFFFF"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M7 34H41" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
              <rect x="19" y="23" width="10" height="11" stroke="#60A5FA" strokeWidth="3" />
              <circle cx="24" cy="17" r="2.2" fill="#34D399" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="text-base font-bold text-[#0F2A4A] leading-tight truncate">
              رصد الإنشاءات
            </p>
            <p className="text-[11px] text-slate-500 truncate">المراقبة والمتابعة والتقييم</p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleOpenAddForm}
          className="w-full min-h-[46px] mb-5 rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>إضافة ملاحظة</span>
        </button>

        <nav className="space-y-1 flex-1" aria-label="التنقل الرئيسي">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setRoute(item.id);
                  setHighlightedId(null);
                  window.scrollTo({ top: 0 });
                }}
                className={`w-full flex items-center justify-between px-3.5 min-h-[44px] rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EAF0F7] text-[#0F2A4A]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4.5 h-4.5 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {item.badge !== undefined && (
                  <span className="text-xs font-bold text-amber-700 tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-4 mt-4 border-t border-slate-200 space-y-3">
          <PWAInstallButton variant="sidebar" />

          {!isLiveSupabase ? (
            <div className="space-y-1.5">
              <label
                htmlFor="sidebar-user-switch"
                className="block text-[11px] font-semibold text-slate-500 px-1"
              >
                الحساب النشط (تبديل سريع)
              </label>
              <select
                id="sidebar-user-switch"
                value={currentUser.id}
                onChange={(e) => void handleSwitchUser(e.target.value)}
                className="w-full min-h-[40px] px-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800 focus:outline-none focus:border-[#0F2A4A] cursor-pointer"
              >
                {users.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role === 'head' ? 'رئيس' : 'عضو'})
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="px-2 py-1">
              <p className="text-xs font-bold text-slate-900 truncate">{currentUser.name}</p>
              <p className="text-[11px] text-slate-500 truncate">
                {currentUser.role === 'head' ? 'رئيس القسم' : 'عضو / مهندس'}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center justify-center gap-2 min-h-[40px] rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تسجيل الخروج</span>
          </button>
        </div>
      </aside>

      {/* Mobile Compact Sticky Top Bar (52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] bg-white/95 backdrop-blur-md border-b border-slate-200 px-3.5 flex items-center justify-between gap-2 pt-safe">
        <button
          type="button"
          onClick={() => {
            setRoute('home');
            window.scrollTo({ top: 0 });
          }}
          className="flex items-center gap-2 text-[#0F2A4A] font-bold text-base whitespace-nowrap shrink-0 cursor-pointer"
        >
          <div className="w-7 h-7 rounded-lg bg-[#0F2A4A] flex items-center justify-center">
            <svg viewBox="0 0 48 48" className="w-4 h-4" fill="none" aria-hidden="true">
              <path
                d="M10 34V18L24 10L38 18V34"
                stroke="#FFFFFF"
                strokeWidth="4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path d="M7 34H41" stroke="#FFFFFF" strokeWidth="4" strokeLinecap="round" />
            </svg>
          </div>
          <span>رصد الإنشاءات</span>
        </button>

        {!isLiveSupabase ? (
          <button
            type="button"
            onClick={() => {
              const nextUser =
                currentUser.role === 'head'
                  ? users.find((u) => u.role === 'member')
                  : users.find((u) => u.role === 'head');
              if (nextUser) void handleSwitchUser(nextUser.id);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
            title="اضغط للتبديل بين رئيس القسم والعضو"
          >
            {currentUser.role === 'head' ? (
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F2A4A]" aria-hidden="true" />
            ) : (
              <UserRound className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            )}
            <span>{currentUser.role === 'head' ? 'رئيس القسم' : 'عضو'}</span>
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">
            {currentUser.role === 'head' ? (
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F2A4A]" aria-hidden="true" />
            ) : (
              <UserRound className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
            )}
            <span>{currentUser.role === 'head' ? 'رئيس القسم' : 'عضو'}</span>
          </span>
        )}
      </header>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-[1280px] w-full mx-auto">
        {route === 'home' && (
          <HomeView
            currentUser={currentUser}
            departments={departments}
            observations={observations}
            onAddNew={handleOpenAddForm}
            onOpenRecords={handleOpenRecordsWithFilter}
            onOpenReports={() => setRoute('reports')}
            onViewObservation={handleViewObservation}
          />
        )}

        {route === 'records' && (
          <RecordsView
            currentUser={currentUser}
            departments={departments}
            observations={observations}
            filter={recordsFilter}
            highlightedId={highlightedId}
            onFilterChange={setRecordsFilter}
            onAddNew={handleOpenAddForm}
            onEdit={handleOpenEditForm}
            onDelete={(id) => void handleDeleteObservation(id)}
            onReview={(id, status, note) => void handleReviewObservation(id, status, note)}
          />
        )}

        {route === 'form' && (
          <ObservationFormView
            currentUser={currentUser}
            departments={departments}
            suggestions={suggestions}
            initialObservation={editingObservation}
            onSave={handleSaveObservation}
            onCancel={() => {
              setEditingObservation(null);
              setRoute('records');
            }}
          />
        )}

        {route === 'reports' && (
          <ReportsView
            currentUser={currentUser}
            departments={departments}
            observations={observations}
          />
        )}

        {route === 'settings' && (
          <SettingsView
            isSupabaseMode={isLiveSupabase}
            currentUser={currentUser}
            users={users}
            departments={departments}
            onAddDepartment={handleAddDepartment}
            onUpdateDepartment={handleUpdateDepartment}
            onDeleteDepartment={handleDeleteDepartment}
            onUpdateUser={handleUpdateUser}
            onSwitchUser={(id) => void handleSwitchUser(id)}
            onResetSeed={handleResetSeed}
            onLogout={() => void handleLogout()}
          />
        )}
      </main>

      {/* Mobile Floating Action Button (+ إضافة ملاحظة) */}
      {showFab && (
        <button
          type="button"
          onClick={handleOpenAddForm}
          className="lg:hidden fixed bottom-[78px] left-4 z-30 inline-flex items-center gap-2 px-4 min-h-[48px] rounded-2xl bg-[#0F2A4A] hover:bg-[#173A64] text-white text-sm font-bold shadow-lg shadow-[#0F2A4A]/25 active:scale-[0.97] transition-transform cursor-pointer"
        >
          <Plus className="w-5 h-5" aria-hidden="true" />
          <span>إضافة ملاحظة</span>
        </button>
      )}

      {/* Mobile Fixed Bottom Tab Bar (64px) */}
      {route !== 'form' && (
        <nav
          aria-label="التنقل السفلي"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-slate-200 pb-safe"
        >
          <div className="grid grid-cols-4 h-[64px]">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setRoute(item.id);
                    setHighlightedId(null);
                    window.scrollTo({ top: 0 });
                  }}
                  className={`relative flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer transition-colors ${
                    active ? 'text-[#0F2A4A]' : 'text-slate-500'
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" strokeWidth={active ? 2.4 : 2} aria-hidden="true" />
                    {item.badge !== undefined && (
                      <span className="absolute -top-1.5 -left-2.5 min-w-[16px] h-[16px] px-1 rounded-full bg-amber-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className={`text-[11px] leading-none ${active ? 'font-bold' : 'font-medium'}`}>
                    {item.mobileLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className="fixed top-16 lg:top-5 left-1/2 -translate-x-1/2 z-50 bg-[#0F2A4A] text-white text-xs sm:text-sm font-semibold px-5 py-2.5 rounded-xl shadow-lg whitespace-nowrap max-w-[92vw] truncate"
        >
          {toast}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
