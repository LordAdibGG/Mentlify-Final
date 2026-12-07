import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  collection,
  doc,
  getFirestore,
  limit,
  onSnapshot,
  query,
} from 'firebase/firestore';
import {
  getMessaging,
  getToken,
  isSupported as isMessagingSupported,
  onMessage,
} from 'firebase/messaging';
import { registerFcmToken, unregisterFcmToken } from '../api/booking.js';

const FCM_TOKEN_KEY = 'mentlify_fcm_token';

const FIREBASE_CONFIG = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || '',
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || '',
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || '',
  storageBucket: import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || '',
  messagingSenderId: import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '',
  appId: import.meta.env.VITE_FIREBASE_APP_ID || '',
};

const VAPID_KEY = import.meta.env.VITE_FIREBASE_VAPID_KEY || '';

export function isFirebaseConfigured() {
  return Boolean(FIREBASE_CONFIG.apiKey && FIREBASE_CONFIG.projectId && FIREBASE_CONFIG.appId);
}

export function isPushConfigured() {
  return isFirebaseConfigured() && Boolean(VAPID_KEY) && typeof window !== 'undefined' && 'Notification' in window;
}

function getFirebaseApp() {
  if (!isFirebaseConfigured()) return null;
  return getApps().length > 0 ? getApp() : initializeApp(FIREBASE_CONFIG);
}

function getDbInstance() {
  const app = getFirebaseApp();
  if (!app) return null;
  try {
    return getFirestore(app);
  } catch {
    return null;
  }
}

export function subscribeBookingMessages(bookingId, onUpdate) {
  if (!bookingId || typeof onUpdate !== 'function') return () => {};
  const db = getDbInstance();
  if (!db) return () => {};

  let initialized = false;
  try {
    const ref = doc(db, 'bookings', String(bookingId));
    return onSnapshot(
      ref,
      (snap) => {
        if (!initialized) {
          initialized = true;
          return;
        }
        if (snap.exists()) {
          onUpdate(snap.data());
        }
      },
      () => {
        /* ignore Firestore listener error; polling fallback tetap aktif */
      }
    );
  } catch {
    return () => {};
  }
}

export function subscribeUserNotifications(userId, onUpdate) {
  if (!userId || typeof onUpdate !== 'function') return () => {};
  const db = getDbInstance();
  if (!db) return () => {};

  let initialized = false;
  try {
    const q = query(collection(db, 'users', String(userId), 'notifications'), limit(20));
    return onSnapshot(
      q,
      () => {
        if (!initialized) {
          initialized = true;
          return;
        }
        onUpdate();
      },
      () => {
        /* ignore Firestore listener error; polling fallback tetap aktif */
      }
    );
  } catch {
    return () => {};
  }
}

export async function initPushNotifications({ requestPermission = false, onForegroundMessage } = {}) {
  if (!isPushConfigured() || !('serviceWorker' in navigator)) {
    return { status: 'unavailable', unsubscribe: () => {} };
  }

  try {
    const supported = await isMessagingSupported();
    if (!supported) return { status: 'unsupported', unsubscribe: () => {} };

    let permission = Notification.permission;
    if (permission === 'default' && requestPermission) {
      permission = await Notification.requestPermission();
    }
    if (permission !== 'granted') {
      return { status: permission, unsubscribe: () => {} };
    }

    const params = new URLSearchParams({
      apiKey: FIREBASE_CONFIG.apiKey,
      authDomain: FIREBASE_CONFIG.authDomain,
      projectId: FIREBASE_CONFIG.projectId,
      storageBucket: FIREBASE_CONFIG.storageBucket,
      messagingSenderId: FIREBASE_CONFIG.messagingSenderId,
      appId: FIREBASE_CONFIG.appId,
    });
    const swReg = await navigator.serviceWorker.register(`/firebase-messaging-sw.js?${params.toString()}`);

    const app = getFirebaseApp();
    const messaging = getMessaging(app);
    const fcmToken = await getToken(messaging, {
      vapidKey: VAPID_KEY,
      serviceWorkerRegistration: swReg,
    });

    if (fcmToken) {
      try {
        localStorage.setItem(FCM_TOKEN_KEY, fcmToken);
      } catch {
        /* ignore */
      }
      const label = (navigator.userAgent || 'Web Browser').slice(0, 110);
      await registerFcmToken(fcmToken, label).catch(() => {});
    }

    const unsubscribe = onMessage(messaging, (payload) => {
      if (typeof onForegroundMessage === 'function') {
        onForegroundMessage(payload);
      }
    });

    return { status: 'granted', token: fcmToken, unsubscribe };
  } catch {
    return { status: 'error', unsubscribe: () => {} };
  }
}

export async function unregisterPushNotifications() {
  let saved = null;
  try {
    saved = localStorage.getItem(FCM_TOKEN_KEY);
    localStorage.removeItem(FCM_TOKEN_KEY);
  } catch {
    /* ignore */
  }
  if (!saved) return;
  try {
    await unregisterFcmToken(saved);
  } catch {
    /* ignore */
  }
}
