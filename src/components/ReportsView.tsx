import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  MessageCircle,
} from 'lucide-react';
import {
  exportWordReport,
  generateWhatsAppDailyReport,
} from '../services/reportService';
import type { Department, FieldObservation, User } from '../types';
import { getOffsetDateKey, toLocalDateKey } from '../utils/dateUtils';

interface ReportsViewProps {
  currentUser: User;
  departments: Department[];
  observations: FieldObservation[];
}

export function ReportsView({
  currentUser,
  departments,
  observations,
}: ReportsViewProps) {
  const [activeTab, setActiveTab] = useState<'whatsapp' | 'word'>('whatsapp');

  // WhatsApp daily report state
  const [dailyDate, setDailyDate] = useState(toLocalDateKey());
  const [includeGpsLink, setIncludeGpsLink] = useState(true);
  const [copied, setCopied] = useState(false);

  // Word report state
  const [fromDate, setFromDate] = useState(getOffsetDateKey(-7));
  const [toDate, setToDate] = useState(toLocalDateKey());
  const [onlyApproved, setOnlyApproved] = useState(false);
  const [reportTitle, setReportTitle] = useState('تقرير المتابعة والتقييم الدوري');
  const [isExporting, setIsExporting] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<{ type: 'ok' | 'error'; message: string } | null>(
    null
  );

  const whatsAppReport = useMemo(
    () => generateWhatsAppDailyReport(dailyDate, observations, departments, includeGpsLink),
    [dailyDate, observations, departments, includeGpsLink]
  );

  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(whatsAppReport.text)}`;

  const wordPreviewObservations = useMemo(() => {
    return observations.filter((o) => {
      if (o.observationDate < fromDate || o.observationDate > toDate) return false;
      if (onlyApproved && o.status !== 'approved') return false;
      return true;
    });
  }, [observations, fromDate, toDate, onlyApproved]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(whatsAppReport.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = whatsAppReport.text;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    }
  };

  const applyPresetRange = (preset: 'today' | 'week' | 'month') => {
    const today = toLocalDateKey();
    if (preset === 'today') {
      setFromDate(today);
      setToDate(today);
      setReportTitle('التقرير اليومي للمراقبة والمتابعة والتقييم');
    } else if (preset === 'week') {
      setFromDate(getOffsetDateKey(-6));
      setToDate(today);
      setReportTitle('التقرير الأسبوعي للمراقبة والمتابعة والتقييم');
    } else {
      setFromDate(getOffsetDateKey(-29));
      setToDate(today);
      setReportTitle('التقرير الشهري للمراقبة والمتابعة والتقييم');
    }
    setExportFeedback(null);
  };

  const handleExportWord = async () => {
    setExportFeedback(null);
    if (fromDate > toDate) {
      setExportFeedback({
        type: 'error',
        message: 'تاريخ البداية يجب أن يكون قبل أو مساوياً لتاريخ النهاية.',
      });
      return;
    }

    setIsExporting(true);
    try {
      const result = await exportWordReport({
        fromDate,
        toDate,
        observations,
        departments,
        onlyApproved,
        generatedBy: currentUser,
        reportTitle,
      });
      setExportFeedback({
        type: 'ok',
        message: `تم تنزيل ملف Word بنجاح (${result.count} ملاحظة): ${result.fileName}`,
      });
    } catch (err) {
      setExportFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'تعذر تصدير ملف Word. حاول مرة أخرى.',
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-5 pb-24 lg:pb-10">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">التقارير الرسمية</h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            توليد تقرير واتساب اليومي للملاحظات المعتمدة أو تصدير تقرير دوري بصيغة Word (.docx).
          </p>
        </div>

        {/* Report mode segmented buttons */}
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-xl self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('whatsapp')}
            className={`inline-flex items-center gap-2 px-4 min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'whatsapp'
                ? 'bg-white text-[#0F2A4A] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageCircle className="w-4 h-4" aria-hidden="true" />
            <span>تقرير اليوم (واتساب)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('word')}
            className={`inline-flex items-center gap-2 px-4 min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'word'
                ? 'bg-white text-[#0F2A4A] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>تقرير دوري (Word)</span>
          </button>
        </div>
      </div>

      {activeTab === 'whatsapp' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls */}
          <section className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">إعدادات التقرير اليومي</h2>

            <div>
              <label htmlFor="wa-date" className="block text-sm font-semibold text-slate-700 mb-1.5">
                اختر اليوم
              </label>
              <input
                id="wa-date"
                type="date"
                value={dailyDate}
                onChange={(e) => setDailyDate(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 bg-white text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
              />
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={includeGpsLink}
                onChange={(e) => setIncludeGpsLink(e.target.checked)}
                className="w-4 h-4 accent-[#0F2A4A] rounded"
              />
              <span>إرفاق رابط الإحداثيات الجغرافية (GPS)</span>
            </label>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-500">الملاحظات المعتمدة في اليوم المختار</span>
                <strong className="text-sm text-emerald-700 tabular-nums">
                  {whatsAppReport.totalCount}
                </strong>
              </div>
              {whatsAppReport.departmentCounts.map((dc) => (
                <div key={dc.name} className="flex items-center justify-between text-xs text-slate-600">
                  <span>{dc.name}</span>
                  <span className="tabular-nums font-semibold text-slate-900">{dc.count}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="w-full min-h-[46px] rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" />
                    <span>تم نسخ النص بنجاح</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" aria-hidden="true" />
                    <span>نسخ النص</span>
                  </>
                )}
              </button>

              <a
                href={whatsappShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[46px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors"
              >
                <MessageCircle className="w-4 h-4" aria-hidden="true" />
                <span>مشاركة عبر واتساب</span>
              </a>
            </div>
          </section>

          {/* Formatted text preview */}
          <section className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-base font-bold text-slate-900">معاينة نص الرسالة الجاهزة للإرسال</h2>
              <span className="text-xs text-slate-500">المعتمدة فقط</span>
            </div>

            <pre
              dir="rtl"
              className="whitespace-pre-wrap break-words font-sans text-sm leading-7 text-slate-800 bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 overflow-x-auto"
            >
              {whatsAppReport.text}
            </pre>
          </section>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Word Export Form */}
          <section className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">إعدادات التقرير الأسبوعي / الشهري</h2>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyPresetRange('today')}
                className="px-3 min-h-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                اليوم
              </button>
              <button
                type="button"
                onClick={() => applyPresetRange('week')}
                className="px-3 min-h-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                آخر 7 أيام
              </button>
              <button
                type="button"
                onClick={() => applyPresetRange('month')}
                className="px-3 min-h-[38px] rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                آخر 30 يوماً
              </button>
            </div>

            <div>
              <label htmlFor="word-title" className="block text-sm font-semibold text-slate-700 mb-1.5">
                عنوان التقرير
              </label>
              <input
                id="word-title"
                type="text"
                value={reportTitle}
                onChange={(e) => setReportTitle(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="word-from" className="block text-sm font-semibold text-slate-700 mb-1.5">
                  من تاريخ
                </label>
                <input
                  id="word-from"
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
                />
              </div>

              <div>
                <label htmlFor="word-to" className="block text-sm font-semibold text-slate-700 mb-1.5">
                  إلى تاريخ
                </label>
                <input
                  id="word-to"
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full min-h-[46px] px-3 rounded-xl border border-slate-300 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-[#0F2A4A]/20 focus:border-[#0F2A4A]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-sm text-slate-700 cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={onlyApproved}
                onChange={(e) => setOnlyApproved(e.target.checked)}
                className="w-4 h-4 accent-[#0F2A4A] rounded"
              />
              <span>تضمين الملاحظات «المعتمدة» فقط في التقرير</span>
            </label>

            <button
              type="button"
              disabled={isExporting}
              onClick={() => void handleExportWord()}
              className="w-full min-h-[48px] rounded-xl bg-[#0F2A4A] hover:bg-[#173A64] disabled:opacity-60 text-white text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {isExporting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>جاري إنشاء ملف Word وتضمين الصور...</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" aria-hidden="true" />
                  <span>تصدير ملف Word (.docx)</span>
                </>
              )}
            </button>

            {exportFeedback && (
              <p
                role="status"
                className={`text-xs font-semibold p-3 rounded-xl border ${
                  exportFeedback.type === 'ok'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                    : 'bg-red-50 border-red-200 text-red-700'
                }`}
              >
                {exportFeedback.message}
              </p>
            )}
          </section>

          {/* Word Report Contents Summary */}
          <section className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">محتويات الملف المُصدَّر</h2>
              <p className="text-xs text-slate-500 mt-1">
                يتم إنشاء ملف <span className="font-mono">.docx</span> من اليمين إلى اليسار يتضمن
                ترويسة دائرة الإنشاءات، الملخص الإحصائي، وجداول مفصلة لكل قسم مع الصور المرفقة.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-xs text-slate-500">المشمولة بالتقرير</p>
                <p className="text-xl font-bold text-slate-900 tabular-nums mt-1">
                  {wordPreviewObservations.length}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200">
                <p className="text-xs text-emerald-700">معتمدة</p>
                <p className="text-xl font-bold text-emerald-800 tabular-nums mt-1">
                  {wordPreviewObservations.filter((o) => o.status === 'approved').length}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <p className="text-xs text-amber-700">قيد المراجعة</p>
                <p className="text-xl font-bold text-amber-800 tabular-nums mt-1">
                  {wordPreviewObservations.filter((o) => o.status === 'pending_review').length}
                </p>
              </div>
              <div className="p-3.5 rounded-xl bg-red-50/70 border border-red-200">
                <p className="text-xs text-red-700">تحتاج تعديل</p>
                <p className="text-xl font-bold text-red-800 tabular-nums mt-1">
                  {wordPreviewObservations.filter((o) => o.status === 'needs_edit').length}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 px-2 text-right font-semibold">القسم</th>
                    <th className="py-2.5 px-2 text-center font-semibold">عدد الملاحظات</th>
                    <th className="py-2.5 px-2 text-center font-semibold">الصور المرفقة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {departments.map((dept) => {
                    const deptObs = wordPreviewObservations.filter(
                      (o) => o.departmentId === dept.id
                    );
                    const totalPhotos = deptObs.reduce((sum, o) => sum + o.images.length, 0);
                    return (
                      <tr key={dept.id}>
                        <td className="py-3 px-2 font-semibold text-slate-900">{dept.name}</td>
                        <td className="py-3 px-2 text-center tabular-nums text-slate-700">
                          {deptObs.length}
                        </td>
                        <td className="py-3 px-2 text-center tabular-nums text-slate-700">
                          {totalPhotos}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
