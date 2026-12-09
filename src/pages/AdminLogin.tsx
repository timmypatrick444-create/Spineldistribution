import React, { useState } from 'react';
import { Shield, KeyRound, Mail, AlertCircle, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isAdminSubdomainHost, getStorefrontOrigin } from '../utils/portalRouting';

interface AdminLoginProps {
  onSuccess: () => void;
  onNavigateHome?: () => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onSuccess }) => {
  const { adminLogin, adminBootstrap, adminSetupRequired } = useAuth();
  const [technicalEmail, setTechnicalEmail] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [confirmAccessKey, setConfirmAccessKey] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onAdminSubdomain = isAdminSubdomainHost();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!technicalEmail.trim() || !accessKey.trim()) {
      setError('Please provide both Technical Email ID and Access Key.');
      return;
    }

    if (adminSetupRequired) {
      if (accessKey.trim().length < 8) {
        setError('Access Key must be at least 8 characters long.');
        return;
      }
      if (accessKey !== confirmAccessKey) {
        setError('Access Key confirmation does not match.');
        return;
      }
    }

    try {
      setLoading(true);
      const result = adminSetupRequired
        ? await adminBootstrap(technicalEmail.trim(), accessKey)
        : await adminLogin(technicalEmail.trim(), accessKey);

      if (result.success) {
        onSuccess();
      } else {
        setError(result.error || 'Access Denied: Invalid Technical Email or Access Key.');
      }
    } catch (err: any) {
      setError(err?.message || 'Access Denied: Invalid Technical Email or Access Key.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="w-full min-h-screen bg-[#eaeded] py-10 sm:py-16 px-3 sm:px-[20px] flex flex-col justify-center items-center font-sans">
      <div className="w-full max-w-md bg-white border border-gray-300 rounded-xl shadow-sm p-5 sm:p-8 space-y-6">
        
        {/* Brand Logo (when rendered as standalone portal on admin subdomain) & Security Shield Header */}
        <div className="text-center space-y-2">
          {onAdminSubdomain && (
            <div className="flex justify-center mb-3">
              <img
                src="https://res.cloudinary.com/bmv4hvtk/image/upload/v1795722782/Spinel_Orange_Logo.png"
                alt="SPINEL DISTRIBUTION"
                width={150}
                height={42}
                className="h-10 w-auto object-contain select-none"
                referrerPolicy="no-referrer"
              />
            </div>
          )}
          <div className="w-14 h-14 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto text-[#c45500]">
            <Shield size={28} />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">
            {adminSetupRequired ? 'Initialize Admin Portal' : 'Admin Sign In'}
          </h1>
          {adminSetupRequired && (
            <p className="text-xs text-gray-500">
              Register the primary Technical Email ID and Access Key for this server.
            </p>
          )}
        </div>

        {/* Error Alert */}
        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-xs flex items-start gap-2">
            <AlertCircle size={16} className="text-red-500 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Credentials Form */}
        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label htmlFor="admin-technical-email" className="block font-semibold text-gray-700 mb-1.5">
              Technical Email ID
            </label>
            <div className="relative">
              <input
                id="admin-technical-email"
                type="email"
                autoComplete="username"
                placeholder="tech-admin@spineldistribution.com"
                value={technicalEmail}
                onChange={(e) => setTechnicalEmail(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-lg py-2.5 pl-9 pr-3 text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#e77600] focus:ring-1 focus:ring-[#e77600]"
                required
              />
              <Mail size={16} className="absolute left-3 top-3 text-gray-400" />
            </div>
          </div>

          <div>
            <label htmlFor="admin-access-key" className="block font-semibold text-gray-700 mb-1.5">
              Access Key
            </label>
            <div className="relative">
              <input
                id="admin-access-key"
                type="password"
                autoComplete={adminSetupRequired ? 'new-password' : 'current-password'}
                placeholder="Enter authorized access key"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-lg py-2.5 pl-9 pr-3 text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#e77600] focus:ring-1 focus:ring-[#e77600]"
                required
              />
              <KeyRound size={16} className="absolute left-3 top-3 text-gray-400" />
            </div>
          </div>

          {adminSetupRequired && (
            <div>
              <label htmlFor="admin-confirm-access-key" className="block font-semibold text-gray-700 mb-1.5">
                Confirm Access Key
              </label>
              <div className="relative">
                <input
                  id="admin-confirm-access-key"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Re-enter authorized access key"
                  value={confirmAccessKey}
                  onChange={(e) => setConfirmAccessKey(e.target.value)}
                  className="w-full bg-white border border-gray-300 rounded-lg py-2.5 pl-9 pr-3 text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#e77600] focus:ring-1 focus:ring-[#e77600]"
                  required
                />
                <KeyRound size={16} className="absolute left-3 top-3 text-gray-400" />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#ffd814] hover:bg-[#f7ca00] active:bg-[#f0b800] disabled:opacity-60 text-gray-900 font-bold py-2.5 px-4 rounded-lg shadow-xs transition-all cursor-pointer text-xs flex items-center justify-center gap-2 border border-[#fcd200] mt-2"
          >
            <Shield size={15} />
            <span>
              {loading
                ? 'Verifying Credentials...'
                : adminSetupRequired
                ? 'Save Credentials & Sign In'
                : 'Sign In to Dashboard'}
            </span>
          </button>
        </form>

        {onAdminSubdomain && (
          <div className="pt-2 border-t border-gray-100 text-center">
            <a
              href={getStorefrontOrigin()}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-800 transition-colors"
            >
              <ArrowLeft size={13} />
              <span>Return to Storefront</span>
            </a>
          </div>
        )}
      </div>
    </div>
  );
};
