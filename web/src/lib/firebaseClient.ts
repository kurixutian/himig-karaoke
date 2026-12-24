import { initializeApp, getApps, type FirebaseApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import { getDatabase, type Database } from 'firebase/database';

let app: FirebaseApp | undefined;
let authPromise: Promise<{ db: Database; uid: string }> | undefined;
export function ensureFirebaseReady(): Promise<{ db: Database; uid: string }> {
  if (!import.meta.env.VITE_FIREBASE_DATABASE_URL) return Promise.reject(new Error('Room sync not configured'));
  if (!authPromise) {
    const config = {
      apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
      authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
      databaseURL: import.meta.env.VITE_FIREBASE_DATABASE_URL,
      projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
      appId: import.meta.env.VITE_FIREBASE_APP_ID,
    };
    app = getApps()[0] ?? initializeApp(config);
    const auth = getAuth(app);
    authPromise = signInAnonymously(auth).then(({ user }) => ({ db: getDatabase(app!), uid: user.uid })).catch((error) => {
      authPromise = undefined;
      throw error;
    });
  }
  return authPromise;
}
