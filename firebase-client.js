// MARKAZ AT-TA'ALLUM — Firebase Firestore & Auth Client (Zero-Build Browser ESM)
// Handles real-time Interactive Quizzes, Student Quiz Attempts, and Synced Profile Photos.

import { initializeApp, getApps, getApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  onSnapshot,
  serverTimestamp
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-firestore.js';

export const OperationType = Object.freeze({
  CREATE: 'create',
  UPDATE: 'update',
  DELETE: 'delete',
  LIST: 'list',
  GET: 'get',
  WRITE: 'write'
});

const ADMIN_EMAIL = 'lutpiisigmaa85@gmail.com';
const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
const PHOTO_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

let firebaseReadyPromise = null;
let appInstance = null;
let authInstance = null;
let dbInstance = null;
let googleProvider = null;
let authReady = false;
let currentFirebaseUser = null;
let connectionTested = false;
const authListeners = new Set();

function makeSafeId(prefix) {
  const rand = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 18)
    : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
}

function sanitizeId(raw, fallbackPrefix = 'id') {
  const cleaned = String(raw || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return cleaned && ID_PATTERN.test(cleaned) ? cleaned : makeSafeId(fallbackPrefix);
}

export function handleFirestoreError(error, operationType, path) {
  const user = authInstance?.currentUser;
  const errInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid ?? null,
      email: user?.email ?? null,
      emailVerified: user?.emailVerified ?? null,
      isAnonymous: user?.isAnonymous ?? null,
      tenantId: user?.tenantId ?? null,
      providerInfo: user?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email
      })) || []
    },
    operationType,
    path: path ?? null
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  if (!dbInstance || connectionTested) return;
  connectionTested = true;
  try {
    await getDocFromServer(doc(dbInstance, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

export function initFirebase() {
  if (firebaseReadyPromise) return firebaseReadyPromise;
  firebaseReadyPromise = (async () => {
    try {
      const resp = await fetch('./firebase-applet-config.json', { cache: 'no-store' });
      if (!resp.ok) throw new Error('firebase-applet-config.json tidak ditemukan.');
      const cfg = await resp.json();
      if (!cfg?.projectId || !cfg?.apiKey || !cfg?.firestoreDatabaseId) {
        throw new Error('Konfigurasi Firebase belum lengkap.');
      }
      appInstance = getApps().length ? getApp() : initializeApp(cfg);
      authInstance = getAuth(appInstance);
      dbInstance = getFirestore(appInstance, cfg.firestoreDatabaseId);
      googleProvider = new GoogleAuthProvider();
      googleProvider.setCustomParameters({ prompt: 'select_account' });

      if (typeof window !== 'undefined') {
        testConnection();
      }

      await new Promise(resolve => {
        let settled = false;
        onAuthStateChanged(authInstance, user => {
          currentFirebaseUser = user || null;
          authReady = true;
          authListeners.forEach(fn => {
            try { fn(getFirebaseAuthState()); } catch (err) { console.error(err); }
          });
          if (!settled) {
            settled = true;
            resolve();
          }
        });
      });

      return { app: appInstance, auth: authInstance, db: dbInstance };
    } catch (err) {
      console.warn('[Firebase init]', err?.message || err);
      authReady = true;
      return null;
    }
  })();
  return firebaseReadyPromise;
}

export function getFirebaseAuthState() {
  const user = currentFirebaseUser;
  const isAdmin = Boolean(user?.emailVerified && user?.email === ADMIN_EMAIL);
  return {
    ready: authReady,
    configured: Boolean(dbInstance),
    user,
    uid: user?.uid || '',
    email: user?.email || '',
    displayName: user?.displayName || '',
    isAdmin
  };
}

export function onFirebaseAuthChange(callback) {
  authListeners.add(callback);
  if (authReady) callback(getFirebaseAuthState());
  return () => authListeners.delete(callback);
}

export async function signInFirebaseGoogle() {
  const ctx = await initFirebase();
  if (!ctx?.auth || !googleProvider) {
    throw new Error('Layanan Firebase belum siap. Muat ulang halaman lalu coba lagi.');
  }
  const result = await signInWithPopup(ctx.auth, googleProvider);
  currentFirebaseUser = result.user || null;
  return result.user;
}

export async function signOutFirebase() {
  if (!authInstance) return;
  await signOut(authInstance);
  currentFirebaseUser = null;
}

// ============ QUIZ VALIDATION & CRUD (Synced with firebase-blueprint.json) ============

function sanitizeQuestions(rawQuestions) {
  if (!Array.isArray(rawQuestions) || rawQuestions.length < 1) {
    throw new Error('Minimal harus ada 1 soal dalam kuis.');
  }
  if (rawQuestions.length > 25) {
    throw new Error('Maksimal 25 soal per kuis.');
  }
  return rawQuestions.map((item, idx) => {
    const prompt = String(item?.prompt || '').trim().slice(0, 400);
    if (!prompt) throw new Error(`Pertanyaan nomor ${idx + 1} wajib diisi.`);
    const rawOpts = Array.isArray(item?.options) ? item.options : [];
    const options = [0, 1, 2, 3].map(i => {
      const opt = String(rawOpts[i] || '').trim().slice(0, 200);
      if (!opt) throw new Error(`Pilihan ${String.fromCharCode(65 + i)} pada soal ${idx + 1} wajib diisi.`);
      return opt;
    });
    const correctIndex = Number.parseInt(item?.correctIndex, 10);
    if (!Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
      throw new Error(`Kunci jawaban soal ${idx + 1} tidak valid.`);
    }
    const explanation = String(item?.explanation || '').trim().slice(0, 400);
    return { prompt, options, correctIndex, explanation };
  });
}

function sortByTimestampDesc(rows, key) {
  return rows.slice().sort((a, b) => {
    const ta = a?.[key]?.toMillis?.() ?? 0;
    const tb = b?.[key]?.toMillis?.() ?? 0;
    return tb - ta;
  });
}

export function subscribePublishedQuizzes(onData, onError) {
  if (!dbInstance || !currentFirebaseUser) return () => {};
  const path = 'quizzes';
  const q = query(
    collection(dbInstance, path),
    where('status', '==', 'published'),
    limit(30)
  );
  return onSnapshot(
    q,
    snap => {
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      onData(sortByTimestampDesc(items, 'updatedAt'));
    },
    err => {
      try { handleFirestoreError(err, OperationType.LIST, path); } catch (wrapped) { onError?.(wrapped); }
    }
  );
}

export function subscribeManageableQuizzes(onData, onError) {
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) return () => {};
  const path = 'quizzes';
  const q = state.isAdmin
    ? query(collection(dbInstance, path), limit(40))
    : query(collection(dbInstance, path), where('authorUid', '==', state.uid), limit(40));
  return onSnapshot(
    q,
    snap => {
      const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      onData(sortByTimestampDesc(items, 'updatedAt'));
    },
    err => {
      try { handleFirestoreError(err, OperationType.LIST, path); } catch (wrapped) { onError?.(wrapped); }
    }
  );
}

export async function saveQuiz(input, existingQuiz = null) {
  await initFirebase();
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) {
    throw new Error('Hubungkan akun Google terlebih dahulu untuk menyimpan kuis ke Firebase.');
  }

  const title = String(input?.title || '').trim().slice(0, 120);
  if (!title) throw new Error('Judul kuis wajib diisi.');
  const programName = String(input?.programName || '').trim().slice(0, 80);
  const subjectName = String(input?.subjectName || '').trim().slice(0, 80);
  const description = String(input?.description || '').trim().slice(0, 500);
  const teacherName = String(input?.teacherName || state.displayName || 'Pengajar Markaz').trim().slice(0, 80);
  const status = input?.status === 'draft' ? 'draft' : 'published';
  const questions = sanitizeQuestions(input?.questions);

  const quizId = existingQuiz?.id ? sanitizeId(existingQuiz.id, 'quiz') : makeSafeId('quiz');
  const docPath = `quizzes/${quizId}`;
  const ref = doc(dbInstance, 'quizzes', quizId);

  try {
    if (existingQuiz?.id) {
      await updateDoc(ref, {
        title,
        programName,
        subjectName,
        description,
        teacherName,
        status,
        questionCount: questions.length,
        questions,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        title,
        programName,
        subjectName,
        description,
        teacherName,
        authorUid: state.uid,
        status,
        questionCount: questions.length,
        questions,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    return quizId;
  } catch (err) {
    handleFirestoreError(err, existingQuiz?.id ? OperationType.UPDATE : OperationType.CREATE, docPath);
  }
}

export async function deleteQuiz(quizId) {
  await initFirebase();
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) {
    throw new Error('Hubungkan akun Google terlebih dahulu.');
  }
  const safeId = sanitizeId(quizId, 'quiz');
  const docPath = `quizzes/${safeId}`;
  try {
    await deleteDoc(doc(dbInstance, 'quizzes', safeId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, docPath);
  }
}

// ============ QUIZ ATTEMPTS ============

export async function submitQuizAttempt({ quiz, studentName, correctCount, totalQuestions }) {
  await initFirebase();
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) {
    throw new Error('Hubungkan akun Google agar skor kuismu tersimpan di Firebase.');
  }
  const total = Math.max(1, Math.min(25, Number(totalQuestions) || 1));
  const correct = Math.max(0, Math.min(total, Number(correctCount) || 0));
  const score = Math.round((correct / total) * 100);
  const attemptId = makeSafeId('att');
  const docPath = `quiz_attempts/${attemptId}`;

  const payload = {
    quizId: sanitizeId(quiz.id, 'quiz'),
    quizTitle: String(quiz.title || 'Kuis Markaz').trim().slice(0, 120),
    quizAuthorUid: sanitizeId(quiz.authorUid, 'author'),
    studentUid: state.uid,
    studentName: String(studentName || state.displayName || 'Murid Markaz').trim().slice(0, 80),
    score,
    correctCount: correct,
    totalQuestions: total,
    status: 'completed',
    completedAt: serverTimestamp()
  };

  try {
    await setDoc(doc(dbInstance, 'quiz_attempts', attemptId), payload);
    return { id: attemptId, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, docPath);
  }
}

export async function fetchStudentAttempts() {
  await initFirebase();
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) return [];
  const path = 'quiz_attempts';
  try {
    const q = query(
      collection(dbInstance, path),
      where('studentUid', '==', state.uid),
      limit(50)
    );
    const snap = await getDocs(q);
    return sortByTimestampDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })), 'completedAt');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchTeacherAttempts() {
  await initFirebase();
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) return [];
  const path = 'quiz_attempts';
  try {
    const q = state.isAdmin
      ? query(collection(dbInstance, path), limit(60))
      : query(collection(dbInstance, path), where('quizAuthorUid', '==', state.uid), limit(60));
    const snap = await getDocs(q);
    return sortByTimestampDesc(snap.docs.map(d => ({ id: d.id, ...d.data() })), 'completedAt');
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// ============ PROFILE PHOTO SYNC IN FIRESTORE ============

export async function loadFirebaseProfilePhoto() {
  await initFirebase();
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) return null;
  const docPath = `user_profiles/${state.uid}`;
  try {
    const snap = await getDoc(doc(dbInstance, 'user_profiles', state.uid));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      photoDataUrl: typeof data.photoDataUrl === 'string' && PHOTO_PATTERN.test(data.photoDataUrl) ? data.photoDataUrl : '',
      markazUserId: data.markazUserId || '',
      displayName: data.displayName || ''
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, docPath);
  }
}

export async function saveFirebaseProfilePhoto({ markazUserId, displayName, photoDataUrl }) {
  await initFirebase();
  const state = getFirebaseAuthState();
  if (!dbInstance || !state.user) {
    return { synced: false };
  }

  const safePhoto = String(photoDataUrl || '');
  if (safePhoto && (!PHOTO_PATTERN.test(safePhoto) || safePhoto.length > 45000)) {
    throw new Error('Foto profil terlalu besar untuk disimpan. Pilih foto lain.');
  }

  const safeMarkazId = sanitizeId(markazUserId, 'usr');
  const safeName = String(displayName || state.displayName || 'Pengguna Markaz').trim().slice(0, 80);
  const docPath = `user_profiles/${state.uid}`;
  const ref = doc(dbInstance, 'user_profiles', state.uid);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        markazUserId: safeMarkazId,
        displayName: safeName,
        photoDataUrl: safePhoto,
        updatedAt: serverTimestamp()
      });
    } else {
      await setDoc(ref, {
        uid: state.uid,
        markazUserId: safeMarkazId,
        displayName: safeName,
        photoDataUrl: safePhoto,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
    }
    return { synced: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, docPath);
  }
}
