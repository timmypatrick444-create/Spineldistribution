import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { UserProfile } from '../types';
import { isAdminSubdomainHost, isQuoteSubdomainHost, getStorefrontOrigin } from '../utils/portalRouting';

interface AuthContextType {
  user: UserProfile | null;
  isAdmin: boolean;
  adminAuthChecked: boolean;
  adminEmail: string | null;
  adminToken: string | null;
  getAdminApiUrl: (endpoint: string) => string;
  isQuoteManager: boolean;
  quoteAuthChecked: boolean;
  quoteEmail: string | null;
  quoteToken: string | null;
  getQuoteApiUrl: (endpoint: string) => string;
  verifyQuoteSession: () => Promise<boolean>;
  quoteLogin: (technicalEmail: string, accessKey: string) => Promise<{ success: boolean; error?: string }>;
  quoteLogout: () => Promise<void>;
  customerLogin: (email: string, password: string) => Promise<{ success: boolean; error?: string; pendingVerification?: boolean; email?: string }>;
  customerRegisterInitiate: (fullName: string, email: string, password: string) => Promise<{ success: boolean; error?: string; devOtp?: string; message?: string }>;
  customerVerifyOtp: (email: string, otp: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  customerResendOtp: (email: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  requestPasswordResetOtp: (email: string) => Promise<{ success: boolean; error?: string; devOtp?: string; message?: string }>;
  verifyPasswordResetOtp: (email: string, otp: string) => Promise<{ success: boolean; error?: string; resetToken?: string; message?: string }>;
  completePasswordReset: (email: string, otp: string, newPassword: string, resetToken?: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  customerLogout: () => void;
  adminLogin: (technicalEmail: string, accessKey: string) => Promise<{ success: boolean; error?: string }>;
  adminLogout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function isNonJsonNotFoundResponse(res: Response): boolean {
  const ct = (res.headers.get('content-type') || '').toLowerCase();
  return res.status === 404 && !ct.includes('application/json');
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const saved = localStorage.getItem('spinel_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  // Admin session tokens remain strictly in React memory (never persisted in localStorage)
  // and are backed across reloads by the server's HttpOnly cookie.
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [adminAuthChecked, setAdminAuthChecked] = useState<boolean>(false);
  const adminApiBaseRef = useRef<string>('');

  // Quote portal session tokens remain strictly in React memory (never persisted in localStorage)
  // and are backed across reloads by the server's HttpOnly cookie.
  const [quoteToken, setQuoteToken] = useState<string | null>(null);
  const [quoteEmail, setQuoteEmail] = useState<string | null>(null);
  const [isQuoteManager, setIsQuoteManager] = useState<boolean>(false);
  const [quoteAuthChecked, setQuoteAuthChecked] = useState<boolean>(false);
  const quoteApiBaseRef = useRef<string>('');
  const quoteTokenRef = useRef<string | null>(null);

  useEffect(() => {
    quoteTokenRef.current = quoteToken;
  }, [quoteToken]);

  const getAdminApiUrl = useCallback((endpoint: string): string => {
    if (!endpoint) return endpoint;
    if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
      return endpoint;
    }
    const base = adminApiBaseRef.current;
    return base ? `${base}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}` : endpoint;
  }, []);

  const getQuoteApiUrl = useCallback((endpoint: string): string => {
    if (!endpoint) return endpoint;
    if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
      return endpoint;
    }
    const base = quoteApiBaseRef.current;
    return base ? `${base}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}` : endpoint;
  }, []);

  const verifyQuoteSession = useCallback(async (): Promise<boolean> => {
    try {
      const headers: Record<string, string> = { 'X-Requested-With': 'SpinelQuotePortal' };
      if (quoteTokenRef.current) {
        headers.Authorization = `Bearer ${quoteTokenRef.current}`;
      }
      let res = await fetch(getQuoteApiUrl('/api/quote-portal/verify'), {
        credentials: 'include',
        headers
      });

      if (isNonJsonNotFoundResponse(res) && isQuoteSubdomainHost()) {
        const fallbackBase = getStorefrontOrigin();
        if (fallbackBase && fallbackBase !== window.location.origin) {
          quoteApiBaseRef.current = fallbackBase;
          res = await fetch(`${fallbackBase}/api/quote-portal/verify`, {
            credentials: 'include',
            headers
          });
        }
      }

      if (res.ok) {
        const data = await res.json();
        setIsQuoteManager(true);
        setQuoteEmail(data?.email || null);
        setQuoteToken(data?.token || quoteTokenRef.current || null);
        return true;
      }

      setIsQuoteManager(false);
      setQuoteEmail(null);
      setQuoteToken(null);
      return false;
    } catch {
      setIsQuoteManager(false);
      setQuoteToken(null);
      return false;
    } finally {
      setQuoteAuthChecked(true);
    }
  }, [getQuoteApiUrl]);

  // Verify existing server-side HttpOnly quote portal cookie when visiting quote subdomain or /quote-portal
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isQuoteSubdomainHost() || window.location.pathname.startsWith('/quote-portal')) {
      verifyQuoteSession();
    } else {
      setQuoteAuthChecked(true);
    }
  }, [verifyQuoteSession]);

