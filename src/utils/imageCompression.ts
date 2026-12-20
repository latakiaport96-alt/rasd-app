import type { ObservationImage } from '../types';

export interface CompressionOptions {
  maxDimension?: number;
  quality?: number;
}

/**
 * Compresses an uploaded/captured image file using HTML5 Canvas
 * to reduce storage footprint and accelerate future uploads to Supabase Storage.
 */
export async function compressImageFile(
  file: File,
  options: CompressionOptions = {}
): Promise<ObservationImage> {
  const maxDimension = options.maxDimension ?? 1280;
  const quality = options.quality ?? 0.72;

  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('ملف الصورة غير صالح'));
    image.src = dataUrl;
  });

  let { width, height } = img;
  if (width > maxDimension || height > maxDimension) {
    if (width >= height) {
      height = Math.round((height * maxDimension) / width);
      width = maxDimension;
    } else {
      width = Math.round((width * maxDimension) / height);
      height = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('تعذر تهيئة ضغط الصورة في المتصفح');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const compressedUrl = canvas.toDataURL('image/jpeg', quality);
  const base64Length = compressedUrl.length - 'data:image/jpeg;base64,'.length;
  const sizeBytes = Math.round((base64Length * 3) / 4);

  return {
    id: `img_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    dataUrl: compressedUrl,
    name: file.name || `photo_${Date.now()}.jpg`,
    sizeBytes,
    width,
    height,
  };
}

export function formatFileSize(bytes?: number): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
