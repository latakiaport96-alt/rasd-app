/**
 * dataService.ts
 * ---------------------------------------------------------------------------
 * طبقة البيانات الموحدة لتطبيق «رصد الإنشاءات» (مدعومة بـ Supabase).
 *
 * الوضع المباشر (Supabase):
 *   يعمل تلقائياً بمجرد ضبط VITE_SUPABASE_URL و VITE_SUPABASE_ANON_KEY.
 *   يستخدم:
 *     - Supabase Auth لتسجيل الدخول وإدارة الجلسات
 *     - PostgreSQL (departments, profiles, field_observations, observation_images) مع RLS
 *     - Supabase Storage bucket باسم "observation-photos"
 *
 * الوضع التجريبي المحلي (Fallback):
 *   إذا لم تُضبط متغيرات البيئة بعد، يعمل التطبيق تلقائياً على localStorage
 *   مع بيانات تجريبية جاهزة لتجربة الواجهات والتقارير فوراً.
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
import { getOffsetDateKey, toLocalDateKey } from '../utils/dateUtils';

const STORAGE_KEYS = {
  DEPARTMENTS: 'rasd_departments_v1',
  USERS: 'rasd_users_v1',
  OBSERVATIONS: 'rasd_observations_v1',
  CURRENT_USER_ID: 'rasd_current_user_id_v1',
} as const;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

export const SEED_PHOTOS = {
  excavation: '/src/assets/images/seed_excavation_rebar_1797744157875.jpg',
  solar: '/src/assets/images/seed_solar_panels_1797744158555.jpg',
  landscape: '/src/assets/images/seed_landscape_walkway_1797744160012.jpg',
  civil: '/src/assets/images/seed_civil_repair_1797744160788.jpg',
} as const;

export const isLiveSupabase = isSupabaseConfigured;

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
    password: '', // Never stored or exposed when using Supabase Auth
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
    return 'يرجى تأكيد البريد الإلكتروني أولاً من إعدادات Supabase Auth.';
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
      // Already uploaded to Supabase Storage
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

// ---------------------------------------------------------------------------
// Local Demo Mode (localStorage fallback when Supabase env vars are empty)
// ---------------------------------------------------------------------------
function createDefaultDepartments(): Department[] {
  const now = new Date().toISOString();
  return [
    { id: 'dept_supervision', name: 'الإشراف والتنفيذ', code: 'SUP', createdAt: now },
    { id: 'dept_public_services', name: 'الخدمات العامة والزراعة', code: 'AGR', createdAt: now },
    { id: 'dept_energy', name: 'الطاقة', code: 'ENG', createdAt: now },
    { id: 'dept_civil_maint', name: 'الصيانة المدنية', code: 'CIV', createdAt: now },
  ];
}

function createDefaultUsers(): User[] {
  return [
    {
      id: 'usr_head',
      name: 'م. طارق المنصور',
      title: 'رئيس قسم المراقبة والمتابعة والتقييم',
      email: 'head@construction.gov',
      password: '1234',
      role: 'head',
    },
    {
      id: 'usr_m1',
      name: 'م. خالد العلي',
      title: 'مهندس متابعة ميدانية',
      email: 'khaled@construction.gov',
      password: '1234',
      role: 'member',
      departmentId: 'dept_supervision',
    },
    {
      id: 'usr_m2',
      name: 'م. سارة الحسن',
      title: 'مهندسة طاقة وصيانة',
      email: 'sara@construction.gov',
      password: '1234',
      role: 'member',
      departmentId: 'dept_energy',
    },
    {
      id: 'usr_m3',
      name: 'م. عمر الدرويش',
      title: 'مهندس خدمات عامة وزراعة',
      email: 'omar@construction.gov',
      password: '1234',
      role: 'member',
      departmentId: 'dept_public_services',
    },
  ];
}

function createSeedObservations(): FieldObservation[] {
  const todayKey = toLocalDateKey();
  const yesterdayKey = getOffsetDateKey(-1);
  const now = Date.now();
  const makeIso = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();

  return [
    {
      id: 'obs_seed_001',
      departmentId: 'dept_supervision',
      projectName: 'مجمع المكاتب الإدارية — المرحلة الثانية',
      contractorName: 'شركة البنيان الحديثة للمقاولات',
      supervisorEngineer: 'م. رامي الخطيب',
      noteText:
        'تم التحقق من تسليح اللبشة الخرسانية للقطاع الشمالي وفق المخططات المعتمدة، مع وجود ملاحظة بسيطة حول ضرورة تثبيت بسكوت خرساني إضافي على الحافة الشرقية قبل موعد الصب المقرر صباح الغد.',
      locationText: 'الموقع الرئيسي — المحور B4، القطاع الشمالي',
      coordinates: {
        latitude: 35.52418,
        longitude: 35.78842,
        accuracy: 6,
        capturedAt: makeIso(180),
      },
      images: [
        {
          id: 'img_seed_1',
          dataUrl: SEED_PHOTOS.excavation,
          name: 'rebar-inspection-b4.jpg',
          sizeBytes: 245760,
        },
      ],
      observerId: 'usr_m1',
      observerName: 'م. خالد العلي',
      createdAt: makeIso(180),
      updatedAt: makeIso(120),
      observationDate: todayKey,
      status: 'approved',
      reviewedBy: 'usr_head',
      reviewedByName: 'م. طارق المنصور',
      reviewedAt: makeIso(95),
      reviewNote: 'ملاحظة دقيقة وموثقة بالصور. تمت مخاطبة الشركة لإضافة البسكوت قبل الصب.',
    },
    {
      id: 'obs_seed_002',
      departmentId: 'dept_energy',
      projectName: 'منظومة الطاقة الشمسية للمستودع المركزي',
      contractorName: 'شركة شمس المستقبل للهندسة',
      supervisorEngineer: 'م. لينا يوسف',
      noteText:
        'اكتمل تثبيت الهيكل المعدني المجلفن للدفعة الأولى من الألواح الشمسية (36 لوحاً). يُوصى بمراجعة شد البراغي في القاعدة الجنوبية وعزل مسارات الكابلات الداخلة إلى غرفة المحولات.',
      locationText: 'الجهة الجنوبية بمحاذاة مبنى المحولات رقم 2',
      coordinates: {
        latitude: 35.51904,
        longitude: 35.79311,
        accuracy: 8,
        capturedAt: makeIso(130),
      },
      images: [
        {
          id: 'img_seed_2',
          dataUrl: SEED_PHOTOS.solar,
          name: 'solar-array-mounting.jpg',
          sizeBytes: 218300,
        },
      ],
      observerId: 'usr_m2',
      observerName: 'م. سارة الحسن',
      createdAt: makeIso(130),
      updatedAt: makeIso(130),
      observationDate: todayKey,
      status: 'approved',
      reviewedBy: 'usr_head',
      reviewedByName: 'م. طارق المنصور',
      reviewedAt: makeIso(70),
      reviewNote: 'معتمدة لإدراجها في التقرير اليومي والأسبوعي.',
    },
    {
      id: 'obs_seed_003',
      departmentId: 'dept_public_services',
      projectName: 'تأهيل الممرات والمساحات الخضراء — الساحة الشرقية',
      contractorName: 'مؤسسة الواحة للتنسيق الزراعي',
      supervisorEngineer: 'م. وائل صابر',
      noteText:
        'تم تركيب خطوط الري بالتنقيط بجانب أحواض النخيل الجديدة على طول الممر المرصوف بالإنترلوك. لوحظ وجود هبوط طفيف في ثلاث بلاطات عند المنعطف الأول وتحتاج لإعادة تسوية وتدكيك.',
      locationText: 'الممر الشرقي الرئيسي قرب البوابة رقم 3',
      coordinates: {
        latitude: 35.52692,
        longitude: 35.78455,
        accuracy: 5,
        capturedAt: makeIso(55),
      },
      images: [
        {
          id: 'img_seed_3',
          dataUrl: SEED_PHOTOS.landscape,
          name: 'walkway-drip-irrigation.jpg',
          sizeBytes: 263100,
        },
      ],
      observerId: 'usr_m3',
      observerName: 'م. عمر الدرويش',
      createdAt: makeIso(55),
      updatedAt: makeIso(55),
      observationDate: todayKey,
      status: 'pending_review',
    },
    {
      id: 'obs_seed_004',
      departmentId: 'dept_civil_maint',
      projectName: 'صيانة واجهات مبنى الخدمات الإدارية',
      contractorName: 'شركة الإتقان للصيانة المدنية',
      supervisorEngineer: 'م. سامر ناصر',
      noteText:
        'بدأت أعمال معالجة الشقوق الشعرية في الواجهة الغربية باستخدام المونة الإيبوكسية، لكن يجب استكمال عزل محيط النافذة العلوية وإرفاق صورة أوضح بعد جفاف الطبقة الأولى.',
      locationText: 'الواجهة الغربية — الطابق الأول، محور W2',
      coordinates: {
        latitude: 35.52155,
        longitude: 35.78671,
        accuracy: 7,
        capturedAt: new Date(now - 26 * 3_600_000).toISOString(),
      },
      images: [
        {
          id: 'img_seed_4',
          dataUrl: SEED_PHOTOS.civil,
          name: 'facade-crack-sealant.jpg',
          sizeBytes: 231400,
        },
      ],
      observerId: 'usr_m1',
      observerName: 'م. خالد العلي',
      createdAt: new Date(now - 26 * 3_600_000).toISOString(),
      updatedAt: new Date(now - 24 * 3_600_000).toISOString(),
      observationDate: yesterdayKey,
      status: 'needs_edit',
      reviewedBy: 'usr_head',
      reviewedByName: 'م. طارق المنصور',
      reviewedAt: new Date(now - 24 * 3_600_000).toISOString(),
      reviewNote: 'يرجى تحديد طول الشق المعالج بالسنتيمتر وإضافة صورة للمعالجة النهائية بعد الجفاف.',
    },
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
  if (isSupabaseConfigured) return;
  if (!localStorage.getItem(STORAGE_KEYS.DEPARTMENTS)) {
    writeJson(STORAGE_KEYS.DEPARTMENTS, createDefaultDepartments());
  }
  if (!localStorage.getItem(STORAGE_KEYS.USERS)) {
    writeJson(STORAGE_KEYS.USERS, createDefaultUsers());
  }
  if (!localStorage.getItem(STORAGE_KEYS.OBSERVATIONS)) {
    writeJson(STORAGE_KEYS.OBSERVATIONS, createSeedObservations());
  }
}

export const dataService = {
  // -------------------------------------------------------------------------
  // Auth & Session
  // -------------------------------------------------------------------------
  async getCurrentSessionUser(): Promise<User | null> {
    if (supabase) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) return null;

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('id, name, title, email, role, department_id')
        .eq('id', session.user.id)
        .single();

      if (error || !profile) {
        return {
          id: session.user.id,
          name:
            (session.user.user_metadata?.name as string | undefined) ??
            session.user.email?.split('@')[0] ??
            'مستخدم',
          title: 'مهندس متابعة ميدانية',
          email: session.user.email ?? '',
          password: '',
          role: 'member',
        };
      }

      return mapProfileRow(profile as DbProfileRow);
    }

    // Local demo mode
    initializeDataStore();
    const id = localStorage.getItem(STORAGE_KEYS.CURRENT_USER_ID);
    if (!id) return null;
    const users = readJson<User[]>(STORAGE_KEYS.USERS, createDefaultUsers());
    return users.find((u) => u.id === id) ?? null;
  },

  async signInWithEmail(email: string, password: string): Promise<User> {
    if (!supabase) {
      throw new Error('لم يتم ضبط إعدادات Supabase بعد.');
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail || !password) {
      throw new Error('يرجى إدخال البريد الإلكتروني وكلمة المرور.');
    }

    const { data, error } = await supabase.auth.signInWithPassword({
      email: trimmedEmail,
      password,
    });
    if (error || !data.user) {
      throw new Error(translateSupabaseError(error?.message));
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('id, name, title, email, role, department_id')
      .eq('id', data.user.id)
      .single();

    if (profile) {
      return mapProfileRow(profile as DbProfileRow);
    }

    return {
      id: data.user.id,
      name: data.user.email?.split('@')[0] ?? 'مستخدم',
      title: 'مهندس متابعة ميدانية',
      email: data.user.email ?? trimmedEmail,
      password: '',
      role: 'member',
    };
  },

  async signInDemo(userId: string, password: string): Promise<User | null> {
    if (supabase) return null;
    const users = await this.getUsers();
    const matched = users.find((u) => u.id === userId && u.password === password.trim());
    if (!matched) return null;
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, matched.id);
    return matched;
  },

  async switchDemoUser(userId: string): Promise<User | null> {
    if (supabase) return null;
    const users = await this.getUsers();
    const matched = users.find((u) => u.id === userId);
    if (!matched) return null;
    localStorage.setItem(STORAGE_KEYS.CURRENT_USER_ID, matched.id);
    return matched;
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
    return readJson<User[]>(STORAGE_KEYS.USERS, createDefaultUsers());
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

    const users = await this.getUsers();
    const next = users.map((u) => (u.id === userId ? { ...u, ...updates } : u));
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
    return next;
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

      // When a member edits an observation (especially after needs_edit), reset to pending_review
      // to satisfy RLS WITH CHECK policy (status = 'pending_review' and reviewed_by is null).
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

      // Sync images: remove deleted ones from Storage + DB, upload new ones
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
      // Remove associated storage files first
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

  // Local demo reset only
  resetSeedData(): void {
    if (supabase) return;
    writeJson(STORAGE_KEYS.DEPARTMENTS, createDefaultDepartments());
    writeJson(STORAGE_KEYS.USERS, createDefaultUsers());
    writeJson(STORAGE_KEYS.OBSERVATIONS, createSeedObservations());
  },
};
