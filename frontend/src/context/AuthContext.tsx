import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  GoogleAuthProvider,
  signOut as firebaseSignOut,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { auth, db } from '../firebase';
import {
  ApiError,
  BackendUserContext,
  UserTenantMembership,
  logoutBackendSession,
  verifyAuthToken,
} from '../lib/api';
import { fetchOwnedRestaurants } from '../lib/registration';
import { getCachedLocalRestaurants, isRestaurantDeleted } from '../lib/tenantManager';

export interface WaiterSession {
  waiterId: string;
  restaurantId: string;
  name: string;
  employeeCode: string;
  assignedSections?: string[];
  branchId?: string | null;
  token?: string;
  sessionId?: string | null;
  signedInAt: string;
}

export interface KitchenSession {
  restaurantId: string;
  stationName: string;
  staffName: string;
  token?: string;
  sessionId?: string | null;
  signedInAt: string;
}

interface AuthContextType {
  user: User | null;
  backendUser: BackendUserContext | null;
  userRole: string;
  needsOnboarding: boolean;
  isSuperAdmin: boolean;
  accessibleTenants: UserTenantMembership[];
  loading: boolean;
  authError: string;
  activeRestaurantId: string;
  setActiveRestaurantId: (id: string) => void;
  registerTenantMembership: (restaurantId: string, restaurantName: string) => void;
  unregisterTenantMembership: (restaurantId: string) => void;
  signInWithGoogle: () => Promise<User>;
  signInWithEmail: (email: string, pass: string) => Promise<User>;
  signUpWithEmail: (email: string, pass: string, displayName?: string) => Promise<User>;
  sendPasswordReset: (email: string) => Promise<void>;
  signInAsDemoOwner: () => void;
  waiterSession: WaiterSession | null;
  signInAsWaiter: (session: WaiterSession) => void;
  signOutWaiter: () => void;
  kitchenSession: KitchenSession | null;
  signInAsKitchen: (session: KitchenSession) => void;
  signOutKitchen: () => void;
  signOut: () => Promise<void>;
  isDemoUser: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const DEMO_USER_KEY = 'vsw_demo_auth_active';
const LEGACY_SUPER_ADMIN_KEY = 'vsw_super_admin_active';
const WAITER_SESSION_KEY = 'vsw_waiter_session';
const KITCHEN_SESSION_KEY = 'vsw_kitchen_session';
const ACTIVE_REST_KEY = 'vsw_active_restaurant_id';
const BACKEND_SESSION_KEY = 'vsw_backend_session_id';
export const SUPER_ADMIN_EMAIL = 'v1suwagaraj@gmail.com';

const ALLOW_DEV_DEMO_AUTH = Boolean(
  import.meta.env?.DEV && import.meta.env?.VITE_ALLOW_DEMO_AUTH === 'true'
);

function readStoredJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [backendUser, setBackendUser] = useState<BackendUserContext | null>(null);
  const [backendSessionId, setBackendSessionId] = useState<string | null>(() => {
    try {
      return sessionStorage.getItem(BACKEND_SESSION_KEY);
    } catch {
      return null;
    }
  });
  const [accessibleTenants, setAccessibleTenants] = useState<UserTenantMembership[]>([]);
  const [userRole, setUserRole] = useState<string>('guest');
  const [needsOnboarding, setNeedsOnboarding] = useState<boolean>(false);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState('');

  const [isDemoUser, setIsDemoUser] = useState<boolean>(() => {
    if (!ALLOW_DEV_DEMO_AUTH) {
      localStorage.removeItem(DEMO_USER_KEY);
      return false;
    }
    return localStorage.getItem(DEMO_USER_KEY) === 'true';
  });
  const [waiterSession, setWaiterSession] = useState<WaiterSession | null>(() => {
    return readStoredJson<WaiterSession>(WAITER_SESSION_KEY);
  });
  const [kitchenSession, setKitchenSession] = useState<KitchenSession | null>(() => {
    return readStoredJson<KitchenSession>(KITCHEN_SESSION_KEY);
  });
  const [activeRestaurantId, setActiveRestaurantIdState] = useState<string>(() => {
    const stored = localStorage.getItem(ACTIVE_REST_KEY);
    if (stored && !isRestaurantDeleted(stored)) return stored;
    const localBusinesses = getCachedLocalRestaurants(false);
    if (localBusinesses.length > 0) return localBusinesses[0].id;
    return '';
  });

