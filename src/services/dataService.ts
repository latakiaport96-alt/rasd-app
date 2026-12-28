/**
 * dataService.ts
 * ---------------------------------------------------------------------------
 * طبقة البيانات الموحدة لتطبيق «رصد الإنشاءات» (مدعومة بـ Supabase).
 *
 * الوضع المباشر (Supabase):
 *   يعمل تلقائياً عند ضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.
 *   يستخدم Supabase Auth + PostgreSQL (مع RLS) + Storage ("observation-photos").
 *
 * الوضع المحلي (عند عدم ضبط متغيرات Supabase بعد):
 *   لا يتضمن أي حسابات وهمية أو بيانات دخول افتراضية.
 *   لا يمكن الدخول إلا بعد إنشاء حساب فعلي وتسجيل الدخول بالبريد الإلكتروني وكلمة المرور.
 */

import {
  isSupabaseConfigured,
  OBSERVATION_PHOTOS_BUCKET,
  supabase,
} from '../lib/supabaseClient';
import type {
  AutocompleteSuggestions,
  Department,
  FieldObservation,
  NewObservationInput,
  ObservationImage,
  ObservationStatus,
  User,
} from '../types';

const LEGACY_KEYS = [
  'rasd_departments_v1',
  'rasd_users_v1',
  'rasd_observations_v1',
  'rasd_current_user_id_v1',
] as const;

const STORAGE_KEYS = {
  DEPARTMENTS: 'rasd_departments_v2',
  USERS: 'rasd_users_v2',
  OBSERVATIONS: 'rasd_observations_v2',
  CURRENT_USER_ID: 'rasd_current_user_id_v2',
} as const;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const isLiveSupabase = isSupabaseConfigured;

// ---------------------------------------------------------------------------
// Internal local account record (used only when Supabase env vars are unset)
// ---------------------------------------------------------------------------
interface LocalUserRecord extends User {
  passwordSalt: string;
  passwordHash: string;
}

async function hashLocalPassword(password: string, salt: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function generateSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function stripLocalSecrets(record: LocalUserRecord): User {
  return {
    id: record.id,
    name: record.name,
    title: record.title,
    email: record.email,
    role: record.role,
    departmentId: record.departmentId,
  };
}

// ---------------------------------------------------------------------------
// Database row types (snake_case mapping for Supabase PostgreSQL)
// ---------------------------------------------------------------------------
interface DbDepartmentRow {
  id: string;
  name: string;
  code: string;
  created_at: string;
}

interface DbProfileRow {
  id: string;
  name: string;
  title: string;
  email: string;
  role: 'head' | 'member';
  department_id: string | null;
}

interface DbObservationImageRow {
  id: string;
  observation_id: string;
  storage_path: string;
  public_url: string;
  file_name: string;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  sort_order: number;
}

interface DbObservationRow {
  id: string;
  department_id: string;
  project_name: string;
  contractor_name: string;
  supervisor_engineer: string;
  note_text: string;
  location_text: string;
  latitude: number | null;
  longitude: number | null;
  gps_accuracy: number | null;
  gps_captured_at: string | null;
  observer_id: string;
  observer_name: string;
  observation_date: string;
  status: ObservationStatus;
  reviewed_by: string | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string | null;
  created_at: string;
  updated_at: string;
  observation_images?: DbObservationImageRow[];
}

function mapDepartmentRow(row: DbDepartmentRow): Department {
  return {
    id: row.id,
    name: row.name,
    code: row.code,
    createdAt: row.created_at,
  };
}

function mapProfileRow(row: DbProfileRow): User {
  return {
    id: row.id,
    name: row.name,
    title: row.title,
    email: row.email,
    role: row.role,
    departmentId: row.department_id ?? undefined,
  };
}

function mapObservationRow(row: DbObservationRow): FieldObservation {
  const images = [...(row.observation_images ?? [])]
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((img): ObservationImage => ({
      id: img.id,
      dataUrl: img.public_url,
      storagePath: img.storage_path,
      name: img.file_name,
      sizeBytes: img.size_bytes ?? undefined,
      width: img.width ?? undefined,
      height: img.height ?? undefined,
    }));

  return {
    id: row.id,
    departmentId: row.department_id,
    projectName: row.project_name,
    contractorName: row.contractor_name,
    supervisorEngineer: row.supervisor_engineer,
    noteText: row.note_text,
    locationText: row.location_text ?? '',
    coordinates:
      row.latitude !== null && row.longitude !== null
        ? {
            latitude: row.latitude,
            longitude: row.longitude,
            accuracy: row.gps_accuracy ?? undefined,
            capturedAt: row.gps_captured_at ?? row.created_at,
          }
        : null,
    images,
    observerId: row.observer_id,
    observerName: row.observer_name,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    observationDate: row.observation_date,
    status: row.status,
    reviewedBy: row.reviewed_by ?? undefined,
    reviewedByName: row.reviewed_by_name ?? undefined,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewNote: row.review_note ?? undefined,
  };
}

function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) {
    throw new Error('صيغة الصورة غير صالحة.');
  }
  const header = dataUrl.slice(0, commaIdx);
  const base64 = dataUrl.slice(commaIdx + 1);
  const mimeMatch = header.match(/data:([^;]+);base64/);
  const mimeType = mimeMatch?.[1] ?? 'image/jpeg';

  if (!ALLOWED_IMAGE_MIMES.has(mimeType)) {
    throw new Error('نوع الصورة غير مدعوم. المسموح: JPEG, PNG, WebP.');
  }

  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blob = new Blob([bytes], { type: mimeType });
  if (blob.size > MAX_IMAGE_BYTES) {
    throw new Error('حجم الصورة يتجاوز الحد المسموح (5 ميجابايت).');
  }
  return blob;
}