  // Verify existing server-side HttpOnly admin session cookie on mount
  useEffect(() => {
    let cancelled = false;
    try {
      localStorage.removeItem('spinel_admin_token');
    } catch {}

    const verifySession = async () => {
      try {
        let res = await fetch(getAdminApiUrl('/api/admin/verify'), {
          credentials: 'include',
          headers: { 'X-Requested-With': 'SpinelAdminPortal' }
        });

        // If admin subdomain has no Node/Passenger mount, Apache returns HTML 404 for /api/*;
        // automatically route admin API calls to the primary storefront backend over allowlisted CORS.
        if (isNonJsonNotFoundResponse(res) && isAdminSubdomainHost()) {
          const fallbackBase = getStorefrontOrigin();
          if (fallbackBase && fallbackBase !== window.location.origin) {
            adminApiBaseRef.current = fallbackBase;
            res = await fetch(`${fallbackBase}/api/admin/verify`, {
              credentials: 'include',
              headers: { 'X-Requested-With': 'SpinelAdminPortal' }
            });
          }
        }

        if (!cancelled && res.ok) {
          const data = await res.json();
          setIsAdmin(true);
          setAdminEmail(data?.email || null);
          setAdminToken(data?.token || null);
          return;
        }

        if (!cancelled) {
          setIsAdmin(false);
          setAdminEmail(null);
          setAdminToken(null);
        }
      } catch {
        if (!cancelled) {
          setIsAdmin(false);
          setAdminToken(null);
        }
      } finally {
        if (!cancelled) {
          setAdminAuthChecked(true);
        }
      }
    };

    verifySession();
    return () => {
      cancelled = true;
    };
  }, [getAdminApiUrl]);

