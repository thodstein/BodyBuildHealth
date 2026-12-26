import { db } from '../core/db';
import type { LocalUserProfile } from '../core/auth-manager';
import { ensureAdmin } from '../core/auth-manager';
import type { UserProfile, UserRole } from '../core/types';
import { initKvSync, getLinkedTgToken } from '../core/cloud-kv';
import { getSyncIdentity } from '../core/app-platform';
import { localIsoDate } from '../core/local-date';

function toAppProfile(p: LocalUserProfile): UserProfile {
  return {
    id: p.id,
    name: p.name,
    role: p.role,
    settings: {
      personal: {
        age: p.settings.age,
        sex: p.settings.sex,
        weight: p.settings.weight,
        height: p.settings.height,
        bodyFat: 15,
        bloodType: 'I+',
      },
      training: {
        sportType: 'bodybuilding',
        experience: 3,
        level: 'intermediate',
        daysPerWeek: (p.settings as any).workoutsPerWeek ?? 3,
        minutesPerSession: 60,
        primaryGoal: ((p.settings as any).goal || 'hypertrophy') as any,
        weakPoints: [],
        pmSquat: 120,
        pmBench: 100,
        pmDeadlift: 140,
        workMax: {},
        equipment: [],
        recovery: 7,
        motivation: 7,
        doms: 3,
      },
      pharma: {
        phase: 'baseline',
        courseStartDate: localIsoDate(),
        experience: 'none',
        totalCycles: 0,
        yearsOnGear: 0,
        monthsSinceLastCourse: 0,
        hcgEnabled: false,
        aiEnabled: false,
        trainingCycleType: 'mass',
        trainingCycleWeeks: 12,
        previousCycles: 0,
        timeSinceLastCycle: 'none',
        currentSubstances: [],
      },
      health: {
        chronicConditions: [],
        contraindications: {
          diabetes: false,
          cvd: false,
          thrombophilia: false,
          liverDisease: false,
          kidneyDisease: false,
          giDisease: false,
          prostateIssues: false,
          epilepsy: false,
          mentalIllness: false,
        },
        genetics: {},
        injuries: [],
        bpStage: 'normal',
        hctElevation: 'none',
        heartRate: 70,
        ldlElevation: 'normal',
        hdlLow: false,
        previousCVD: false,
        familyCVD: false,
        triglycerides: 'normal',
        bloating: false,
        heartburn: false,
        constipation: false,
        diarrhea: false,
        diagnosedIBS: false,
        enzymeSupport: false,
        probioticUse: false,
        dopamineScore: 3,
        serotoninScore: 3,
        aggressionScore: 3,
        memoryIssues: false,
        focusIssues: false,
        slowThinking: false,
        headaches: false,
        weatherDependent: false,
        fearOfLoss: 3,
        mirrorObsession: 3,
        apathyOffCycle: 3,
        jointPain: false,
        ligamentIssues: false,
        backPain: false,
        bleedingGums: false,
        looseTeeth: false,
        cramps: false,
        pastGyno: false,
        pastLibidoDrop: false,
        pastHctSpike: false,
        pastLiverIssues: false,
        pastKidneyIssues: false,
        hazardousWork: false,
        regularNSAIDs: false,
        drugAllergies: '',
        excludedSupplements: [],
        excludedMeds: [],
      },
      nutrition: {
        dietType: 'omnivore',
        mealsPerDay: 3,
        cookingSkill: 'basic',
        foodAllergies: [],
        foodIntolerances: [],
        excludedFoods: [],
        preferredFoods: [],
        histamineSensitive: false,
        proteinPerKg: 1.8,
        fiberG: 25,
        omega3G: 1.5,
        sodiumG: 3.5,
        potassiumG: 3.0,
        alcoholPerWeek: 0,
        currentSupplements: [],
        currentMedications: [],
      },
      goals: { primaryGoal: 'hypertrophy' as const },
      labs: { status: 'none' as const, summary: {} },
      symptoms: { recent: {} },
      lifestyle: {
        sleepHours: 7,
        sleepQuality: 'fair',
        chronotype: 'mixed',
        stressLevel: 5,
        fatigueLevel: 5,
        baselineHrvRatio: 1.0,
        dailySteps: 5000,
        dailyWaterLiters: 2,
        smoke: false,
        activityLevel: 5,
        morningHRV: 60,
        restingHR: 65,
        nightAwakenings: 1,
      },
      system: {
        mcRuns: 0,
        forceNoLabsPenalty: false,
        preferredUnits: 'metric',
        notificationsEnabled: true,
        privacyLevel: 'private',
        nutritionFactor: 0.8,
        trainingFactor: 0.7,
        hasHIIT: false,
        volumeTonnes: 8000,
        lissMinutesPerWeek: 90,
      },
    },
  };
}