function translateSupabaseError(message?: string): string {
  if (!message) return 'حدث خطأ أثناء الاتصال بقاعدة البيانات.';
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  }
  if (lower.includes('email not confirmed')) {
    return 'يرجى تأكيد البريد الإلكتروني أولاً من الرابط المرسل إلى بريدك.';
  }
  if (lower.includes('user already registered') || lower.includes('already been registered')) {
    return 'هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول بدلاً من ذلك.';
  }
  if (lower.includes('signup is disabled') || lower.includes('signups not allowed')) {
    return 'إنشاء الحسابات الجديدة موقوف حالياً في إعدادات Supabase Auth.';
  }
  if (lower.includes('password should be at least')) {
    return 'يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.';
  }
  if (lower.includes('row-level security') || lower.includes('permission denied')) {
    return 'لا تملك الصلاحية لتنفيذ هذا الإجراء (سياسة الأمان RLS).';
  }
  if (lower.includes('foreign key')) {
    return 'لا يمكن حذف عنصر مرتبط بسجلات أخرى.';
  }
  return message;
}

async function uploadObservationImages(
  ownerId: string,
  observationId: string,
  images: ObservationImage[]
): Promise<
  Array<{
    observation_id: string;
    storage_path: string;
    public_url: string;
    file_name: string;
    size_bytes: number | null;
    width: number | null;
    height: number | null;
    sort_order: number;
  }>
