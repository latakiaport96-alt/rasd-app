import { useState, type FormEvent } from 'react';
import {
  Check,
  Database,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Department, User } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface SettingsViewProps {
  isSupabaseMode: boolean;
  currentUser: User;
  users: User[];
  departments: Department[];
  onAddDepartment: (name: string, code: string) => Promise<void>;
  onUpdateDepartment: (id: string, name: string) => Promise<void>;
  onDeleteDepartment: (id: string) => Promise<{ ok: boolean; error?: string }>;
  onUpdateUser: (userId: string, name: string, title: string) => Promise<void>;
  onLogout: () => void;
}

export function SettingsView({
  isSupabaseMode,
  currentUser,
  users,
  departments,
  onAddDepartment,
  onUpdateDepartment,
  onDeleteDepartment,
  onUpdateUser,
  onLogout,
}: SettingsViewProps) {
  const [newDeptName, setNewDeptName] = useState('');
  const [newDeptCode, setNewDeptCode] = useState('');
  const [deptMessage, setDeptMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  const [editingDeptId, setEditingDeptId] = useState<string | null>(null);
  const [editingDeptName, setEditingDeptName] = useState('');

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editingUserName, setEditingUserName] = useState('');
  const [editingUserTitle, setEditingUserTitle] = useState('');

  const canManageDepartments = currentUser.role === 'head';

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    setDeptMessage(null);
    if (!newDeptName.trim()) {
      setDeptMessage({ type: 'error', text: 'يرجى إدخال اسم القسم الجديد.' });
      return;
    }
    try {
      await onAddDepartment(newDeptName, newDeptCode || 'DEP');
      setNewDeptName('');
      setNewDeptCode('');
      setDeptMessage({ type: 'ok', text: 'تمت إضافة القسم بنجاح وسيظهر في القوائم والتقارير.' });
    } catch (err) {
      setDeptMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'تعذر إضافة القسم.',
      });
    }
  };

  const handleDeleteDept = async (id: string) => {
    setDeptMessage(null);
    const res = await onDeleteDepartment(id);
    if (!res.ok) {
      setDeptMessage({ type: 'error', text: res.error ?? 'تعذر حذف القسم.' });
    } else {
      setDeptMessage({ type: 'ok', text: 'تم حذف القسم.' });
    }
  };

  return (
    <div className="space-y-6 pb-24 lg:pb-10 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">الإعدادات وإدارة الفريق</h1>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          إدارة الأقسام الرئيسية وبيانات أعضاء الفريق وحسابك الشخصي.
        </p>
      </div>

      {/* Active account */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">الحساب النشط</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {currentUser.name} · {currentUser.email} ·{' '}
            {currentUser.role === 'head' ? 'رئيس القسم' : 'عضو / مهندس'}
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="px-4 min-h-[40px] rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
        >
          تسجيل الخروج
        </button>
      </section>

      {/* Departments Management */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">الأقسام الرئيسية</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {canManageDepartments
              ? 'أضف أقساماً جديدة لتظهر تلقائياً في نموذج الرصد، السجل المشترك، وتقارير واتساب وWord.'
              : 'إدارة الأقسام متاحة لرئيس القسم فقط.'}
          </p>
        </div>

        <div className="divide-y divide-slate-100">
          {departments.map((dept) => (
            <div key={dept.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
              {editingDeptId === dept.id ? (
                <div className="flex flex-1 items-center gap-2">
                  <input
                    type="text"
                    value={editingDeptName}
                    onChange={(e) => setEditingDeptName(e.target.value)}
                    className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#0F2A4A] text-sm focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (editingDeptName.trim()) {
                        void onUpdateDepartment(dept.id, editingDeptName);
                      }
                      setEditingDeptId(null);
                    }}
                    className="px-3.5 min-h-[42px] rounded-xl bg-[#0F2A4A] text-white text-xs font-bold cursor-pointer inline-flex items-center gap-1"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>حفظ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingDeptId(null)}
                    className="px-3 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    إلغاء
                  </button>
                </div>
              ) : (
                <>
                  <div>
                    <p className="text-sm font-bold text-slate-900">{dept.name}</p>
                    <p className="text-[11px] font-mono text-slate-500">{dept.code}</p>
                  </div>
                  {canManageDepartments && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingDeptId(dept.id);
                          setEditingDeptName(dept.name);
                        }}
                        className="px-3 min-h-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        تعديل الاسم
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteDept(dept.id)}
                        className="min-w-[38px] min-h-[38px] rounded-lg border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-500 flex items-center justify-center cursor-pointer"
                        aria-label={`حذف قسم ${dept.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        {canManageDepartments && (
          <form
            onSubmit={(e) => void handleAddDepartment(e)}
            className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              value={newDeptName}
              onChange={(e) => setNewDeptName(e.target.value)}
              placeholder="اسم القسم الجديد (مثال: السلامة المهنية)"
              className="flex-1 min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            />
            <input
              type="text"
              value={newDeptCode}
              onChange={(e) => setNewDeptCode(e.target.value.slice(0, 5))}
              placeholder="رمز (HSE)"
              dir="ltr"
              className="sm:w-28 min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            />
            <button
              type="submit"
              className="min-h-[46px] px-5 rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>إضافة قسم</span>
            </button>
          </form>
        )}

        {deptMessage && (
          <p
            role="status"
            className={`text-xs font-semibold ${
              deptMessage.type === 'ok' ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {deptMessage.text}
          </p>
        )}
      </section>

      {/* Team Members Management */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <h2 className="text-base font-bold text-slate-900">أعضاء الفريق المسجلون</h2>

        <div className="divide-y divide-slate-100">
          {users.map((user) => {
            const canEditUser = currentUser.role === 'head' || currentUser.id === user.id;
            return (
              <div key={user.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                {editingUserId === user.id ? (
                  <div className="flex flex-col sm:flex-row flex-1 gap-2">
                    <input
                      type="text"
                      value={editingUserName}
                      onChange={(e) => setEditingUserName(e.target.value)}
                      placeholder="الاسم"
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-[#0F2A4A] text-sm focus:outline-none"
                    />
                    <input
                      type="text"
                      value={editingUserTitle}
                      onChange={(e) => setEditingUserTitle(e.target.value)}
                      placeholder="المسمى الوظيفي"
                      className="flex-1 min-h-[42px] px-3 rounded-xl border border-slate-300 text-sm focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (editingUserName.trim()) {
                            void onUpdateUser(user.id, editingUserName.trim(), editingUserTitle.trim());
                          }
                          setEditingUserId(null);
                        }}
                        className="px-4 min-h-[42px] rounded-xl bg-[#0F2A4A] text-white text-xs font-bold cursor-pointer"
                      >
                        حفظ
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingUserId(null)}
                        className="px-3 min-h-[42px] rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 cursor-pointer"
                      >
                        إلغاء
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div>
                      <p className="text-sm font-bold text-slate-900">{user.name}</p>
                      <p className="text-xs text-slate-500">
                        {user.title} · {user.role === 'head' ? 'رئيس القسم' : 'عضو'}
                      </p>
                    </div>
                    {canEditUser && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingUserId(user.id);
                          setEditingUserName(user.name);
                          setEditingUserTitle(user.title);
                        }}
                        className="px-3 min-h-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        تعديل
                      </button>
                    )}
                  </>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Database Backend Status & PWA Install */}
      <section className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Database
            className={`w-5 h-5 mt-0.5 shrink-0 ${
              isSupabaseMode ? 'text-emerald-700' : 'text-slate-500'
            }`}
            aria-hidden="true"
          />
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              {isSupabaseMode
                ? 'متصل بـ Supabase (PostgreSQL + Auth + Storage)'
                : 'وضع التخزين المحلي (بانتظار ضبط مفاتيح Supabase)'}
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              {isSupabaseMode
                ? 'تتم مزامنة الملاحظات والصور بين جميع أعضاء الفريق مع تطبيق سياسات RLS.'
                : 'للمزامنة بين جميع الهواتف: أضف VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY في إعدادات البيئة.'}
            </p>
          </div>
        </div>

        <div className="shrink-0">
          <PWAInstallButton variant="compact" />
        </div>
      </section>
    </div>
  );
}
