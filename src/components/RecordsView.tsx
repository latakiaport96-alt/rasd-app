import { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Department,
  FieldObservation,
  ObservationStatus,
  User,
} from '../types';
import { formatArabicDate, formatArabicDateTime } from '../utils/dateUtils';
import { LightboxModal } from './LightboxModal';
import { SafeImage } from './SafeImage';
import { StatusLabel } from './StatusLabel';

export interface RecordsFilterState {
  departmentId: string;
  status: ObservationStatus | 'all';
  date: string;
  project: string;
  search: string;
}

interface RecordsViewProps {
  currentUser: User;
  departments: Department[];
  observations: FieldObservation[];
  filter: RecordsFilterState;
  highlightedId?: string | null;
  onFilterChange: (next: RecordsFilterState) => void;
  onAddNew: () => void;
  onEdit: (obs: FieldObservation) => void;
  onDelete: (id: string) => void;
  onReview: (id: string, status: 'approved' | 'needs_edit', reviewNote: string) => void;
  onRefresh?: () => Promise<void>;
}

export function RecordsView({
  currentUser,
  departments,
  observations,
  filter,
  highlightedId,
  onFilterChange,
  onAddNew,
  onEdit,
  onDelete,
  onReview,
  onRefresh,
}: RecordsViewProps) {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [reviewTarget, setReviewTarget] = useState<{
    obs: FieldObservation;
    mode: 'approved' | 'needs_edit';
  } | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [reviewError, setReviewError] = useState('');

  const [deleteTarget, setDeleteTarget] = useState<FieldObservation | null>(null);

  const [lightbox, setLightbox] = useState<{
    obs: FieldObservation;
    index: number;
  } | null>(null);

  const deptMap = useMemo(
    () => new Map(departments.map((d) => [d.id, d.name])),
    [departments]
  );

  const projectOptions = useMemo(() => {
    const set = new Set<string>();
    observations.forEach((o) => {
      if (o.projectName) set.add(o.projectName);
    });
    return Array.from(set);
  }, [observations]);

  const filtered = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return observations.filter((obs) => {
      if (filter.departmentId !== 'all' && obs.departmentId !== filter.departmentId) return false;
      if (filter.status !== 'all' && obs.status !== filter.status) return false;
      if (filter.date && obs.observationDate !== filter.date) return false;
      if (filter.project !== 'all' && obs.projectName !== filter.project) return false;
      if (q) {
        const deptName = deptMap.get(obs.departmentId) ?? '';
        const haystack = [
          obs.projectName,
          obs.contractorName,
          obs.supervisorEngineer,
          obs.noteText,
          obs.locationText,
          obs.observerName,
          deptName,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [observations, filter, deptMap]);

  const hasActiveFilters =
    filter.departmentId !== 'all' ||
    filter.status !== 'all' ||
    Boolean(filter.date) ||
    filter.project !== 'all' ||
    Boolean(filter.search.trim());

  const resetFilters = () =>
    onFilterChange({
      departmentId: 'all',
      status: 'all',
      date: '',
      project: 'all',
      search: '',
    });

  const openReviewModal = (obs: FieldObservation, mode: 'approved' | 'needs_edit') => {
    setReviewTarget({ obs, mode });
    setReviewNote(obs.reviewNote ?? '');
    setReviewError('');
  };

  const confirmReview = () => {
    if (!reviewTarget) return;
    if (reviewTarget.mode === 'needs_edit' && !reviewNote.trim()) {
      setReviewError('يرجى كتابة سبب أو تعليق يوضح التعديل المطلوب للعضو.');
      return;
    }
    onReview(reviewTarget.obs.id, reviewTarget.mode, reviewNote);
    setReviewTarget(null);
    setReviewNote('');
  };

  const statusTabs: Array<{ value: ObservationStatus | 'all'; label: string }> = [
    { value: 'all', label: 'الكل' },
    { value: 'pending_review', label: 'بانتظار المراجعة' },
    { value: 'approved', label: 'معتمدة' },
    { value: 'needs_edit', label: 'تحتاج تعديل' },
  ];

  return (
    <div className="space-y-5 pb-24 lg:pb-10">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">سجل الملاحظات المشترك</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1 tabular-nums">
            يعرض جميع ملاحظات الفريق ({filtered.length} من {observations.length})
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {onRefresh && (
            <button
              type="button"
              disabled={isRefreshing}
              onClick={() => {
                setIsRefreshing(true);
                void onRefresh().finally(() => setIsRefreshing(false));
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 transition-colors cursor-pointer min-h-[44px] whitespace-nowrap disabled:opacity-60"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>تحديث</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAddNew}
            className="hidden sm:inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة ملاحظة</span>
          </button>
        </div>
      </div>

      {/* Filters toolbar */}
      <section className="bg-white rounded-2xl border border-slate-200 p-4 space-y-3.5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          {/* Search */}
          <div className="md:col-span-4 relative">
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={filter.search}
              onChange={(e) => onFilterChange({ ...filter, search: e.target.value })}
              placeholder="بحث في المشروع، الشركة، الملاحظة..."
              className="w-full min-h-[44px] pr-10 pl-3.5 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            />
          </div>

          {/* Department filter */}
          <div className="md:col-span-3">
            <select
              aria-label="تصفية حسب القسم"
              value={filter.departmentId}
              onChange={(e) => onFilterChange({ ...filter, departmentId: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            >
              <option value="all">كل الأقسام</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          {/* Project filter */}
          <div className="md:col-span-3">
            <select
              aria-label="تصفية حسب المشروع"
              value={filter.project}
              onChange={(e) => onFilterChange({ ...filter, project: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            >
              <option value="all">كل المشاريع</option>
              {projectOptions.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          {/* Date filter */}
          <div className="md:col-span-2">
            <input
              type="date"
              aria-label="تصفية حسب التاريخ"
              value={filter.date}
              onChange={(e) => onFilterChange({ ...filter, date: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white text-sm text-slate-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            />
          </div>
        </div>

        {/* Status segmented filter buttons */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto max-w-full">
            {statusTabs.map((tab) => {
              const active = filter.status === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => onFilterChange({ ...filter, status: tab.value })}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white text-[#0F2A4A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-semibold text-slate-600 hover:text-[#0F2A4A] px-2 py-1.5 cursor-pointer whitespace-nowrap"
            >
              مسح التصفية
            </button>
          )}
        </div>
      </section>

      {/* Cards grid */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center">
          <p className="text-sm font-semibold text-slate-700">
            لا توجد ملاحظات مطابقة لخيارات البحث الحالية.
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-5">
            جرّب تغيير الفلاتر أو أضف ملاحظة ميدانية جديدة.
          </p>
          <div className="flex items-center justify-center gap-2.5">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 cursor-pointer min-h-[44px]"
              >
                عرض كل الملاحظات
              </button>
            )}
            <button
              type="button"
              onClick={onAddNew}
              className="px-5 py-2.5 rounded-xl bg-[#0F2A4A] text-sm font-semibold text-white cursor-pointer min-h-[44px]"
            >
              إضافة ملاحظة
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filtered.map((obs) => {
            const deptName = deptMap.get(obs.departmentId) ?? 'قسم عام';
            const isHighlighted = obs.id === highlightedId;

            const isOwner = obs.observerId === currentUser.id;
            const canEdit =
              currentUser.role === 'head' ||
              (isOwner && (obs.status === 'pending_review' || obs.status === 'needs_edit'));
            const canDelete =
              currentUser.role === 'head' ||
              (isOwner && obs.status === 'pending_review');

            return (
              <article
                key={obs.id}
                id={`obs-card-${obs.id}`}
                className={`bg-white rounded-2xl border overflow-hidden flex flex-col transition-colors ${
                  isHighlighted ? 'border-[#0F2A4A] ring-2 ring-[#0F2A4A]/15' : 'border-slate-200'
                }`}
              >
                {/* Photo section */}
                {obs.images.length > 0 && (
                  <div className="relative bg-slate-100 aspect-[16/9] overflow-hidden">
                    <SafeImage
                      src={obs.images[0].dataUrl}
                      alt={obs.projectName}
                      onClick={() => setLightbox({ obs, index: 0 })}
                      className="w-full h-full object-cover cursor-pointer hover:scale-[1.01] transition-transform duration-200"
                    />
                    {obs.images.length > 1 && (
                      <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5">
                        {obs.images.slice(1, 4).map((thumb, idx) => (
                          <button
                            key={thumb.id}
                            type="button"
                            onClick={() => setLightbox({ obs, index: idx + 1 })}
                            className="w-11 h-11 rounded-lg overflow-hidden border-2 border-white shadow-sm cursor-pointer"
                            aria-label={`عرض الصورة ${idx + 2}`}
                          >
                            <SafeImage
                              src={thumb.dataUrl}
                              alt={thumb.name}
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                        {obs.images.length > 4 && (
                          <button
                            type="button"
                            onClick={() => setLightbox({ obs, index: 4 })}
                            className="w-11 h-11 rounded-lg bg-slate-900/75 border-2 border-white text-white text-xs font-bold tabular-nums cursor-pointer"
                          >
                            +{obs.images.length - 4}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* Body */}
                <div className="p-4 sm:p-5 flex-1 flex flex-col gap-3">
                  {/* Top metadata line (unboxed) + status */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                        <span className="font-semibold text-[#0F2A4A]">{deptName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatArabicDate(obs.observationDate, false)}
                        </span>
                      </p>
                      <h2 className="text-base font-bold text-slate-900 mt-1 leading-snug">
                        {obs.projectName}
                      </h2>
                    </div>
                    <StatusLabel status={obs.status} />
                  </div>

                  {/* Contractor & Supervisor */}
                  <p className="text-xs text-slate-600 flex items-center gap-1.5 flex-wrap">
                    <span>الشركة: <strong className="font-semibold text-slate-800">{obs.contractorName}</strong></span>
                    <span aria-hidden="true">·</span>
                    <span>المشرف: <strong className="font-semibold text-slate-800">{obs.supervisorEngineer}</strong></span>
                  </p>

                  {/* Note text */}
                  <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                    {obs.noteText}
                  </p>

                  {/* Location & observer */}
                  <div className="space-y-1.5 text-xs text-slate-600 pt-1">
                    {(obs.locationText || obs.coordinates) && (
                      <div className="flex items-start justify-between gap-2 flex-wrap">
                        <span className="inline-flex items-start gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                          <span>{obs.locationText || 'إحداثيات جغرافية مسجلة'}</span>
                        </span>
                        {obs.coordinates && (
                          <a
                            href={`https://maps.google.com/?q=${obs.coordinates.latitude},${obs.coordinates.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-mono text-[11px] text-[#0F2A4A] hover:underline tabular-nums whitespace-nowrap"
                            dir="ltr"
                          >
                            <span>
                              {obs.coordinates.latitude.toFixed(4)}, {obs.coordinates.longitude.toFixed(4)}
                            </span>
                            <ExternalLink className="w-3 h-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    )}

                    <p className="text-slate-500">
                      الراصد: <span className="text-slate-700 font-medium">{obs.observerName}</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatArabicDateTime(obs.createdAt)}</span>
                    </p>
                  </div>

                  {/* Review note block (if reviewed) */}
                  {obs.reviewNote && (
                    <div
                      className={`p-3 rounded-xl border text-xs leading-relaxed ${
                        obs.status === 'approved'
                          ? 'bg-emerald-50/70 border-emerald-200 text-slate-800'
                          : 'bg-red-50/70 border-red-200 text-slate-800'
                      }`}
                    >
                      <p
                        className={`font-bold mb-0.5 ${
                          obs.status === 'approved' ? 'text-emerald-800' : 'text-red-800'
                        }`}
                      >
                        تعليق المراجعة ({obs.reviewedByName ?? 'رئيس القسم'}):
                      </p>
                      <p>{obs.reviewNote}</p>
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div className="mt-auto pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    {/* Head review buttons */}
                    {currentUser.role === 'head' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openReviewModal(obs, 'approved')}
                          className={`inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            obs.status === 'approved'
                              ? 'bg-emerald-700 text-white'
                              : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-200'
                          }`}
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{obs.status === 'approved' ? 'معتمدة' : 'اعتماد'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openReviewModal(obs, 'needs_edit')}
                          className={`inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                            obs.status === 'needs_edit'
                              ? 'bg-red-700 text-white'
                              : 'bg-red-50 text-red-800 hover:bg-red-100 border border-red-200'
                          }`}
                        >
                          <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>طلب تعديل</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400">
                        {isOwner && obs.status === 'approved'
                          ? 'ملاحظة معتمدة (للقراءة فقط)'
                          : isOwner && obs.status === 'needs_edit'
                            ? 'يرجى التعديل وإعادة الإرسال'
                            : !isOwner
                              ? 'ملاحظة زميل (عرض مشترك)'
                              : 'يمكنك التعديل أو الحذف قبل الاعتماد'}
                      </span>
                    )}

                    {/* Edit / Delete actions */}
                    {(canEdit || canDelete) && (
                      <div className="flex items-center gap-1.5">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => onEdit(obs)}
                            className="inline-flex items-center gap-1 px-3 min-h-[40px] rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>تعديل</span>
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(obs)}
                            className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-xl border border-slate-200 hover:bg-red-50 hover:border-red-200 hover:text-red-700 text-slate-500 cursor-pointer"
                            aria-label="حذف الملاحظة"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Review Comment Modal (Head only) */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {reviewTarget.mode === 'approved' ? 'اعتماد الملاحظة الميدانية' : 'طلب تعديل الملاحظة'}
              </h3>
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200">
              <strong className="text-slate-900">{reviewTarget.obs.projectName}</strong>
              <br />
              الراصد: {reviewTarget.obs.observerName}
            </p>

            <div>
              <label htmlFor="review-note-input" className="block text-sm font-semibold text-slate-700 mb-1.5">
                {reviewTarget.mode === 'approved'
                  ? 'تعليق الاعتماد (اختياري)'
                  : 'تفاصيل التعديل المطلوب (إلزامي)'}
              </label>
              <textarea
                id="review-note-input"
                rows={3}
                value={reviewNote}
                onChange={(e) => {
                  setReviewNote(e.target.value);
                  setReviewError('');
                }}
                placeholder={
                  reviewTarget.mode === 'approved'
                    ? 'مثال: معتمدة وتُدرج في تقرير اليوم.'
                    : 'وضح النقاط المطلوب استكمالها أو تعديلها...'
                }
                className="w-full p-3 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
              />
              {reviewError && (
                <p className="mt-1.5 text-xs font-semibold text-red-700">{reviewError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setReviewTarget(null)}
                className="px-4 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={confirmReview}
                className={`px-5 min-h-[44px] rounded-xl text-sm font-bold text-white cursor-pointer ${
                  reviewTarget.mode === 'approved'
                    ? 'bg-emerald-700 hover:bg-emerald-800'
                    : 'bg-red-700 hover:bg-red-800'
                }`}
              >
                {reviewTarget.mode === 'approved' ? 'تأكيد الاعتماد' : 'إرسال طلب التعديل'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm bg-white rounded-2xl border border-slate-200 p-6 shadow-xl space-y-4">
            <h3 className="text-base font-bold text-slate-900">تأكيد حذف الملاحظة</h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              هل أنت متأكد من حذف ملاحظة مشروع <strong>«{deleteTarget.projectName}»</strong>؟ لا يمكن التراجع عن هذا الإجراء.
            </p>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 min-h-[44px] rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  onDelete(deleteTarget.id);
                  setDeleteTarget(null);
                }}
                className="px-5 min-h-[44px] rounded-xl bg-red-700 hover:bg-red-800 text-sm font-bold text-white cursor-pointer"
              >
                حذف نهائي
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Photo Lightbox */}
      {lightbox && (
        <LightboxModal
          images={lightbox.obs.images}
          activeIndex={lightbox.index}
          title={lightbox.obs.projectName}
          onClose={() => setLightbox(null)}
          onSelectIndex={(index) => setLightbox({ ...lightbox, index })}
        />
      )}
    </div>
  );
}
