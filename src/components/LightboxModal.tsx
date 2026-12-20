import { useEffect } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import type { ObservationImage } from '../types';
import { SafeImage } from './SafeImage';

interface LightboxModalProps {
  images: ObservationImage[];
  activeIndex: number;
  title?: string;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
}

export function LightboxModal({
  images,
  activeIndex,
  title,
  onClose,
  onSelectIndex,
}: LightboxModalProps) {
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft' && activeIndex < images.length - 1) {
        onSelectIndex(activeIndex + 1);
      }
      if (e.key === 'ArrowRight' && activeIndex > 0) {
        onSelectIndex(activeIndex - 1);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeIndex, images.length, onClose, onSelectIndex]);

  const current = images[activeIndex];
  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col justify-between p-4"
      role="dialog"
      aria-modal="true"
      aria-label="معاينة الصورة"
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          {title && <p className="text-sm font-semibold truncate">{title}</p>}
          <p className="text-xs text-slate-300 tabular-nums">
            صورة {activeIndex + 1} من {images.length}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          aria-label="إغلاق المعاينة"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div
        className="relative flex-1 flex items-center justify-center my-4 min-h-0"
        onClick={(e) => e.stopPropagation()}
      >
        <SafeImage
          src={current.dataUrl}
          alt={current.name}
          className="max-h-full max-w-full object-contain rounded-xl"
        />

        {images.length > 1 && (
          <>
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => onSelectIndex(activeIndex - 1)}
              className="absolute right-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-slate-900/70 text-white disabled:opacity-30 hover:bg-slate-900 transition-colors cursor-pointer"
              aria-label="الصورة السابقة"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
            <button
              type="button"
              disabled={activeIndex === images.length - 1}
              onClick={() => onSelectIndex(activeIndex + 1)}
              className="absolute left-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-slate-900/70 text-white disabled:opacity-30 hover:bg-slate-900 transition-colors cursor-pointer"
              aria-label="الصورة التالية"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
          </>
        )}
      </div>

      {images.length > 1 && (
        <div
          className="flex items-center justify-center gap-2 overflow-x-auto pb-safe"
          onClick={(e) => e.stopPropagation()}
        >
          {images.map((img, idx) => (
            <button
              key={img.id}
              type="button"
              onClick={() => onSelectIndex(idx)}
              className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-opacity ${
                idx === activeIndex ? 'border-white opacity-100' : 'border-transparent opacity-60'
              }`}
            >
              <SafeImage src={img.dataUrl} alt={img.name} className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