  // Remove any legacy localStorage super-admin elevation flag immediately
  useEffect(() => {
    try {
      localStorage.removeItem(LEGACY_SUPER_ADMIN_KEY);
    } catch {}
  }, []);

  // Strict RBAC precedence: Super Admin comes only from verified backend claims or verified Firebase email
  const isVerifiedFirebaseSuperAdmin = Boolean(
    user?.email &&
      user.emailVerified &&
      user.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
  );
  const isSuperAdmin =
    !waiterSession &&
    !kitchenSession &&
    Boolean(backendUser?.is_super_admin || isVerifiedFirebaseSuperAdmin);

  const setActiveRestaurantId = (id: string) => {
    setActiveRestaurantIdState(id);
    if (id) {
      localStorage.setItem(ACTIVE_REST_KEY, id);
    } else {
      localStorage.removeItem(ACTIVE_REST_KEY);
    }
    if (waiterSession) {
      setUserRole('waiter');
      return;
    }
    if (kitchenSession) {
      setUserRole('kitchen');
      return;
    }
    if (isSuperAdmin) {
      setUserRole('super_admin');
      return;
    }
    if (backendUser) {
      const role = backendUser.tenant_roles?.[id] || 'owner';
      setUserRole(role);
    }
  };

  const registerTenantMembership = (restaurantId: string, restaurantName: string) => {
    setActiveRestaurantIdState(restaurantId);
    localStorage.setItem(ACTIVE_REST_KEY, restaurantId);
    setAccessibleTenants((prev) => {
      const filtered = prev.filter((t) => t.restaurant_id !== restaurantId);
      return [
        {
          restaurant_id: restaurantId,
          restaurant_name: restaurantName,
          role: 'owner',
          is_active: true,
        },
        ...filtered,
      ];
    });
    setBackendUser((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        roles: prev.roles.includes('owner') ? prev.roles : [...prev.roles, 'owner'],
        tenant_roles: { ...prev.tenant_roles, [restaurantId]: 'owner' },
      };
    });
    if (!waiterSession && !kitchenSession) {
      setUserRole(isSuperAdmin ? 'super_admin' : 'owner');
    }
  };

  const unregisterTenantMembership = (restaurantId: string) => {
    setAccessibleTenants((prev) => {
      const remaining = prev.filter((t) => t.restaurant_id !== restaurantId);
      if (activeRestaurantId === restaurantId) {
        const localFallback = getCachedLocalRestaurants(false);
        const nextId = remaining[0]?.restaurant_id || localFallback[0]?.id || '';
        setActiveRestaurantIdState(nextId);
        if (nextId) {
          localStorage.setItem(ACTIVE_REST_KEY, nextId);
        } else {
          localStorage.removeItem(ACTIVE_REST_KEY);
        }
      }
      return remaining;
    });
  };

  const syncBackendUser = async (token: string, restId: string, firebaseUser?: User | null) => {
    const activeFbUser = firebaseUser !== undefined ? firebaseUser : auth.currentUser;
    setAuthError('');

    try {
      const res = await verifyAuthToken(token, restId || undefined);
      if (res && res.user) {
        if (res.session_id) {
          setBackendSessionId(res.session_id);
          try {
            sessionStorage.setItem(BACKEND_SESSION_KEY, res.session_id);
          } catch {}
        }

        const verifiedSuper = Boolean(res.user.is_super_admin);
        setBackendUser(res.user);
        let mergedTenants = res.accessible_tenants || [];

        if (activeFbUser) {
          // Merge Firestore-owned restaurants when backend database has not been seeded yet
          try {
            const owned = await fetchOwnedRestaurants(activeFbUser.uid);
            if (owned.length > 0) {
              const ownedTenants: UserTenantMembership[] = owned.map((r) => ({
                restaurant_id: r.id,
                restaurant_name: r.name,
                role: 'owner',
                is_active: r.isActive !== false,
              }));
              mergedTenants = [
                ...mergedTenants,
                ...ownedTenants.filter(
                  (o) => !mergedTenants.some((t) => t.restaurant_id === o.restaurant_id)
                ),
              ];
            }
          } catch {}

          // Merge Firestore RBAC memberships
          try {
            const memSnap = await getDocs(
              query(
                collection(db, 'restaurantMembers'),
                where('userEmail', '==', (activeFbUser.email || '').toLowerCase())
              )
            );
            memSnap.docs.forEach((d) => {
              const m = d.data();
              if (
                m?.restaurantId &&
                m?.isActive !== false &&
                !mergedTenants.some((t) => t.restaurant_id === m.restaurantId)
              ) {
                mergedTenants.push({
                  restaurant_id: m.restaurantId,
                  restaurant_name: m.restaurantName || m.restaurantId,
                  role: m.role || 'staff',
                  is_active: true,
                });
              }
            });
          } catch {}
        }

        const activeTenants = mergedTenants.filter((t) => !isRestaurantDeleted(t.restaurant_id));
        setAccessibleTenants(activeTenants);

        if (!verifiedSuper && activeTenants.length === 0) {
          setNeedsOnboarding(true);
        } else {
          setNeedsOnboarding(false);
        }

        if (
          (!restId || isRestaurantDeleted(restId)) &&
          activeTenants[0]?.restaurant_id &&
          !verifiedSuper
        ) {
          setActiveRestaurantIdState(activeTenants[0].restaurant_id);
          localStorage.setItem(ACTIVE_REST_KEY, activeTenants[0].restaurant_id);
        }

        if (verifiedSuper) {
          setUserRole('super_admin');
        } else {
          const effectiveRest = restId || activeTenants[0]?.restaurant_id || '';
          const matchedTenant = activeTenants.find((t) => t.restaurant_id === effectiveRest);
          const role =
            matchedTenant?.role ||
            res.user.tenant_roles?.[effectiveRest] ||
            (res.user.roles?.find((r) => r !== 'user') ?? 'owner');
          setUserRole(role);
        }
      }
    } catch (err: any) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403 || err.status === 429)) {
        setBackendUser(null);
        setAccessibleTenants([]);
        setUserRole('guest');
        setAuthError(err.message);
        throw err;
      }

      // Network / Vite proxy fallback ONLY when Firebase Auth holds a real verified user session
      if (activeFbUser) {
        const fbSuper = Boolean(
          activeFbUser.email &&
            activeFbUser.emailVerified &&
            activeFbUser.email.toLowerCase() === SUPER_ADMIN_EMAIL.toLowerCase()
        );
        let fallbackTenants: UserTenantMembership[] = [];
        try {
          const owned = await fetchOwnedRestaurants(activeFbUser.uid);
          fallbackTenants = owned
            .filter((r) => !isRestaurantDeleted(r.id))
            .map((r) => ({
              restaurant_id: r.id,
              restaurant_name: r.name,
              role: 'owner',
              is_active: r.isActive !== false,
            }));
        } catch {}

        const tenantRoles: Record<string, string> = {};
        fallbackTenants.forEach((t) => {
          tenantRoles[t.restaurant_id] = t.role;
        });

        setBackendUser({
          uid: activeFbUser.uid,
          email: activeFbUser.email || '',
          email_verified: activeFbUser.emailVerified,
          display_name: activeFbUser.displayName || activeFbUser.email?.split('@')[0] || 'User',
          is_super_admin: fbSuper,
          roles: fbSuper ? ['super_admin', 'user'] : ['owner', 'user'],
          tenant_roles: tenantRoles,
        });
        setAccessibleTenants(fallbackTenants);
        setUserRole(fbSuper ? 'super_admin' : 'owner');
      } else {
        setBackendUser(null);
        setAccessibleTenants([]);
        setUserRole('guest');
      }
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (waiterSession) {
        setUserRole('waiter');
        setBackendUser((prev) =>
          prev && prev.uid === waiterSession.waiterId
            ? prev
            : {
                uid: `waiter:${waiterSession.waiterId}`,
                email: `${waiterSession.employeeCode.toLowerCase()}@waiter.vswresto.local`,
                email_verified: true,
                display_name: waiterSession.name,
                is_super_admin: false,
                roles: ['waiter', 'staff'],
                tenant_roles: { [waiterSession.restaurantId]: 'waiter' },
                session_id: waiterSession.sessionId || null,
              }
        );
        setLoading(false);
        return;
      }
      if (kitchenSession) {
        setUserRole('kitchen');
        setBackendUser((prev) =>
          prev && prev.uid === `kds:${kitchenSession.restaurantId}`
            ? prev
            : {
                uid: `kds:${kitchenSession.restaurantId}`,
                email: `kds.${kitchenSession.restaurantId.toLowerCase()}@kitchen.vswresto.local`,
                email_verified: true,
                display_name: kitchenSession.stationName,
                is_super_admin: false,
                roles: ['kitchen', 'staff'],
                tenant_roles: { [kitchenSession.restaurantId]: 'kitchen' },
                session_id: kitchenSession.sessionId || null,
              }
        );
        setLoading(false);
        return;
      }

      if (firebaseUser) {
        setUser(firebaseUser);
        setIsDemoUser(false);
        localStorage.removeItem(DEMO_USER_KEY);
        try {
          const token = await firebaseUser.getIdToken();
          await syncBackendUser(token, activeRestaurantId, firebaseUser);
        } catch (err) {
          console.warn('Backend authentication sync notice:', err);
        }
      } else if (ALLOW_DEV_DEMO_AUTH && isDemoUser) {
        setUser(null);
        try {
          await syncBackendUser('mock-owner-token', activeRestaurantId, null);
        } catch {
          setBackendUser(null);
        }
      } else {
        setUser(null);
        setBackendUser(null);
        setAccessibleTenants([]);
        setUserRole('guest');
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [isDemoUser, waiterSession, kitchenSession, activeRestaurantId]);

  const signInWithGoogle = async (): Promise<User> => {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });

    let result;
    try {
      result = await signInWithPopup(auth, provider);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        const cancelledErr = new Error(
          'Google sign-in window was closed before completing login. Please try again.'
        ) as Error & { code?: string };
        cancelledErr.code = code;
        throw cancelledErr;
      }
      if (code === 'auth/popup-blocked') {
        const blockedErr = new Error(
          'Sign-in popup was blocked by your browser. Please allow popups for this site and try again.'
        ) as Error & { code?: string };
        blockedErr.code = code;
        throw blockedErr;
      }
      throw err;
    }

    localStorage.removeItem(WAITER_SESSION_KEY);
    localStorage.removeItem(KITCHEN_SESSION_KEY);
    setWaiterSession(null);
    setKitchenSession(null);

    setUser(result.user);
    setIsDemoUser(false);
    localStorage.removeItem(DEMO_USER_KEY);
    const token = await result.user.getIdToken();
    await syncBackendUser(token, activeRestaurantId, result.user);
    return result.user;
  };

  const signInWithEmail = async (email: string, pass: string): Promise<User> => {
    localStorage.removeItem(WAITER_SESSION_KEY);
    localStorage.removeItem(KITCHEN_SESSION_KEY);
    setWaiterSession(null);
    setKitchenSession(null);

    const result = await signInWithEmailAndPassword(auth, email, pass);
    setUser(result.user);
    setIsDemoUser(false);
    localStorage.removeItem(DEMO_USER_KEY);
    const token = await result.user.getIdToken();
    await syncBackendUser(token, activeRestaurantId, result.user);
    return result.user;
  };

  const signUpWithEmail = async (email: string, pass: string, displayName?: string): Promise<User> => {
    localStorage.removeItem(WAITER_SESSION_KEY);
    localStorage.removeItem(KITCHEN_SESSION_KEY);
    setWaiterSession(null);
    setKitchenSession(null);

    const result = await createUserWithEmailAndPassword(auth, email, pass);
    if (displayName && displayName.trim()) {
      try {
        await updateProfile(result.user, { displayName: displayName.trim() });
      } catch (profileErr) {
        console.warn('Display name update notice:', profileErr);
      }
    }
    setUser(result.user);
    setIsDemoUser(false);
    localStorage.removeItem(DEMO_USER_KEY);
    const token = await result.user.getIdToken();
    await syncBackendUser(token, activeRestaurantId, result.user);
    return result.user;
  };

  const sendPasswordReset = async (email: string): Promise<void> => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      throw new Error('Please enter your registered email address.');
    }
    await sendPasswordResetEmail(auth, cleanEmail);
  };

  const signInAsDemoOwner = () => {
    if (!ALLOW_DEV_DEMO_AUTH) {
      setAuthError('Demo sign-in is disabled outside local development mode.');
      return;
    }
    localStorage.removeItem(WAITER_SESSION_KEY);
    localStorage.removeItem(KITCHEN_SESSION_KEY);
    setWaiterSession(null);
    setKitchenSession(null);
    setIsDemoUser(true);
    localStorage.setItem(DEMO_USER_KEY, 'true');
    syncBackendUser('mock-owner-token', activeRestaurantId, null).catch(() => {});
  };

  const signInAsWaiter = (session: WaiterSession) => {
    localStorage.removeItem(DEMO_USER_KEY);
    localStorage.removeItem(LEGACY_SUPER_ADMIN_KEY);
    localStorage.removeItem(KITCHEN_SESSION_KEY);
    setIsDemoUser(false);
    setKitchenSession(null);
    setWaiterSession(session);
    localStorage.setItem(WAITER_SESSION_KEY, JSON.stringify(session));
    setActiveRestaurantIdState(session.restaurantId);
    localStorage.setItem(ACTIVE_REST_KEY, session.restaurantId);
    setUserRole('waiter');
    setBackendUser({
      uid: session.waiterId,
      email: `${session.employeeCode.toLowerCase()}@waiter.vswresto.local`,
      email_verified: true,
      display_name: session.name,
      is_super_admin: false,
      roles: ['waiter', 'staff'],
      tenant_roles: { [session.restaurantId]: 'waiter' },
    });
  };

  const signOutWaiter = () => {
    const sessId = waiterSession?.sessionId;
    const tok = waiterSession?.token;
    localStorage.removeItem(WAITER_SESSION_KEY);
    setWaiterSession(null);
    setBackendUser(null);
    setUserRole('guest');
    if (sessId || tok) {
      logoutBackendSession(sessId, tok).catch(() => {});
    }
  };

  const signInAsKitchen = (session: KitchenSession) => {
    localStorage.removeItem(DEMO_USER_KEY);
    localStorage.removeItem(LEGACY_SUPER_ADMIN_KEY);
    localStorage.removeItem(WAITER_SESSION_KEY);
    setIsDemoUser(false);
    setWaiterSession(null);
    setKitchenSession(session);
    localStorage.setItem(KITCHEN_SESSION_KEY, JSON.stringify(session));
    setActiveRestaurantIdState(session.restaurantId);
    localStorage.setItem(ACTIVE_REST_KEY, session.restaurantId);
    setUserRole('kitchen');
    setBackendUser({
      uid: `kds:${session.restaurantId}`,
      email: `kds.${session.restaurantId.toLowerCase()}@kitchen.vswresto.local`,
      email_verified: true,
      display_name: session.stationName || session.staffName,
      is_super_admin: false,
      roles: ['kitchen', 'staff'],
      tenant_roles: { [session.restaurantId]: 'kitchen' },
      session_id: session.sessionId || null,
    });
  };

  const signOutKitchen = () => {
    const sessId = kitchenSession?.sessionId;
    const tok = kitchenSession?.token;
    localStorage.removeItem(KITCHEN_SESSION_KEY);
    setKitchenSession(null);
    setBackendUser(null);
    setUserRole('guest');
    if (sessId || tok) {
      logoutBackendSession(sessId, tok).catch(() => {});
    }
  };

  const signOut = async () => {
    const staffTok = waiterSession?.token || kitchenSession?.token || null;
    const staffSessId = waiterSession?.sessionId || kitchenSession?.sessionId || null;
    await logoutBackendSession(backendSessionId || staffSessId, staffTok);
    setBackendSessionId(null);
    try {
      sessionStorage.removeItem(BACKEND_SESSION_KEY);
    } catch {}

    setIsDemoUser(false);
    setWaiterSession(null);
    setKitchenSession(null);
    setAuthError('');
    localStorage.removeItem(DEMO_USER_KEY);
    localStorage.removeItem(LEGACY_SUPER_ADMIN_KEY);
    localStorage.removeItem(WAITER_SESSION_KEY);
    localStorage.removeItem(KITCHEN_SESSION_KEY);
    localStorage.removeItem(ACTIVE_REST_KEY);
    try {
      await firebaseSignOut(auth);
    } catch {}
    setUser(null);
    setBackendUser(null);
    setAccessibleTenants([]);
    setUserRole('guest');
    setNeedsOnboarding(false);
    const remainingLocal = getCachedLocalRestaurants(false);
    setActiveRestaurantIdState(remainingLocal[0]?.id || '');
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        backendUser,
        userRole,
        isSuperAdmin,
        accessibleTenants,
        needsOnboarding,
        loading,
        authError,
        activeRestaurantId,
        setActiveRestaurantId,
        registerTenantMembership,
        unregisterTenantMembership,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        signInAsDemoOwner,
        waiterSession,
        signInAsWaiter,
        signOutWaiter,
        kitchenSession,
        signInAsKitchen,
        signOutKitchen,
        signOut,
        isDemoUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