  const customerLogin = async (email: string, password: string): Promise<{ success: boolean; error?: string; pendingVerification?: boolean; email?: string }> => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Authentication failed. Please check your credentials.',
          pendingVerification: data.pendingVerification,
          email: data.email
        };
      }

      const profile: UserProfile = {
        id: String(data.user.id || `usr_${Date.now()}`),
        email: data.user.email,
        fullName: data.user.fullName || data.user.email.split('@')[0],
        verificationStatus: data.user.verificationStatus || 'Verified',
        createdAt: new Date().toISOString()
      };

      setUser(profile);
      localStorage.setItem('spinel_user', JSON.stringify(profile));
      if (data.token) {
        localStorage.setItem('spinel_user_token', data.token);
      }

      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Server connection error during login.'
      };
    }
  };

  const customerRegisterInitiate = async (
    fullName: string,
    email: string,
    password: string
  ): Promise<{ success: boolean; error?: string; devOtp?: string; message?: string }> => {
    try {
      const res = await fetch('/api/auth/register-initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fullName, email, password })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Failed to initiate account registration.'
        };
      }

      return {
        success: true,
        message: data.message,
        devOtp: data.devOtp
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Server connection error during registration.'
      };
    }
  };

  const customerVerifyOtp = async (
    email: string,
    otp: string
  ): Promise<{ success: boolean; error?: string; message?: string }> => {
    try {
      const res = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Invalid verification code.'
        };
      }

      const profile: UserProfile = {
        id: String(data.user.id || `usr_${Date.now()}`),
        email: data.user.email,
        fullName: data.user.fullName || data.user.email.split('@')[0],
        verificationStatus: data.user.verificationStatus || 'Verified',
        createdAt: new Date().toISOString()
      };

      setUser(profile);
      localStorage.setItem('spinel_user', JSON.stringify(profile));
      if (data.token) {
        localStorage.setItem('spinel_user_token', data.token);
      }

      return { success: true, message: data.message };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Connection error during OTP verification.'
      };
    }
  };

  const customerResendOtp = async (
    email: string
  ): Promise<{ success: boolean; error?: string; message?: string }> => {
    try {
      const res = await fetch('/api/auth/resend-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Failed to resend verification code.'
        };
      }

      return { success: true, message: data.message };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Network error while requesting code resend.'
      };
    }
  };

  const requestPasswordResetOtp = async (
    email: string
  ): Promise<{ success: boolean; error?: string; devOtp?: string; message?: string }> => {
    try {
      const res = await fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Failed to request password reset code.'
        };
      }

      return {
        success: true,
        message: data.message,
        devOtp: data.devOtp
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Server connection error during password reset request.'
      };
    }
  };

  const verifyPasswordResetOtp = async (
    email: string,
    otp: string
  ): Promise<{ success: boolean; error?: string; resetToken?: string; message?: string }> => {
    try {
      const res = await fetch('/api/auth/verify-reset-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Invalid verification code.'
        };
      }

      return {
        success: true,
        resetToken: data.resetToken,
        message: data.message
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Server connection error during OTP verification.'
      };
    }
  };

  const completePasswordReset = async (
    email: string,
    otp: string,
    newPassword: string,
    resetToken?: string
  ): Promise<{ success: boolean; error?: string; message?: string }> => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, otp, newPassword, resetToken })
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        return {
          success: false,
          error: data.error || 'Failed to update password.'
        };
      }

      return {
        success: true,
        message: data.message
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Server connection error updating password.'
      };
    }
  };

  const customerLogout = () => {
    const token = localStorage.getItem('spinel_user_token');
    if (token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => {});
    }
    setUser(null);
    localStorage.removeItem('spinel_user');
    localStorage.removeItem('spinel_user_token');
  };

  const adminLogin = async (
    technicalEmail: string,
    accessKey: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const sendLoginRequest = (targetBase = adminApiBaseRef.current) => {
        const url = targetBase ? `${targetBase}/api/admin/login` : '/api/admin/login';
        return fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SpinelAdminPortal'
          },
          body: JSON.stringify({ technicalEmail, accessKey })
        });
      };

      let res = await sendLoginRequest();
      let contentType = (res.headers.get('content-type') || '').toLowerCase();

      // If admin subdomain serves static SPA via Apache (HTTP 404 HTML for /api/*), route to primary Node backend
      if (isNonJsonNotFoundResponse(res) && isAdminSubdomainHost() && !adminApiBaseRef.current) {
        const fallbackBase = getStorefrontOrigin();
        if (fallbackBase && fallbackBase !== window.location.origin) {
          adminApiBaseRef.current = fallbackBase;
          res = await sendLoginRequest(fallbackBase);
          contentType = (res.headers.get('content-type') || '').toLowerCase();
        }
      }

      // If an edge proxy redirected through a temporary cookie check page, retry the POST once
      if ((res.redirected || res.url.includes('__cookie_check') || !contentType.includes('application/json')) && res.status < 400) {
        res = await sendLoginRequest();
        contentType = (res.headers.get('content-type') || '').toLowerCase();
      }

      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data.success) {
        const fallbackError = !contentType.includes('application/json')
          ? `Server returned unexpected response (HTTP ${res.status}). Please refresh and try again.`
          : `Authentication failed (HTTP ${res.status})`;
        return { success: false, error: data.error || fallbackError };
      }

      setAdminToken(data.token || null);
      setAdminEmail(data.email || technicalEmail.trim().toLowerCase());
      setIsAdmin(true);
      setAdminAuthChecked(true);
      try {
        localStorage.removeItem('spinel_admin_token');
      } catch {}

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Server connection error during admin verification' };
    }
  };

  const adminLogout = async () => {
    const token = adminToken;
    setAdminToken(null);
    setAdminEmail(null);
    setIsAdmin(false);
    try {
      localStorage.removeItem('spinel_admin_token');
    } catch {}

    try {
      await fetch(getAdminApiUrl('/api/admin/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'SpinelAdminPortal',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
    } catch {}
  };

  const quoteLogin = async (
    technicalEmail: string,
    accessKey: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const sendLoginRequest = (targetBase = quoteApiBaseRef.current) => {
        const url = targetBase ? `${targetBase}/api/quote-portal/login` : '/api/quote-portal/login';
        return fetch(url, {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'SpinelQuotePortal'
          },
          body: JSON.stringify({ technicalEmail, accessKey })
        });
      };

      let res = await sendLoginRequest();
      let contentType = (res.headers.get('content-type') || '').toLowerCase();

      if (isNonJsonNotFoundResponse(res) && isQuoteSubdomainHost() && !quoteApiBaseRef.current) {
        const fallbackBase = getStorefrontOrigin();
        if (fallbackBase && fallbackBase !== window.location.origin) {
          quoteApiBaseRef.current = fallbackBase;
          res = await sendLoginRequest(fallbackBase);
          contentType = (res.headers.get('content-type') || '').toLowerCase();
        }
      }

      const rawText = await res.text();
      let data: any = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }

      if (!res.ok || !data.success) {
        const fallbackError = !contentType.includes('application/json')
          ? `Server returned unexpected response (HTTP ${res.status}). Please refresh and try again.`
          : `Authentication failed (HTTP ${res.status})`;
        return { success: false, error: data.error || fallbackError };
      }

      setQuoteToken(data.token || null);
      setQuoteEmail(data.email || technicalEmail.trim().toLowerCase());
      setIsQuoteManager(true);
      setQuoteAuthChecked(true);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Server connection error during quote portal verification.' };
    }
  };

  const quoteLogout = async () => {
    const token = quoteToken;
    setQuoteToken(null);
    setQuoteEmail(null);
    setIsQuoteManager(false);

    try {
      await fetch(getQuoteApiUrl('/api/quote-portal/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'SpinelQuotePortal',
          ...(token ? { Authorization: `Bearer ${token}` } : {})
        }
      });
    } catch {}
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAdmin,
        adminAuthChecked,
        adminEmail,
        adminToken,
        getAdminApiUrl,
        isQuoteManager,
        quoteAuthChecked,
        quoteEmail,
        quoteToken,
        getQuoteApiUrl,
        verifyQuoteSession,
        quoteLogin,
        quoteLogout,
        customerLogin,
        customerRegisterInitiate,
        customerVerifyOtp,
        customerResendOtp,
        requestPasswordResetOtp,
        verifyPasswordResetOtp,
        completePasswordReset,
        customerLogout,
        adminLogin,
        adminLogout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
