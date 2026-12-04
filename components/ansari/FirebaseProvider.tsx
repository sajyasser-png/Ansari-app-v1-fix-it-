'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  deleteUser,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '@/lib/firebase/client';
import {
  deleteAllUserFirestoreData,
  ensureUserProfile,
  type UserProfileDoc,
} from '@/lib/firebase/firestore-ansari';

export type AuthMode = 'login' | 'register';

interface AuthContextValue {
  user: User | null;
  profile: UserProfileDoc | null;
  authReady: boolean;
  isSignedIn: boolean;
  accountName: string;
  authSheetMode: AuthMode | null;
  openAuthSheet: (mode?: AuthMode) => void;
  closeAuthSheet: () => void;
  setAuthSheetMode: (mode: AuthMode) => void;
  signInWithGoogle: () => Promise<User | null>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  setProfile: React.Dispatch<React.SetStateAction<UserProfileDoc | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileDoc | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authSheetMode, setAuthSheetModeState] = useState<AuthMode | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (firebaseUser && firebaseUser.emailVerified) {
        const savedLang =
          typeof window !== 'undefined'
            ? window.localStorage.getItem('ansari-language-v1') || 'auto'
            : 'auto';
        const isDark =
          typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark');

        void ensureUserProfile(firebaseUser, {
          preferredLanguage: savedLang,
          theme: isDark ? 'dark' : 'light',
        })
          .then((prof) => setProfile(prof))
          .catch((err) => {
            console.error('Failed to sync Ansari user profile:', err);
          });
      } else {
        setProfile(null);
      }
    });

    return () => unsubscribe();
  }, []);

  const openAuthSheet = useCallback((mode: AuthMode = 'login') => {
    setAuthSheetModeState(mode);
  }, []);

  const closeAuthSheet = useCallback(() => {
    setAuthSheetModeState(null);
  }, []);

  const setAuthSheetMode = useCallback((mode: AuthMode) => {
    setAuthSheetModeState(mode);
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const signedInUser = result.user;
      if (signedInUser) {
        const savedLang =
          typeof window !== 'undefined'
            ? window.localStorage.getItem('ansari-language-v1') || 'auto'
            : 'auto';
        const isDark =
          typeof document !== 'undefined' &&
          document.documentElement.classList.contains('dark');
        const prof = await ensureUserProfile(signedInUser, {
          preferredLanguage: savedLang,
          theme: isDark ? 'dark' : 'light',
        });
        setProfile(prof);
      }
      return signedInUser;
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return null;
      }
      if (code === 'auth/popup-blocked') {
        throw new Error('Your browser blocked the sign-in window. Please allow popups and try again.');
      }
      throw new Error('Could not complete Google sign-in right now. Please try again.');
    }
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    await signOut(auth);
    setProfile(null);
  }, []);

  const deleteAccount = useCallback(async (): Promise<void> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('Your session has ended.');
    }
    await deleteAllUserFirestoreData(current.uid);
    try {
      await deleteUser(current);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/requires-recent-login') {
        await reauthenticateWithPopup(current, googleProvider);
        await deleteUser(current);
      } else {
        throw err;
      }
    }
    setProfile(null);
  }, []);

  const isSignedIn = authReady && user !== null;
  const accountName = useMemo(() => {
    const raw =
      profile?.displayName ||
      user?.displayName ||
      user?.email?.split('@')[0] ||
      'Signed in';
    return raw.trim();
  }, [profile?.displayName, user?.displayName, user?.email]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      authReady,
      isSignedIn,
      accountName,
      authSheetMode,
      openAuthSheet,
      closeAuthSheet,
      setAuthSheetMode,
      signInWithGoogle,
      logout,
      deleteAccount,
      setProfile,
    }),
    [
      user,
      profile,
      authReady,
      isSignedIn,
      accountName,
      authSheetMode,
      openAuthSheet,
      closeAuthSheet,
      setAuthSheetMode,
      signInWithGoogle,
      logout,
      deleteAccount,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAnsariAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAnsariAuth must be used inside FirebaseProvider');
  }
  return ctx;
}
