import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';

// ─── PASTE YOUR FIREBASE WEB CONFIG BELOW ─────────────────────────────────
// Firebase console → Project settings → Your apps → Web app → SDK setup → Config
// These values are public (they ship to the browser); auth is enforced by the
// allowlist on the server and by Firebase Auth itself.
const firebaseConfig = {
  apiKey: 'AIzaSyCkw4G7b1d9jANJdsrK6DbZFMgwJfM_mwU',
  authDomain: 'chapel-59b48.firebaseapp.com',
  projectId: 'chapel-59b48',
  storageBucket: 'chapel-59b48.firebasestorage.app',
  messagingSenderId: '1043017799563',
  appId: '1:1043017799563:web:c6695807985ebaa8ff018e',
  measurementId: 'G-7LHGT2253K',
};
// ──────────────────────────────────────────────────────────────────────────

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);

const provider = new GoogleAuthProvider();

export async function signIn() {
  await signInWithPopup(auth, provider);
}

export async function signOut() {
  await firebaseSignOut(auth);
}

export async function getIdToken() {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}
