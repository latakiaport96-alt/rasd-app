import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'sidebar' | 'compact';
}

export function PWAInstallButton({ variant = 'sidebar' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={
          variant === 'compact'
            ? 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#0F2A4A] bg-[#EAF0F7] hover:bg-[#DCE6F2] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]'
            : 'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-[#0F2A4A] hover:bg-[#173A64] transition-colors whitespace-nowrap cursor-pointer min-h-[44px]'
        }
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>تثبيت التطبيق</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={
            variant === 'compact'
              ? 'inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#0F2A4A] bg-[#EAF0F7] hover:bg-[#DCE6F2] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]'
              : 'w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-sm font-semibold text-[#0F2A4A] border border-slate-200 bg-white hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer min-h-[44px]'
          }
        >
          <Share className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>تثبيت على آيفون</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
            <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl border border-slate-200">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-slate-900">تثبيت التطبيق على iOS</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                  aria-label="إغلاق"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2 text-sm text-slate-700 leading-relaxed list-decimal list-inside">
                <li>اضغط على زر المشاركة (Share) في شريط متصفح سفاري.</li>
                <li>مرر للأسفل واختر «إضافة إلى الشاشة الرئيسية».</li>
                <li>اضغط على «إضافة» في الزاوية العلوية.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full min-h-[44px] rounded-xl bg-[#0F2A4A] text-white text-sm font-semibold hover:bg-[#173A64] transition-colors cursor-pointer"
              >
                حسناً
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
