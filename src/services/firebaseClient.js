import { initializeApp, getApps } from 'firebase/app';
import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  onSnapshot,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';

const PUBLIC_FIREBASE_WEB_CONFIG = {
  apiKey: 'AIzaSyDuXOyvoSaf0h6LDEtOAq-cfD_hF3OjjMU',
  authDomain: 'amphoreus-2.firebaseapp.com',
  projectId: 'amphoreus-2',
  storageBucket: 'amphoreus-2.firebasestorage.app',
  messagingSenderId: '154338849682',
  appId: '1:154338849682:web:cf2615f9a1f036cd6e474b',
  measurementId: 'G-4PX1N35EJH',
};

export const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || PUBLIC_FIREBASE_WEB_CONFIG.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || PUBLIC_FIREBASE_WEB_CONFIG.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || PUBLIC_FIREBASE_WEB_CONFIG.projectId,
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || PUBLIC_FIREBASE_WEB_CONFIG.storageBucket,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || PUBLIC_FIREBASE_WEB_CONFIG.messagingSenderId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || PUBLIC_FIREBASE_WEB_CONFIG.appId,
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || PUBLIC_FIREBASE_WEB_CONFIG.measurementId,
};

export function isFirebaseConfigured() {
  return Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId);
}

let dbInstance = null;
let analyticsInitialized = false;

export function getDb() {
  if (!isFirebaseConfigured()) return null;
  if (dbInstance) return dbInstance;
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
  dbInstance = getFirestore(app);
  if (!analyticsInitialized && typeof window !== 'undefined' && FIREBASE_CONFIG.measurementId) {
    analyticsInitialized = true;
    isAnalyticsSupported()
      .then((ok) => {
        if (ok) getAnalytics(app);
      })
      .catch(() => {});
  }
  return dbInstance;
}

export function subscribeCollection(collectionName, sortField, sortDir, onData, onError) {
  const db = getDb();
  if (!db) return () => {};

  const colRef = collection(db, collectionName);
  const q = sortField ? query(colRef, orderBy(sortField, sortDir || 'desc')) : colRef;

  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeWhereCollection(collectionName, field, op, value, onData, onError) {
  const db = getDb();
  if (!db || !field || value === undefined || value === null || value === '') {
    return () => {};
  }

  const q = query(collection(db, collectionName), where(field, op, value));
  return onSnapshot(
    q,
    (snapshot) => {
      const items = snapshot.docs.map((d) => ({
        id: d.id,
        ...d.data(),
      }));
      onData(items);
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export function subscribeDoc(collectionName, docId, onData, onError) {
  const db = getDb();
  if (!db) return () => {};

  const docRef = doc(db, collectionName, docId);
  return onSnapshot(
    docRef,
    (snap) => {
      if (snap.exists()) {
        onData({ id: snap.id, ...snap.data() });
      }
    },
    (err) => {
      if (onError) onError(err);
    }
  );
}

export async function fbGetDoc(collectionName, docId) {
  const db = getDb();
  if (!db) return null;
  const snap = await getDoc(doc(db, collectionName, docId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

export async function fbCreateDoc(collectionName, data) {
  const db = getDb();
  if (!db) return null;
  const ref = await addDoc(collection(db, collectionName), {
    ...data,
    createdAt: data.createdAt || new Date().toISOString(),
    _serverSyncedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function fbSetDoc(collectionName, docId, data) {
  const db = getDb();
  if (!db) return;
  await setDoc(
    doc(db, collectionName, docId),
    {
      ...data,
      _serverSyncedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export async function fbUpdateDoc(collectionName, docId, patch) {
  const db = getDb();
  if (!db) return;
  await updateDoc(doc(db, collectionName, docId), {
    ...patch,
    _serverSyncedAt: serverTimestamp(),
  });
}

export async function fbDeleteDoc(collectionName, docId) {
  const db = getDb();
  if (!db) return;
  await deleteDoc(doc(db, collectionName, docId));
}

/**
 * Queues an action for the Discord Bot's Firestore listener (`botOutbox`)
 * so announcements/events created on the Website Admin Dashboard can be
 * automatically posted into Discord channels by the bot.
 */
export async function queueBotOutbox(type, payload) {
  const db = getDb();
  if (!db) return null;
  const ref = await addDoc(collection(db, 'botOutbox'), {
    type,
    payload,
    status: 'pending',
    createdAt: new Date().toISOString(),
    _serverSyncedAt: serverTimestamp(),
  });
  return ref.id;
}
