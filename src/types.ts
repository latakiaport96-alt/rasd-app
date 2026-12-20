export type UserRole = 'head' | 'member';

export interface User {
  id: string;
  name: string;
  title: string;
  email: string;
  password: string; // Demo password for initial local prototype (replace with Supabase Auth)
  role: UserRole;
  departmentId?: string;
}

export interface Department {
  id: string;
  name: string;
  code: string;
  createdAt: string;
}

export type ObservationStatus = 'pending_review' | 'approved' | 'needs_edit';

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracy?: number;
  capturedAt: string;
}

export interface ObservationImage {
  id: string;
  dataUrl: string; // Compressed JPEG Data URL (local mode) or public Storage URL (Supabase mode)
  storagePath?: string; // Path inside Supabase Storage bucket "observation-photos"
  name: string;
  sizeBytes?: number;
  width?: number;
  height?: number;
}

export interface FieldObservation {
  id: string;
  departmentId: string;
  projectName: string;
  contractorName: string;
  supervisorEngineer: string;
  noteText: string;
  locationText: string;
  coordinates: GeoCoordinates | null;
  images: ObservationImage[];
  observerId: string;
  observerName: string;
  createdAt: string; // ISO string
  updatedAt: string; // ISO string
  observationDate: string; // YYYY-MM-DD (local date for reliable filtering & reporting)
  status: ObservationStatus;
  reviewedBy?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  reviewNote?: string;
}

export interface NewObservationInput {
  departmentId: string;
  projectName: string;
  contractorName: string;
  supervisorEngineer: string;
  noteText: string;
  locationText: string;
  coordinates: GeoCoordinates | null;
  images: ObservationImage[];
  observationDate: string;
}

export interface AutocompleteSuggestions {
  projects: string[];
  contractors: string[];
  supervisors: string[];
}

export type AppRoute = 'home' | 'records' | 'form' | 'reports' | 'settings';

export const STATUS_META: Record<
  ObservationStatus,
  {
    label: string;
    shortLabel: string;
    textClass: string;
    surfaceClass: string;
    borderClass: string;
    hex: string;
  }
> = {
  approved: {
    label: 'معتمدة',
    shortLabel: 'معتمدة',
    textClass: 'text-emerald-700',
    surfaceClass: 'bg-emerald-50',
    borderClass: 'border-emerald-200',
    hex: '#15803D',
  },
  pending_review: {
    label: 'بانتظار المراجعة',
    shortLabel: 'قيد المراجعة',
    textClass: 'text-amber-700',
    surfaceClass: 'bg-amber-50',
    borderClass: 'border-amber-200',
    hex: '#B45309',
  },
  needs_edit: {
    label: 'تحتاج تعديل',
    shortLabel: 'تحتاج تعديل',
    textClass: 'text-red-700',
    surfaceClass: 'bg-red-50',
    borderClass: 'border-red-200',
    hex: '#B91C1C',
  },
};