> {
  if (!supabase) return [];

  const rows = [];
  for (let i = 0; i < images.length; i += 1) {
    const img = images[i];
    if (img.storagePath && !img.dataUrl.startsWith('data:')) {
      rows.push({
        observation_id: observationId,
        storage_path: img.storagePath,
        public_url: img.dataUrl,
        file_name: img.name,
        size_bytes: img.sizeBytes ?? null,
        width: img.width ?? null,
        height: img.height ?? null,
        sort_order: i,
      });
      continue;
    }

    const blob = dataUrlToBlob(img.dataUrl);
    const ext = blob.type === 'image/png' ? 'png' : blob.type === 'image/webp' ? 'webp' : 'jpg';
    const randomPart = Math.random().toString(36).slice(2, 8);
    // Path starts with auth.uid() to comply with Storage RLS policy
    const storagePath = `${ownerId}/${observationId}/${Date.now()}_${i}_${randomPart}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(OBSERVATION_PHOTOS_BUCKET)
      .upload(storagePath, blob, {
        contentType: blob.type,
        cacheControl: '3600',
        upsert: false,
      });

    if (uploadError) {
      throw new Error(`تعذر رفع الصورة: ${translateSupabaseError(uploadError.message)}`);
    }

    const { data: pubData } = supabase.storage
      .from(OBSERVATION_PHOTOS_BUCKET)
      .getPublicUrl(storagePath);

    rows.push({
      observation_id: observationId,
      storage_path: storagePath,
      public_url: pubData.publicUrl,
      file_name: img.name || `photo_${i + 1}.${ext}`,
      size_bytes: blob.size,
      width: img.width ?? null,
      height: img.height ?? null,
      sort_order: i,
    });
  }

  return rows;
}

function createDefaultDepartments(): Department[] {
  const now = new Date().toISOString();
  return [
    { id: 'dept_supervision', name: 'الإشراف والتنفيذ', code: 'SUP', createdAt: now },
    { id: 'dept_public_services', name: 'الخدمات العامة والزراعة', code: 'AGR', createdAt: now },
    { id: 'dept_energy', name: 'الطاقة', code: 'ENG', createdAt: now },
    { id: 'dept_civil_maint', name: 'الصيانة المدنية', code: 'CIV', createdAt: now },
  ];
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') {
      throw new Error(
        'تم تجاوز سعة التخزين المحلي في المتصفح. يرجى تقليل حجم أو عدد الصور أو حذف الملاحظات القديمة.'
      );
    }
    throw new Error('تعذر حفظ البيانات محلياً.');
  }
}

export function initializeDataStore(): void {
  // Always remove legacy v1 mock/demo accounts & observations if present
  for (const key of LEGACY_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {
      // Ignore storage access errors
    }
  }

  if (isSupabaseConfigured) return;

  if (!localStorage.getItem(STORAGE_KEYS.DEPARTMENTS)) {
    writeJson(STORAGE_KEYS.DEPARTMENTS, createDefaultDepartments());
  }
  if (!localStorage.getItem(STORAGE_KEYS.USERS)) {
    writeJson(STORAGE_KEYS.USERS, []);
  }
  if (!localStorage.getItem(STORAGE_KEYS.OBSERVATIONS)) {
    writeJson(STORAGE_KEYS.OBSERVATIONS, []);
  }
}

export const dataService = {
  // -------------------------------------------------------------------------
  // Auth & Session (No bypasses, no pre-seeded fake users)
  // -------------------------------------------------------------------------
  async fetchProfileById(
    userId: string,
    fallback: { name?: string; title?: string; email?: string } = {}
  ): Promise<User> {
    if (!supabase) {
      throw new Error('لم يتم ضبط إعدادات Supabase بعد.');
    }

    const queryProfile = () =>
      supabase!
        .from('profiles')
        .select('id, name, title, email, role, department_id')
        .eq('id', userId)
        .maybeSingle();

    let { data: profile } = await queryProfile();
    if (!profile) {
      await new Promise((resolve) => setTimeout(resolve, 450));
      ({ data: profile } = await queryProfile());
    }

    if (profile) {
      return mapProfileRow(profile as DbProfileRow);
    }

    return {
      id: userId,
      name: fallback.name?.trim() || fallback.email?.split('@')[0] || 'مستخدم',
      title: fallback.title?.trim() || 'مهندس متابعة ميدانية',
      email: fallback.email ?? '',
      role: 'member',
    };
  },

  async getCurrentSessionUser(): Promise<User | null> {
    if (supabase) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) return null;

      return this.fetchProfileById(session.user.id, {
        name: session.user.user_metadata?.name as string | undefined,
        title: session.user.user_metadata?.title as string | undefined,
        email: session.user.email,
      });
    }

    initializeDataStore();
    const id = localStorage.getItem(STORAGE_KEYS.CURRENT_USER_ID);
    if (!id) return null;
    const users = readJson<LocalUserRecord[]>(STORAGE_KEYS.USERS, []);
    const found = users.find((u) => u.id === id);
    return found ? stripLocalSecrets(found) : null;
  },

  async signInWithEmail(email: string, password: string): Promise<User> {
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
    }
    if (!password) {
      throw new Error('يرجى إدخال كلمة المرور.');
    }

    if (supabase) {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });
      if (error || !data.user) {
        throw new Error(translateSupabaseError(error?.message));
      }

      return this.fetchProfileById(data.user.id, {
        name: data.user.user_metadata?.name as string | undefined,
        title: data.user.user_metadata?.title as string | undefined,
        email: data.user.email ?? trimmedEmail,
      });
    }

    // Local authenticated sign-in (only accounts explicitly registered by users)
    initializeDataStore();
    const records = readJson<LocalUserRecord[]>(STORAGE_KEYS.USERS, []);
    const matched = records.find((u) => u.email.toLowerCase() === trimmedEmail);
    if (!matched) {
      throw new Error('لا يوجد حساب مسجل بهذا البريد الإلكتروني. يرجى إنشاء حساب أولاً.');
    }
    const candidateHash = await hashLocalPassword(password, matched.passwordSalt);
    if (candidateHash !== matched.passwordHash) {
      throw new Error('كلمة المرور غير صحيحة.');
    }
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, matched.id);
    return stripLocalSecrets(matched);
  },

  async signUpWithEmail(params: {
    name: string;
    title?: string;
    email: string;
    password: string;
  }): Promise<{ user: User | null; needsEmailConfirmation: boolean }> {
    const trimmedName = params.name.trim();
    const trimmedTitle = params.title?.trim() || 'مهندس متابعة ميدانية';
    const trimmedEmail = params.email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      throw new Error('يرجى إدخال الاسم الكامل (حرفين على الأقل).');
    }
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
    }
    if (params.password.length < 6) {
      throw new Error('يجب أن تتكون كلمة المرور من 6 أحرف على الأقل.');
    }

    if (supabase) {
      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password: params.password,
        options: {
          emailRedirectTo: window.location.origin,
          data: {
            name: trimmedName,
            title: trimmedTitle,
          },
        },
      });

      if (error || !data.user) {
        throw new Error(translateSupabaseError(error?.message));
      }

      if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        throw new Error('هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول.');
      }

      if (!data.session) {
        return { user: null, needsEmailConfirmation: true };
      }

      const mappedUser = await this.fetchProfileById(data.user.id, {
        name: trimmedName,
        title: trimmedTitle,
        email: trimmedEmail,
      });

      return { user: mappedUser, needsEmailConfirmation: false };
    }

    // Local self-registration fallback (no pre-seeded accounts)
    initializeDataStore();
    const records = readJson<LocalUserRecord[]>(STORAGE_KEYS.USERS, []);
    if (records.some((u) => u.email.toLowerCase() === trimmedEmail)) {
      throw new Error('هذا البريد الإلكتروني مسجل مسبقاً. يرجى تسجيل الدخول.');
    }

    const salt = generateSalt();
    const passwordHash = await hashLocalPassword(params.password, salt);

    const created: LocalUserRecord = {
      id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: trimmedName,
      title: trimmedTitle,
      email: trimmedEmail,
      role: records.length === 0 ? 'head' : 'member',
      passwordSalt: salt,
      passwordHash,
    };

    writeJson(STORAGE_KEYS.USERS, [...records, created]);
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, created.id);
    return { user: stripLocalSecrets(created), needsEmailConfirmation: false };
  },

  async resendConfirmationEmail(email: string): Promise<void> {
    if (!supabase) {
      throw new Error('إعادة إرسال التفعيل متاحة عند الربط بـ Supabase.');
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: trimmedEmail,
      options: { emailRedirectTo: window.location.origin },
    });
    if (error) {
      throw new Error(translateSupabaseError(error.message));
    }
  },

  async requestPasswordReset(email: string): Promise<void> {
    if (!supabase) {
      throw new Error('استعادة كلمة المرور عبر البريد متاحة عند الربط بـ Supabase.');
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      throw new Error('يرجى إدخال بريد إلكتروني صحيح.');
    }
    const { error } = await supabase.auth.resetPasswordForEmail(trimmedEmail, {
      redirectTo: window.location.origin,
    });
    if (error) {
      throw new Error(translateSupabaseError(error.message));
    }
  },

  async updateOwnPassword(newPassword: string): Promise<void> {
    if (!supabase) {
      throw new Error('لم يتم ضبط إعدادات Supabase بعد.');
    }
    if (newPassword.length < 6) {
      throw new Error('يجب أن تتكون كلمة المرور الجديدة من 6 أحرف على الأقل.');
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      throw new Error(translateSupabaseError(error.message));
    }
  },

  async logout(): Promise<void> {
    if (supabase) {
      await supabase.auth.signOut();
      return;
    }
    localStorage.removeItem(STORAGE_KEYS.CURRENT_USER_ID);
  },

  // -------------------------------------------------------------------------
  // Users / Profiles
  // -------------------------------------------------------------------------
  async getUsers(): Promise<User[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, name, title, email, role, department_id')
        .order('role', { ascending: true })
        .order('name', { ascending: true });

      if (error) {
        throw new Error(translateSupabaseError(error.message));
      }
      return ((data ?? []) as DbProfileRow[]).map(mapProfileRow);
    }

    initializeDataStore();
    return readJson<LocalUserRecord[]>(STORAGE_KEYS.USERS, []).map(stripLocalSecrets);
  },

  async updateUser(
    userId: string,
    updates: Partial<Pick<User, 'name' | 'title' | 'departmentId'>>
  ): Promise<User[]> {
    if (supabase) {
      const payload: Record<string, string | null> = {};
      if (updates.name !== undefined) payload.name = updates.name.trim();
      if (updates.title !== undefined) payload.title = updates.title.trim();
      if (updates.departmentId !== undefined) payload.department_id = updates.departmentId || null;

      const { error } = await supabase.from('profiles').update(payload).eq('id', userId);
      if (error) {
        throw new Error(translateSupabaseError(error.message));
      }
      return this.getUsers();
    }

    const records = readJson<LocalUserRecord[]>(STORAGE_KEYS.USERS, []);
    const next = records.map((u) => (u.id === userId ? { ...u, ...updates } : u));
    writeJson(STORAGE_KEYS.USERS, next);

    if (updates.name) {
      const observations = await this.getObservations();
      const updatedObs = observations.map((obs) => ({
        ...obs,
        observerName: obs.observerId === userId ? updates.name! : obs.observerName,
        reviewedByName: obs.reviewedBy === userId ? updates.name! : obs.reviewedByName,
      }));
      writeJson(STORAGE_KEYS.OBSERVATIONS, updatedObs);
    }
    return next.map(stripLocalSecrets);
  },

  // -------------------------------------------------------------------------
  // Departments
  // -------------------------------------------------------------------------
  async getDepartments(): Promise<Department[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('departments')
        .select('id, name, code, created_at')
        .order('created_at', { ascending: true });

      if (error) {
        throw new Error(translateSupabaseError(error.message));
      }
      return ((data ?? []) as DbDepartmentRow[]).map(mapDepartmentRow);
    }

    initializeDataStore();
    return readJson<Department[]>(STORAGE_KEYS.DEPARTMENTS, createDefaultDepartments());
  },

  async addDepartment(name: string, code: string): Promise<Department> {
    const trimmedName = name.trim();
    const trimmedCode = code.trim().toUpperCase() || 'DEP';

    if (supabase) {
      const { data, error } = await supabase
        .from('departments')
        .insert({ name: trimmedName, code: trimmedCode })
        .select('id, name, code, created_at')
        .single();

      if (error || !data) {
        throw new Error(translateSupabaseError(error?.message));
      }
      return mapDepartmentRow(data as DbDepartmentRow);
    }

    const departments = await this.getDepartments();
    const created: Department = {
      id: `dept_${Date.now()}`,
      name: trimmedName,
      code: trimmedCode,
      createdAt: new Date().toISOString(),
    };
    writeJson(STORAGE_KEYS.DEPARTMENTS, [...departments, created]);
    return created;
  },

  async updateDepartment(id: string, name: string, code?: string): Promise<Department[]> {
    if (supabase) {
      const payload: { name: string; code?: string } = { name: name.trim() };
      if (code) payload.code = code.trim().toUpperCase();

      const { error } = await supabase.from('departments').update(payload).eq('id', id);
      if (error) {
        throw new Error(translateSupabaseError(error.message));
      }
      return this.getDepartments();
    }

    const departments = await this.getDepartments();
    const next = departments.map((d) =>
      d.id === id
        ? { ...d, name: name.trim(), code: code ? code.trim().toUpperCase() : d.code }
        : d
    );
    writeJson(STORAGE_KEYS.DEPARTMENTS, next);
    return next;
  },

  async deleteDepartment(id: string): Promise<{ ok: boolean; error?: string }> {
    if (supabase) {
      const { error } = await supabase.from('departments').delete().eq('id', id);
      if (error) {
        return { ok: false, error: translateSupabaseError(error.message) };
      }
      return { ok: true };
    }

    const observations = await this.getObservations();
    if (observations.some((obs) => obs.departmentId === id)) {
      return {
        ok: false,
        error: 'لا يمكن حذف قسم مرتبط بملاحظات ميدانية مسجلة.',
      };
    }
    const departments = await this.getDepartments();
    if (departments.length <= 1) {
      return { ok: false, error: 'يجب الإبقاء على قسم واحد على الأقل.' };
    }
    writeJson(
      STORAGE_KEYS.DEPARTMENTS,
      departments.filter((d) => d.id !== id)
    );
    return { ok: true };
  },

  // -------------------------------------------------------------------------
  // Observations
  // -------------------------------------------------------------------------
  async getObservations(): Promise<FieldObservation[]> {
    if (supabase) {
      const { data, error } = await supabase
        .from('field_observations')
        .select(
          `
          id, department_id, project_name, contractor_name, supervisor_engineer,
          note_text, location_text, latitude, longitude, gps_accuracy, gps_captured_at,
          observer_id, observer_name, observation_date, status,
          reviewed_by, reviewed_by_name, reviewed_at, review_note,
          created_at, updated_at,
          observation_images (
            id, observation_id, storage_path, public_url, file_name,
            size_bytes, width, height, sort_order
          )
        `
        )
        .order('created_at', { ascending: false });

      if (error) {
        throw new Error(translateSupabaseError(error.message));
      }
      return ((data ?? []) as DbObservationRow[]).map(mapObservationRow);
    }

    initializeDataStore();
    const list = readJson<FieldObservation[]>(STORAGE_KEYS.OBSERVATIONS, []);
    return [...list].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  },

  async createObservation(
    input: NewObservationInput,
    currentUser: User
  ): Promise<FieldObservation> {
    if (supabase) {
      const { data: obsRow, error: insertError } = await supabase
        .from('field_observations')
        .insert({
          department_id: input.departmentId,
          project_name: input.projectName.trim(),
          contractor_name: input.contractorName.trim(),
          supervisor_engineer: input.supervisorEngineer.trim(),
          note_text: input.noteText.trim(),
          location_text: input.locationText.trim(),
          latitude: input.coordinates?.latitude ?? null,
          longitude: input.coordinates?.longitude ?? null,
          gps_accuracy: input.coordinates?.accuracy ?? null,
          gps_captured_at: input.coordinates?.capturedAt ?? null,
          observer_id: currentUser.id,
          observer_name: currentUser.name,
          observation_date: input.observationDate,
          status: 'pending_review',
        })
        .select('*')
        .single();

      if (insertError || !obsRow) {
        throw new Error(translateSupabaseError(insertError?.message));
      }

      const uploadedRows = await uploadObservationImages(
        currentUser.id,
        (obsRow as DbObservationRow).id,
        input.images
      );

      let insertedImages: DbObservationImageRow[] = [];
      if (uploadedRows.length > 0) {
        const { data: imgData, error: imgError } = await supabase
          .from('observation_images')
          .insert(uploadedRows)
          .select('*');

        if (imgError) {
          throw new Error(translateSupabaseError(imgError.message));
        }
        insertedImages = (imgData ?? []) as DbObservationImageRow[];
      }

      return mapObservationRow({
        ...(obsRow as DbObservationRow),
        observation_images: insertedImages,
      });
    }

    const nowIso = new Date().toISOString();
    const created: FieldObservation = {
      id: `obs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ...input,
      projectName: input.projectName.trim(),
      contractorName: input.contractorName.trim(),
      supervisorEngineer: input.supervisorEngineer.trim(),
      noteText: input.noteText.trim(),
      locationText: input.locationText.trim(),
      observerId: currentUser.id,
      observerName: currentUser.name,
      createdAt: nowIso,
      updatedAt: nowIso,
      status: 'pending_review',
    };
    const all = await this.getObservations();
    writeJson(STORAGE_KEYS.OBSERVATIONS, [created, ...all]);
    return created;
  },

  async updateObservation(
    id: string,
    input: NewObservationInput,
    currentUser: User
  ): Promise<FieldObservation> {
    if (supabase) {
      const { data: existingRow, error: fetchError } = await supabase
        .from('field_observations')
        .select(
          `*, observation_images (id, observation_id, storage_path, public_url, file_name, size_bytes, width, height, sort_order)`
        )
        .eq('id', id)
        .single();

      if (fetchError || !existingRow) {
        throw new Error(translateSupabaseError(fetchError?.message ?? 'الملاحظة غير موجودة.'));
      }

      const existing = mapObservationRow(existingRow as DbObservationRow);
      const canEdit =
        currentUser.role === 'head' ||
        (existing.observerId === currentUser.id &&
          (existing.status === 'pending_review' || existing.status === 'needs_edit'));

      if (!canEdit) {
        throw new Error('لا تملك صلاحية تعديل هذه الملاحظة.');
      }

      const isMemberResubmitting = currentUser.role === 'member';
      const updatePayload: Record<string, unknown> = {
        department_id: input.departmentId,
        project_name: input.projectName.trim(),
        contractor_name: input.contractorName.trim(),
        supervisor_engineer: input.supervisorEngineer.trim(),
        note_text: input.noteText.trim(),
        location_text: input.locationText.trim(),
        latitude: input.coordinates?.latitude ?? null,
        longitude: input.coordinates?.longitude ?? null,
        gps_accuracy: input.coordinates?.accuracy ?? null,
        gps_captured_at: input.coordinates?.capturedAt ?? null,
        observation_date: input.observationDate,
      };

      if (isMemberResubmitting) {
        updatePayload.status = 'pending_review';
        updatePayload.reviewed_by = null;
        updatePayload.reviewed_by_name = null;
        updatePayload.reviewed_at = null;
      }

      const { data: updatedRow, error: updateError } = await supabase
        .from('field_observations')
        .update(updatePayload)
        .eq('id', id)
        .select('*')
        .single();

      if (updateError || !updatedRow) {
        throw new Error(translateSupabaseError(updateError?.message));
      }

      const keptPaths = new Set(
        input.images.map((i) => i.storagePath).filter((p): p is string => Boolean(p))
      );
      const removedImages = existing.images.filter(
        (img) => img.storagePath && !keptPaths.has(img.storagePath)
      );

      if (removedImages.length > 0) {
        const pathsToDelete = removedImages
          .map((i) => i.storagePath)
          .filter((p): p is string => Boolean(p));
        if (pathsToDelete.length > 0) {
          await supabase.storage.from(OBSERVATION_PHOTOS_BUCKET).remove(pathsToDelete);
        }
      }

      await supabase.from('observation_images').delete().eq('observation_id', id);

      const uploadedRows = await uploadObservationImages(currentUser.id, id, input.images);
      let insertedImages: DbObservationImageRow[] = [];
      if (uploadedRows.length > 0) {
        const { data: imgData, error: imgError } = await supabase
          .from('observation_images')
          .insert(uploadedRows)
          .select('*');
        if (imgError) {
          throw new Error(translateSupabaseError(imgError.message));
        }
        insertedImages = (imgData ?? []) as DbObservationImageRow[];
      }

      return mapObservationRow({
        ...(updatedRow as DbObservationRow),
        observation_images: insertedImages,
      });
    }

    const all = await this.getObservations();
    const existing = all.find((o) => o.id === id);
    if (!existing) throw new Error('الملاحظة غير موجودة.');

    const canEdit =
      currentUser.role === 'head' ||
      (existing.observerId === currentUser.id &&
        (existing.status === 'pending_review' || existing.status === 'needs_edit'));

    if (!canEdit) {
      throw new Error('لا تملك صلاحية تعديل هذه الملاحظة.');
    }

    const updated: FieldObservation = {
      ...existing,
      ...input,
      projectName: input.projectName.trim(),
      contractorName: input.contractorName.trim(),
      supervisorEngineer: input.supervisorEngineer.trim(),
      noteText: input.noteText.trim(),
      locationText: input.locationText.trim(),
      updatedAt: new Date().toISOString(),
      status:
        currentUser.role === 'member' && existing.status === 'needs_edit'
          ? 'pending_review'
          : existing.status,
    };

    writeJson(
      STORAGE_KEYS.OBSERVATIONS,
      all.map((o) => (o.id === id ? updated : o))
    );
    return updated;
  },

  async deleteObservation(id: string, currentUser: User): Promise<void> {
    if (supabase) {
      const { data: imgs } = await supabase
        .from('observation_images')
        .select('storage_path')
        .eq('observation_id', id);

      const { error } = await supabase.from('field_observations').delete().eq('id', id);
      if (error) {
        throw new Error(translateSupabaseError(error.message));
      }

      const paths = (imgs ?? [])
        .map((r) => (r as { storage_path: string }).storage_path)
        .filter(Boolean);
      if (paths.length > 0) {
        await supabase.storage.from(OBSERVATION_PHOTOS_BUCKET).remove(paths);
      }
      return;
    }

    const all = await this.getObservations();
    const existing = all.find((o) => o.id === id);
    if (!existing) return;

    const canDelete =
      currentUser.role === 'head' ||
      (existing.observerId === currentUser.id && existing.status === 'pending_review');

    if (!canDelete) {
      throw new Error('يمكن حذف ملاحظاتك فقط طالما حالتها «بانتظار المراجعة».');
    }

    writeJson(
      STORAGE_KEYS.OBSERVATIONS,
      all.filter((o) => o.id !== id)
    );
  },

  async reviewObservation(
    id: string,
    status: Extract<ObservationStatus, 'approved' | 'needs_edit' | 'pending_review'>,
    reviewNote: string,
    reviewer: User
  ): Promise<FieldObservation> {
    if (reviewer.role !== 'head') {
      throw new Error('المراجعة والاعتماد متاحان لرئيس القسم فقط.');
    }

    if (supabase) {
      const { data, error } = await supabase
        .from('field_observations')
        .update({
          status,
          reviewed_by: reviewer.id,
          reviewed_by_name: reviewer.name,
          reviewed_at: new Date().toISOString(),
          review_note: reviewNote.trim() || null,
        })
        .eq('id', id)
        .select(
          `*, observation_images (id, observation_id, storage_path, public_url, file_name, size_bytes, width, height, sort_order)`
        )
        .single();

      if (error || !data) {
        throw new Error(translateSupabaseError(error?.message));
      }
      return mapObservationRow(data as DbObservationRow);
    }

    const all = await this.getObservations();
    const existing = all.find((o) => o.id === id);
    if (!existing) throw new Error('الملاحظة غير موجودة.');

    const updated: FieldObservation = {
      ...existing,
      status,
      reviewedBy: reviewer.id,
      reviewedByName: reviewer.name,
      reviewedAt: new Date().toISOString(),
      reviewNote: reviewNote.trim() || undefined,
      updatedAt: new Date().toISOString(),
    };

    writeJson(
      STORAGE_KEYS.OBSERVATIONS,
      all.map((o) => (o.id === id ? updated : o))
    );
    return updated;
  },

  // -------------------------------------------------------------------------
  // Autocomplete helpers
  // -------------------------------------------------------------------------
  computeAutocompleteSuggestions(observations: FieldObservation[]): AutocompleteSuggestions {
    const projects = new Set<string>();
    const contractors = new Set<string>();
    const supervisors = new Set<string>();

    for (const obs of observations) {
      if (obs.projectName) projects.add(obs.projectName);
      if (obs.contractorName) contractors.add(obs.contractorName);
      if (obs.supervisorEngineer) supervisors.add(obs.supervisorEngineer);
    }

    return {
      projects: Array.from(projects),
      contractors: Array.from(contractors),
      supervisors: Array.from(supervisors),
    };
  },
};
