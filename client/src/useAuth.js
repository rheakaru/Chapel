import { useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from './firebase.js';

const ALLOWED_EMAILS = new Set(['rhea@rosebazaar.in']);

export default function useAuth() {
  const [user, setUser] = useState(() => auth.currentUser);
  const [ready, setReady] = useState(() => auth.currentUser !== null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, u => {
      setUser(u);
      setReady(true);
    });
    return unsub;
  }, []);

  const email = (user?.email || '').toLowerCase();
  const canWrite = !!user && ALLOWED_EMAILS.has(email);

  return { user, ready, canWrite };
}
