import {
  ArrowLeft,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileText,
  Plus,
  AlertCircle,
  MapPin,
} from 'lucide-react';
import type { Department, FieldObservation, ObservationStatus, User } from '../types';
import { formatArabicDate, formatShortTime, toLocalDateKey } from '../utils/dateUtils';
import { SafeImage } from './SafeImage';
import { StatusLabel } from './StatusLabel';

interface HomeViewProps {
  currentUser: User;
  departments: Department[];
  observations: FieldObservation[];
  onAddNew: () => void;
  onOpenRecords: (filter?: { departmentId?: string; status?: ObservationStatus | 'all'; date?: string }) => void;
  onOpenReports: () => void;
  onViewObservation: (id: string) => void;
}

export function HomeView({
  currentUser,
  departments,
  observations,
  onAddNew,
  onOpenRecords,
  onOpenReports,
  onViewObservation,
}: HomeViewProps) {
  const todayKey = toLocalDateKey();
  const todayObservations = observations.filter((o) => o.observationDate === todayKey);

  const totalToday = todayObservations.length;
  const approvedToday = todayObservations.filter((o) => o.status === 'approved').length;
  const pendingToday = todayObservations.filter((o) => o.status === 'pending_review').length;
  const totalPendingAll = observations.filter((o) => o.status === 'pending_review').length;
  const needsEditMine = observations.filter(
    (o) =>
      o.status === 'needs_edit' &&
      (currentUser.role === 'head' || o.observerId === currentUser.id)
  ).length;

  const deptMap = new Map(departments.map((d) => [d.id, d.name]));

  const maxDeptCount = Math.max(
    1,
    ...departments.map((dept) => todayObservations.filter((o) => o.departmentId === dept.id).length)
  );

  const recentObservations = observations.slice(0, 4);

  return (
    <div className="space-y-6 pb-24 lg:pb-8">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            {formatArabicDate(todayKey)}
          </p>
          <h1 className="text-2xl font-bold text-slate-900 mt-1">
            مرحباً، {currentUser.name}
          </h1>
        </div>

        <div className="hidden sm:flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onOpenReports}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-800 transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <FileText className="w-4 h-4 text-[#0F2A4A]" aria-hidden="true" />
            <span>إصدار التقارير</span>
          </button>
          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة ملاحظة</span>
          </button>
        </div>
      </div>

      {/* Attention notice for head or member if items need action */}
      {((currentUser.role === 'head' && totalPendingAll > 0) ||
        (currentUser.role === 'member' && needsEditMine > 0)) && (
        <button
          type="button"
          onClick={() =>
            onOpenRecords({
              status: currentUser.role === 'head' ? 'pending_review' : 'needs_edit',
            })
          }
          className="w-full text-right flex items-center justify-between gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 hover:bg-amber-100/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            {currentUser.role === 'head' ? (
              <Clock className="w-5 h-5 text-amber-700 shrink-0" aria-hidden="true" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-700 shrink-0" aria-hidden="true" />
            )}
            <span className="text-sm font-semibold text-slate-900">
              {currentUser.role === 'head'
                ? `يوجد ${totalPendingAll} ملاحظة بانتظار المراجعة والاعتماد`
                : `يوجد ${needsEditMine} ملاحظة تتطلب تعديلاً بناءً على توجيه رئيس القسم`}
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F2A4A] whitespace-nowrap shrink-0">
            عرض
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </span>
        </button>
      )}

      {/* Today's summary stats */}
      <section aria-label="ملخص ملاحظات اليوم">
        <div className="grid grid-cols-3 gap-3 sm:gap-4">
          <button
            type="button"
            onClick={() => onOpenRecords({ date: todayKey, status: 'all' })}
            className="text-right bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-slate-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-slate-500">
              <span className="text-xs sm:text-sm font-medium">ملاحظات اليوم</span>
              <ClipboardList className="w-4 h-4 shrink-0 text-[#0F2A4A]" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-slate-900 tabular-nums mt-2">
              {totalToday}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1 tabular-nums">
              الإجمالي الكلي: {observations.length}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onOpenRecords({ date: todayKey, status: 'approved' })}
            className="text-right bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-emerald-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-emerald-700">
              <span className="text-xs sm:text-sm font-medium">المعتمدة</span>
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-emerald-700 tabular-nums mt-2">
              {approvedToday}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1">جاهزة لتقرير اليوم</p>
          </button>

          <button
            type="button"
            onClick={() => onOpenRecords({ date: todayKey, status: 'pending_review' })}
            className="text-right bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 hover:border-amber-300 transition-colors cursor-pointer"
          >
            <div className="flex items-center justify-between text-amber-700">
              <span className="text-xs sm:text-sm font-medium">بانتظار المراجعة</span>
              <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
            </div>
            <p className="text-2xl sm:text-3xl font-bold text-amber-700 tabular-nums mt-2">
              {pendingToday}
            </p>
            <p className="text-[11px] sm:text-xs text-slate-500 mt-1">تنتظر قرار القسم</p>
          </button>
        </div>
      </section>

      {/* Main 2-column grid on desktop */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Distribution by Department */}
        <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">توزيع ملاحظات اليوم حسب الأقسام</h2>
            <span className="text-xs text-slate-500 tabular-nums">{totalToday} اليوم</span>
          </div>

          <div className="divide-y divide-slate-100">
            {departments.map((dept) => {
              const countToday = todayObservations.filter((o) => o.departmentId === dept.id).length;
              const countApproved = todayObservations.filter(
                (o) => o.departmentId === dept.id && o.status === 'approved'
              ).length;
              const countAll = observations.filter((o) => o.departmentId === dept.id).length;
              const widthPercent = countToday === 0 ? 0 : Math.max(12, (countToday / maxDeptCount) * 100);

              return (
                <button
                  key={dept.id}
                  type="button"
                  onClick={() => onOpenRecords({ departmentId: dept.id })}
                  className="w-full py-3.5 first:pt-1 last:pb-1 text-right hover:bg-slate-50/70 transition-colors cursor-pointer rounded-lg px-1"
                >
                  <div className="flex items-baseline justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold text-slate-900 truncate">
                      {dept.name}
                    </span>
                    <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                      <strong className="text-sm text-slate-900">{countToday}</strong> اليوم · {countAll} إجمالي
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#0F2A4A] transition-all duration-300"
                      style={{ width: `${widthPercent}%` }}
                    />
                  </div>
                  {countToday > 0 && (
                    <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                      معتمد منها اليوم: {countApproved}
                    </p>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Recent observations list */}
        <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">أحدث الملاحظات الميدانية</h2>
            <button
              type="button"
              onClick={() => onOpenRecords()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0F2A4A] hover:underline cursor-pointer min-h-[36px]"
            >
              <span>عرض السجل الكامل</span>
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          {recentObservations.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm text-slate-500 mb-4">لم يتم تسجيل أي ملاحظات ميدانية بعد.</p>
              <button
                type="button"
                onClick={onAddNew}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#0F2A4A] text-white text-sm font-semibold cursor-pointer min-h-[44px]"
              >
                <Plus className="w-4 h-4" />
                <span>إضافة أول ملاحظة</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentObservations.map((obs) => (
                <button
                  key={obs.id}
                  type="button"
                  onClick={() => onViewObservation(obs.id)}
                  className="w-full py-3.5 first:pt-1 last:pb-1 flex items-start gap-3.5 text-right hover:bg-slate-50/80 transition-colors cursor-pointer rounded-xl px-1.5"
                >
                  <div className="w-16 h-16 sm:w-20 sm:h-16 rounded-xl overflow-hidden bg-slate-100 shrink-0">
                    {obs.images[0] ? (
                      <SafeImage
                        src={obs.images[0].dataUrl}
                        alt={obs.projectName}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <MapPin className="w-5 h-5" aria-hidden="true" />
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-bold text-slate-900 truncate">
                        {obs.projectName}
                      </h3>
                      <StatusLabel status={obs.status} compact />
                    </div>
                    <p className="text-xs text-slate-600 line-clamp-1 mt-1">{obs.noteText}</p>
                    <p className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-1.5 flex-wrap">
                      <span>{deptMap.get(obs.departmentId) ?? 'قسم عام'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{obs.observerName}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatShortTime(obs.createdAt)}</span>
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
