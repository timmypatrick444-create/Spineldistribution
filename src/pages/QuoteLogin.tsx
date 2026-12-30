import React, { useState } from 'react';
import { FileText, KeyRound, Mail, AlertCircle, ArrowLeft, Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { isQuoteSubdomainHost, getStorefrontOrigin } from '../utils/portalRouting';

interface QuoteLoginProps {
  onSuccess: () => void;
  onNavigateHome?: () => void;
}

export const QuoteLogin: React.FC<QuoteLoginProps> = ({ onSuccess }) => {
  const { quoteLogin } = useAuth();
  const [technicalEmail, setTechnicalEmail] = useState('');
  const [accessKey, setAccessKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onQuoteSubdomain = isQuoteSubdomainHost();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!technicalEmail.trim() || !accessKey.trim()) {
      setError('Please provide both Technical Email and Access Key.');
      return;
    }

    try {
      setLoading(true);
      const result = await quoteLogin(technicalEmail.trim(), accessKey);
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
        <div className="text-center space-y-2">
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
          <div className="w-14 h-14 bg-amber-50 border border-amber-200 rounded-2xl flex items-center justify-center mx-auto text-[#c45500]">
            <FileText size={28} />
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight text-gray-900">
            Quote Portal Sign In
          </h1>
          <p className="text-xs text-gray-600">
            RFQ Management Console — Authorized Technical Staff Only
          </p>
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 text-red-700 p-3 rounded-lg text-xs flex items-start gap-2">
            <AlertCircle size={16} className="text-red-500 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          <div>
            <label htmlFor="quote-technical-email" className="block font-semibold text-gray-700 mb-1.5">
              Technical Email
            </label>
            <div className="relative">
              <input
                id="quote-technical-email"
                type="email"
                autoComplete="username"
                placeholder="Enter authorized technical email"
                value={technicalEmail}
                onChange={(e) => setTechnicalEmail(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-lg py-2.5 pl-9 pr-3 text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#e77600] focus:ring-1 focus:ring-[#e77600]"
                required
              />
              <Mail size={16} className="absolute left-3 top-3 text-gray-400" />
            </div>
          </div>

          <div>
            <label htmlFor="quote-access-key" className="block font-semibold text-gray-700 mb-1.5">
              Access Key
            </label>
            <div className="relative">
              <input
                id="quote-access-key"
                type={showKey ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter authorized access key"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                className="w-full bg-white border border-gray-300 rounded-lg py-2.5 pl-9 pr-10 text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#e77600] focus:ring-1 focus:ring-[#e77600]"
                required
              />
              <KeyRound size={16} className="absolute left-3 top-3 text-gray-400" />
              <button
                type="button"
                onClick={() => setShowKey(prev => !prev)}
                aria-label={showKey ? 'Hide access key' : 'Show access key'}
                className="absolute right-2.5 top-2.5 p-0.5 text-gray-400 hover:text-gray-700 cursor-pointer"
              >
                {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-[#ffd814] hover:bg-[#f7ca00] active:bg-[#f0b800] disabled:opacity-60 text-gray-900 font-bold py-2.5 px-4 rounded-lg shadow-xs transition-all cursor-pointer text-xs flex items-center justify-center gap-2 border border-[#fcd200] mt-2"
          >
            <FileText size={15} />
            <span>{loading ? 'Verifying Credentials...' : 'Sign In to Quote Dashboard'}</span>
          </button>
        </form>

        <div className="pt-2 border-t border-gray-100 text-center">
          <a
            href={onQuoteSubdomain ? getStorefrontOrigin() : '/'}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-800 transition-colors"
          >
            <ArrowLeft size={13} />
            <span>Return to Storefront</span>
          </a>
        </div>
      </div>
    </div>
  );
};
