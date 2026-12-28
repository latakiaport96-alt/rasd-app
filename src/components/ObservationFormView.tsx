import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  Loader2,
  MapPin,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AutocompleteSuggestions,
  Department,
  FieldObservation,
  GeoCoordinates,
  NewObservationInput,
  ObservationImage,
  User,
} from '../types';
import { toLocalDateKey } from '../utils/dateUtils';
import { compressImageFile, formatFileSize } from '../utils/imageCompression';
import { SafeImage } from './SafeImage';

const MAX_IMAGES = 5;

interface ObservationFormViewProps {
  currentUser: User;
  departments: Department[];
  suggestions: AutocompleteSuggestions;
  initialObservation?: FieldObservation | null;
  onSave: (input: NewObservationInput, existingId?: string) => Promise<void>;
  onCancel: () => void;
}

export function ObservationFormView({
  currentUser,
  departments,
  suggestions,
  initialObservation,
  onSave,
  onCancel,
}: ObservationFormViewProps) {
  const isEditing = Boolean(initialObservation);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [departmentId, setDepartmentId] = useState(
    initialObservation?.departmentId ?? currentUser.departmentId ?? departments[0]?.id ?? ''
  );

  useEffect(() => {
    if (!departmentId && departments.length > 0) {
      setDepartmentId(currentUser.departmentId ?? departments[0].id);
    }
  }, [departmentId, departments, currentUser.departmentId]);
  const [observationDate, setObservationDate] = useState(
    initialObservation?.observationDate ?? toLocalDateKey()
  );
  const [projectName, setProjectName] = useState(initialObservation?.projectName ?? '');
  const [contractorName, setContractorName] = useState(initialObservation?.contractorName ?? '');
  const [supervisorEngineer, setSupervisorEngineer] = useState(
    initialObservation?.supervisorEngineer ?? ''
  );
  const [noteText, setNoteText] = useState(initialObservation?.noteText ?? '');
  const [locationText, setLocationText] = useState(initialObservation?.locationText ?? '');
  const [coordinates, setCoordinates] = useState<GeoCoordinates | null>(
    initialObservation?.coordinates ?? null
  );
  const [images, setImages] = useState<ObservationImage[]>(initialObservation?.images ?? []);

  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState('');
  const [isCompressing, setIsCompressing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const handleCaptureGPS = () => {
    setGeoError('');
    if (!('geolocation' in navigator)) {
      setGeoError('المتصفح الحالي لا يدعم تحديد الموقع الجغرافي (GPS).');
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: Math.round(position.coords.accuracy),
          capturedAt: new Date().toISOString(),
        });
        setIsLocating(false);
      },
      (err) => {
        setIsLocating(false);
        if (err.code === err.PERMISSION_DENIED) {
          setGeoError('تم رفض صلاحية الموقع. يرجى السماح بالوصول إلى الموقع من إعدادات المتصفح.');
        } else {
          setGeoError('تعذر التقاط الإحداثيات الحالية. تأكد من تفعيل GPS وحاول مجدداً.');
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  const handleFilesSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;

    const remaining = MAX_IMAGES - images.length;
    if (remaining <= 0) {
      setFormError(`الحد الأقصى للصور المرفقة هو ${MAX_IMAGES} صور.`);
      e.target.value = '';
      return;
    }

    const selected = Array.from(fileList).slice(0, remaining);
    setFormError('');
    setIsCompressing(true);

    try {
      const compressed: ObservationImage[] = [];
      for (const file of selected) {
        if (!file.type.startsWith('image/')) continue;
        const result = await compressImageFile(file, { maxDimension: 1280, quality: 0.72 });
        compressed.push(result);
      }
      setImages((prev) => [...prev, ...compressed].slice(0, MAX_IMAGES));
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'حدث خطأ أثناء ضغط الصورة.');
    } finally {
      setIsCompressing(false);
      e.target.value = '';
    }
  };

  const handleRemoveImage = (id: string) => {
    setImages((prev) => prev.filter((img) => img.id !== id));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');

    if (!departmentId) {
      setFormError('يرجى اختيار القسم الرئيسي.');
      return;
    }
    if (!projectName.trim()) {
      setFormError('يرجى إدخال اسم المشروع.');
      return;
    }
    if (!contractorName.trim()) {
      setFormError('يرجى إدخال اسم الشركة المنفذة.');
      return;
    }
    if (!supervisorEngineer.trim()) {
      setFormError('يرجى إدخال اسم المهندس المشرف.');
      return;
    }
    if (!noteText.trim()) {
      setFormError('يرجى كتابة نص الملاحظة المرصودة.');
      return;
    }
    if (images.length === 0) {
      setFormError('يرجى إرفاق صورة ميدانية واحدة على الأقل (من 1 إلى 5 صور).');
      return;
    }

    setIsSaving(true);
    try {
      await onSave(
        {
          departmentId,
          projectName,
          contractorName,
          supervisorEngineer,
          noteText,
          locationText,
          coordinates,
          images,
          observationDate,
        },
        initialObservation?.id
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ الملاحظة.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto pb-28 lg:pb-10">
      {/* Header */}
      <div className="flex items-center gap-3 mb-5">
        <button
          type="button"
          onClick={onCancel}
          className="min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 bg-white flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
          aria-label="رجوع"
        >
          <ArrowRight className="w-5 h-5" />
        </button>
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {isEditing ? 'تعديل الملاحظة الميدانية' : 'إضافة ملاحظة ميدانية جديدة'}
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            الراصد: {initialObservation?.observerName ?? currentUser.name}
          </p>
        </div>
      </div>

      {/* Review note banner if editing a rejected/needs_edit observation */}
      {initialObservation?.status === 'needs_edit' && initialObservation.reviewNote && (
        <div className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200">
          <p className="text-xs font-bold text-red-700 mb-1">
            ملاحظة رئيس القسم المطلوب معالجتها:
          </p>
          <p className="text-sm text-slate-800">{initialObservation.reviewNote}</p>
        </div>
      )}

      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-5">
        {/* Section 1: Basic Info */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#0F2A4A]">بيانات المشروع والقسم</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="obs-dept" className="block text-sm font-semibold text-slate-700 mb-1.5">
                القسم الرئيسي <span className="text-red-600">*</span>
              </label>
              <select
                id="obs-dept"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
              >
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="obs-date" className="block text-sm font-semibold text-slate-700 mb-1.5">
                تاريخ الرصد
              </label>
              <input
                id="obs-date"
                type="date"
                value={observationDate}
                onChange={(e) => setObservationDate(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
              />
            </div>
          </div>

          <div>
            <label htmlFor="obs-project" className="block text-sm font-semibold text-slate-700 mb-1.5">
              اسم المشروع <span className="text-red-600">*</span>
            </label>
            <input
              id="obs-project"
              type="text"
              list="projects-list"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              placeholder="ابدأ الكتابة أو اختر من المشاريع السابقة"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            />
            <datalist id="projects-list">
              {suggestions.projects.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="obs-contractor" className="block text-sm font-semibold text-slate-700 mb-1.5">
                الشركة المنفذة <span className="text-red-600">*</span>
              </label>
              <input
                id="obs-contractor"
                type="text"
                list="contractors-list"
                value={contractorName}
                onChange={(e) => setContractorName(e.target.value)}
                placeholder="اسم الشركة المقاولة"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
              />
              <datalist id="contractors-list">
                {suggestions.contractors.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>

            <div>
              <label htmlFor="obs-supervisor" className="block text-sm font-semibold text-slate-700 mb-1.5">
                المهندس المشرف <span className="text-red-600">*</span>
              </label>
              <input
                id="obs-supervisor"
                type="text"
                list="supervisors-list"
                value={supervisorEngineer}
                onChange={(e) => setSupervisorEngineer(e.target.value)}
                placeholder="م. ..."
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
              />
              <datalist id="supervisors-list">
                {suggestions.supervisors.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>
          </div>
        </section>

        {/* Section 2: Note & Location */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <h2 className="text-sm font-bold text-[#0F2A4A]">تفاصيل الملاحظة والموقع</h2>

          <div>
            <label htmlFor="obs-note" className="block text-sm font-semibold text-slate-700 mb-1.5">
              نص الملاحظة المرصودة <span className="text-red-600">*</span>
            </label>
            <textarea
              id="obs-note"
              rows={4}
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              placeholder="اكتب وصفاً هندسياً واضحاً للملاحظة، الإجراء المطلوب، أو التوصية..."
              className="w-full p-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A] resize-y"
            />
          </div>

          <div>
            <label htmlFor="obs-location" className="block text-sm font-semibold text-slate-700 mb-1.5">
              وصف الموقع النصي
            </label>
            <input
              id="obs-location"
              type="text"
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder="مثال: البوابة الشمالية — المحور B4، الطابق الثاني"
              className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
            />
          </div>

          <div className="pt-1 flex flex-col sm:flex-row sm:items-center gap-3">
            <button
              type="button"
              onClick={handleCaptureGPS}
              disabled={isLocating}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[46px] rounded-xl border border-[#0F2A4A] bg-[#F3F7FB] hover:bg-[#E8EFF7] text-[#0F2A4A] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {isLocating ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <MapPin className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {isLocating
                  ? 'جاري تحديد الموقع...'
                  : coordinates
                    ? 'تحديث الموقع الجغرافي (GPS)'
                    : 'التقاط الموقع الجغرافي (GPS)'}
              </span>
            </button>

            {coordinates && (
              <div className="flex items-center justify-between sm:justify-start gap-3 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 flex-1">
                <div className="font-mono tabular-nums" dir="ltr">
                  {coordinates.latitude.toFixed(5)}, {coordinates.longitude.toFixed(5)}
                  {coordinates.accuracy ? ` (±${coordinates.accuracy}m)` : ''}
                </div>
                <button
                  type="button"
                  onClick={() => setCoordinates(null)}
                  className="text-red-600 hover:text-red-700 font-semibold cursor-pointer whitespace-nowrap"
                >
                  حذف
                </button>
              </div>
            )}
          </div>
          {geoError && (
            <p className="text-xs font-semibold text-red-700" role="alert">
              {geoError}
            </p>
          )}
        </section>

        {/* Section 3: Photos (1 to 5, compressed via Canvas) */}
        <section className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
          <div className="flex items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0F2A4A]">
                الصور المرفقة <span className="text-red-600">*</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                من 1 إلى 5 صور · يتم ضغط الصور تلقائياً قبل الحفظ لتقليل الحجم
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-600 tabular-nums shrink-0">
              {images.length} / {MAX_IMAGES}
            </span>
          </div>

          <input
            ref={cameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={(e) => void handleFilesSelected(e)}
            className="hidden"
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={(e) => void handleFilesSelected(e)}
            className="hidden"
          />

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={images.length >= MAX_IMAGES || isCompressing}
              onClick={() => cameraInputRef.current?.click()}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Camera className="w-4 h-4 text-[#0F2A4A]" aria-hidden="true" />
              <span>التقاط بالكاميرا</span>
            </button>

            <button
              type="button"
              disabled={images.length >= MAX_IMAGES || isCompressing}
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[48px] px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4 text-[#0F2A4A]" aria-hidden="true" />
              <span>اختيار من المعرض</span>
            </button>
          </div>

          {isCompressing && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#0F2A4A]">
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>جاري ضغط الصور وتجهيزها...</span>
            </div>
          )}

          {images.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-1">
              {images.map((img) => (
                <div
                  key={img.id}
                  className="relative rounded-xl overflow-hidden border border-slate-200 bg-slate-100 aspect-[4/3]"
                >
                  <SafeImage src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-slate-950/75 via-slate-950/35 to-transparent p-2 flex items-end justify-between gap-2">
                    <span className="text-[11px] font-mono text-white tabular-nums truncate" dir="ltr">
                      {formatFileSize(img.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleRemoveImage(img.id)}
                      className="min-w-[34px] min-h-[34px] rounded-lg bg-red-600 hover:bg-red-700 text-white flex items-center justify-center cursor-pointer shrink-0"
                      aria-label="حذف الصورة"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {formError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm font-semibold text-red-700" role="alert">
            {formError}
          </div>
        )}

        {/* Desktop submit bar */}
        <div className="hidden sm:flex items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-5 min-h-[46px] rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-sm font-semibold text-slate-700 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={isSaving || isCompressing}
            className="px-7 min-h-[46px] rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] disabled:opacity-60 text-sm font-bold text-white flex items-center gap-2 cursor-pointer"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isSaving
                ? 'جاري الحفظ ورفع الصور...'
                : isEditing
                  ? 'حفظ التعديلات'
                  : 'حفظ وإرسال للمراجعة'}
            </span>
          </button>
        </div>

        {/* Mobile sticky thumb-zone submit bar */}
        <div className="sm:hidden fixed bottom-0 left-0 right-0 z-30 p-3 pb-safe bg-white/95 backdrop-blur-md border-t border-slate-200 flex items-center gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="px-4 min-h-[48px] rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 cursor-pointer shrink-0"
          >
            إلغاء
          </button>
          <button
            type="submit"
            disabled={isSaving || isCompressing}
            className="flex-1 min-h-[48px] rounded-xl bg-[#0F2A4A] disabled:opacity-60 text-sm font-bold text-white flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isSaving ? 'جاري الحفظ...' : isEditing ? 'حفظ التعديلات' : 'حفظ الملاحظة'}
            </span>
          </button>
        </div>
      </form>
    </div>
  );
}
