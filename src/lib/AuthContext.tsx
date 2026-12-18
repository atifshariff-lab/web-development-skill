import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from './firebase';
import { createOrEnsureUserProfile, getUserProfile } from './dataService';
import type { UserProfile } from '../shared/types';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  profileLoading: boolean;
  profileError: string | null;
  refreshProfile: () => Promise<void>;
  setProfileLocal: React.Dispatch<React.SetStateAction<UserProfile | null>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setProfile(null);
      setProfileError(null);
      return;
    }
    setProfileLoading(true);
    setProfileError(null);
    try {
      const existing = await getUserProfile(firebaseUser.uid);
      if (existing) {
        setProfile(existing);
      } else {
        const created = await createOrEnsureUserProfile({
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Member',
          photoURL: firebaseUser.photoURL || '',
        });
        setProfile(created);
      }
    } catch (err) {
      console.error('Failed to load user profile:', err);
      setProfileError(err instanceof Error ? err.message : 'Unable to load workspace profile.');
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void auth.authStateReady().then(() => {
      if (active && !auth.currentUser) {
        setUser(null);
        setAuthReady(true);
      }
    });
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      setAuthReady(true);
      await loadProfile(nextUser);
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [loadProfile]);

  const refreshProfile = useCallback(async () => {
    await auth.authStateReady();
    await loadProfile(auth.currentUser);
  }, [loadProfile]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profile,
        profileLoading,
        profileError,
        refreshProfile,
        setProfileLocal: setProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
