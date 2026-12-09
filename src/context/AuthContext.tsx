import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile } from '../types';

interface AuthContextType {
  user: UserProfile | null;
  isAdmin: boolean;
  adminAuthChecked: boolean;
  adminEmail: string | null;
  adminSetupRequired: boolean;
  adminToken: string | null;
  customerLogin: (email: string, password: string) => Promise<{ success: boolean; error?: string; pendingVerification?: boolean; email?: string }>;
  customerRegisterInitiate: (fullName: string, email: string, password: string) => Promise<{ success: boolean; error?: string; devOtp?: string; message?: string }>;
  customerVerifyOtp: (email: string, otp: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  customerResendOtp: (email: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  requestPasswordResetOtp: (email: string) => Promise<{ success: boolean; error?: string; devOtp?: string; message?: string }>;
  verifyPasswordResetOtp: (email: string, otp: string) => Promise<{ success: boolean; error?: string; resetToken?: string; message?: string }>;
  completePasswordReset: (email: string, otp: string, newPassword: string, resetToken?: string) => Promise<{ success: boolean; error?: string; message?: string }>;
  customerLogout: () => void;
  adminLogin: (technicalEmail: string, accessKey: string) => Promise<{ success: boolean; error?: string; setupRequired?: boolean }>;
  adminBootstrap: (technicalEmail: string, accessKey: string) => Promise<{ success: boolean; error?: string }>;
  adminLogout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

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
  const [adminSetupRequired, setAdminSetupRequired] = useState<boolean>(false);

  // Verify existing server-side HttpOnly admin session cookie on mount
  useEffect(() => {
    let cancelled = false;
    try {
      localStorage.removeItem('spinel_admin_token');
    } catch {}

    const verifySession = async () => {
      try {
        const res = await fetch('/api/admin/verify', {
          credentials: 'include',
          headers: { 'X-Requested-With': 'SpinelAdminPortal' }
        });
        if (!cancelled && res.ok) {
          const data = await res.json();
          setIsAdmin(true);
          setAdminEmail(data?.email || null);
          setAdminToken(data?.token || null);
          setAdminSetupRequired(false);
          return;
        }

        if (!cancelled) {
          setIsAdmin(false);
          setAdminEmail(null);
          setAdminToken(null);
          try {
            const statusRes = await fetch('/api/admin/status', {
              credentials: 'include'
            });
            if (!cancelled && statusRes.ok) {
              const statusData = await statusRes.json();
              setAdminSetupRequired(Boolean(statusData?.setupRequired));
            }
          } catch {}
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
  }, []);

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
  ): Promise<{ success: boolean; error?: string; setupRequired?: boolean }> => {
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SpinelAdminPortal'
        },
        body: JSON.stringify({ technicalEmail, accessKey })
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 403 && data?.setupRequired) {
        setAdminSetupRequired(true);
        return { success: false, error: data.error, setupRequired: true };
      }

      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Authentication failed' };
      }

      setAdminToken(data.token || null);
      setAdminEmail(data.email || technicalEmail.trim().toLowerCase());
      setIsAdmin(true);
      setAdminSetupRequired(false);
      setAdminAuthChecked(true);
      try {
        localStorage.removeItem('spinel_admin_token');
      } catch {}

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Server connection error during admin verification' };
    }
  };

  const adminBootstrap = async (
    technicalEmail: string,
    accessKey: string
  ): Promise<{ success: boolean; error?: string }> => {
    try {
      const res = await fetch('/api/admin/bootstrap', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'SpinelAdminPortal'
        },
        body: JSON.stringify({ technicalEmail, accessKey })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        return { success: false, error: data.error || 'Failed to configure administrator credentials.' };
      }

      setAdminToken(data.token || null);
      setAdminEmail(data.email || technicalEmail.trim().toLowerCase());
      setIsAdmin(true);
      setAdminSetupRequired(false);
      setAdminAuthChecked(true);
      try {
        localStorage.removeItem('spinel_admin_token');
      } catch {}

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Server connection error configuring admin credentials' };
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
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-Requested-With': 'SpinelAdminPortal',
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
        adminSetupRequired,
        adminToken,
        customerLogin,
        customerRegisterInitiate,
        customerVerifyOtp,
        customerResendOtp,
        requestPasswordResetOtp,
        verifyPasswordResetOtp,
        completePasswordReset,
        customerLogout,
        adminLogin,
        adminBootstrap,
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