function newLocalId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* fallback ниже */
  }
  return 'local_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 10);
}

/**
 * Чтение пользователей никогда не роняет вход: на части устройств
 * (старый Android/WebView, Huawei без Google-сервисов) IndexedDB бывает
 * недоступен или заблокирован. Раньше исключение уходило наверх и
 * пользователь видел красный экран вместо приложения.
 */
async function loadUsersSafe(): Promise<LocalUserProfile[]> {
  try {
    const users = await db.getAll<LocalUserProfile>('users');
    return Array.isArray(users) ? users : [];
  } catch {
    return [];
  }
}

async function saveUserSafe(user: LocalUserProfile): Promise<boolean> {
  try {
    await db.put('users', user);
    return true;
  } catch {
    return false;
  }
}

function writeSessionSafe(user: LocalUserProfile): void {
  try {
    localStorage.setItem('he_session_v2', JSON.stringify({ id: user.id, email: user.email, ts: Date.now() }));
  } catch {
    /* приватный режим/quota — вход всё равно продолжается */
  }
}

/** Профиль для аварийного входа: БД недоступна, но приложение должно открыться. */
export function emergencyProfile(name = 'Пользователь'): UserProfile {
  return toAppProfile({
    id: newLocalId(),
    email: 'user@local',
    name,
    passwordHash: '',
    salt: '',
    role: 'user',
    createdAt: new Date().toISOString(),
    lastLogin: new Date().toISOString(),
    settings: { age: 25, weight: 80, height: 180, sex: 'male', goal: 'bulk' },
  });
}

export async function renderAuthModule(container: HTMLElement, onLogin: (profile: UserProfile) => void) {
  // Try Telegram WebApp auth first
  const tg = (window as any).Telegram?.WebApp;
  if (tg) {
    const tgUser = tg.initDataUnsafe?.user;
    if (tgUser) {
      // Telegram user detected — auto-login
      const userId = 'tg_' + tgUser.id;
      const userName = tgUser.first_name + (tgUser.last_name ? ' ' + tgUser.last_name : '');
      const userNameLower = tgUser.username || userName;

      // Create or find user in local DB
      const users = await loadUsersSafe();
      let user = users.find((u) => u.id === userId);

      if (!user) {
        user = {
          id: userId,
          email: (tgUser.username || userId) + '@telegram',
          name: userName,
          passwordHash: '',
          salt: '',
          role: 'user',
          createdAt: new Date().toISOString(),
          lastLogin: new Date().toISOString(),
          settings: { age: 25, weight: 80, height: 180, sex: 'male', goal: 'bulk' },
        };
        await saveUserSafe(user);
      } else {
        user.lastLogin = new Date().toISOString();
        user.name = userName;
        await saveUserSafe(user);
      }

      writeSessionSafe(user);
      // Стартовый pull ограничен внутри initKvSync (PULL_TIMEOUT_MS): при зависшей сети
      // синк выключается, а не блокирует первый рендер; при рабочей сети облако
      // подтягивается ДО onLogin — приложение сразу видит удалённые данные.
      try {
        await initKvSync(user.id);
      } catch (e) {
        console.warn('KvSync init failed:', e);
      }
      onLogin(toAppProfile(user));
      return;
    }
  }

  // Fallback: auto-login with local profile (no registration form)
  const users = await loadUsersSafe();
  let user = users.find((u) => u.role === 'admin') || users[0];

  if (!user) {
    // Create default user
    // Auto-create without password
    const defaultUser: LocalUserProfile = {
      id: newLocalId(),
      email: 'user@local',
      name: 'Пользователь',
      passwordHash: '',
      salt: '',
      role: 'user',
      createdAt: new Date().toISOString(),
      lastLogin: new Date().toISOString(),
      settings: { age: 25, weight: 80, height: 180, sex: 'male', goal: 'bulk' },
    };
    await saveUserSafe(defaultUser);
    user = defaultUser;
  }

  user.lastLogin = new Date().toISOString();
  await saveUserSafe(user);
  writeSessionSafe(user);
  // Облако при входе работает всегда: привязанный tg-токен (кодом) делает АПК
  // вторым экраном Telegram-аккаунта, без привязки — своё пространство устройства
  // (`dev_*`), чтобы данные не оставались только в этом телефоне. Стартовый pull
  // ограничен внутри initKvSync (PULL_TIMEOUT_MS): при рабочей сети облако
  // подтягивается до onLogin, при зависшей — синк выключается и приложение открывается.
  try {
    const linked = getLinkedTgToken();
    const ident = getSyncIdentity();
    await initKvSync(ident.id, linked ? { token: linked } : undefined);
  } catch (e) {
    console.warn('KvSync init failed:', e);
  }
  onLogin(toAppProfile(user));
}
