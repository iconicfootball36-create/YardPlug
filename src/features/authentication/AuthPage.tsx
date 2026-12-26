import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mail, MailCheck, Phone } from 'lucide-react';
import { useMarketplace } from '../../app/MarketplaceContext';
import { YardPlugLogo } from '../../components/YardPlugLogo';

type AuthMode = 'login' | 'register' | 'forgot';
type AuthMethod = 'email' | 'phone';

export const AuthPage: React.FC = () => {
  const {
    firebaseUser,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resetPassword,
    resendVerification,
    sendPhoneCode,
    verifyPhoneCode,
    clearPhoneVerification,
  } = useMarketplace();
  const navigate = useNavigate();

  const [method, setMethod] = useState<AuthMethod>('email');
  const [mode, setMode] = useState<AuthMode>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phoneInput, setPhoneInput] = useState('');
  const [sentToPhone, setSentToPhone] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    return () => {
      clearPhoneVerification();
    };
  }, [clearPhoneVerification]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (mode === 'login') {
        await signInWithEmail(email.trim(), password);
        navigate('/profile');
      } else if (mode === 'register') {
        await registerWithEmail(name.trim(), email.trim(), password);
        navigate('/profile');
      } else {
        await resetPassword(email.trim());
        setMode('login');
      }
    } catch {
      // toast already shown by context
    } finally {
      setBusy(false);
    }
  };

  const handleSendPhoneCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const normalized = await sendPhoneCode(phoneInput.trim());
      setSentToPhone(normalized);
      setOtpCode('');
    } catch {
      // toast already shown by context
    } finally {
      setBusy(false);
    }
  };

  const handleResendPhoneCode = async () => {
    if (!sentToPhone) return;
    setBusy(true);
    try {
      await sendPhoneCode(sentToPhone);
      setOtpCode('');
    } catch {
      // toast already shown by context
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPhoneCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await verifyPhoneCode(otpCode);
      navigate('/profile');
    } catch {
      // toast already shown by context
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
      navigate('/profile');
    } catch {
      // toast already shown by context
    } finally {
      setBusy(false);
    }
  };

  const switchMethod = (next: AuthMethod) => {
    setMethod(next);
    if (next === 'email') {
      clearPhoneVerification();
      setSentToPhone(null);
      setOtpCode('');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 pt-6 sm:pt-12 space-y-6">
      <div className="text-center space-y-2">
        <div className="flex justify-center">
          <YardPlugLogo size="lg" />
        </div>
        <h1 className="text-2xl font-extrabold text-[#172C35] pt-2">
          {method === 'phone'
            ? sentToPhone
              ? 'Enter verification code'
              : 'Sign in with phone'
            : mode === 'login'
              ? 'Welcome back'
              : mode === 'register'
                ? 'Create your account'
                : 'Reset your password'}
        </h1>
        <p className="text-sm text-slate-600">
          One account to shop products and sell or offer services on YardPlug.
        </p>
      </div>

      {firebaseUser && Boolean(firebaseUser.email) && !firebaseUser.emailVerified && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3 text-xs text-amber-900">
          <MailCheck className="w-5 h-5 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <p className="font-semibold">Verify your email address</p>
            <p>Check {firebaseUser.email} to unlock orders, bookings, and vendor applications.</p>
            <button
              type="button"
              onClick={resendVerification}
              className="font-bold underline"
            >
              Resend verification email
            </button>
          </div>
        </div>
      )}

      <div className="bg-white border border-slate-200 rounded-3xl p-6 space-y-5">
        <button
          type="button"
          onClick={handleGoogle}
          disabled={busy}
          className="w-full min-h-[46px] rounded-xl border border-slate-200 bg-white text-sm font-semibold text-[#172C35] hover:bg-slate-50 transition-colors inline-flex items-center justify-center gap-2.5 disabled:opacity-50"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.7 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.6a5.6 5.6 0 0 1-2.4 3.7v3.1h3.9c2.3-2.1 3.6-5.2 3.6-8.9Z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3.1c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.2v3.2A12 12 0 0 0 12 24Z"
            />
            <path
              fill="#FBBC05"
              d="M5.3 14.2a7.2 7.2 0 0 1 0-4.4V6.6H1.2a12 12 0 0 0 0 10.8l4.1-3.2Z"
            />
            <path
              fill="#EA4335"
              d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.2 6.6l4.1 3.2c.9-2.9 3.6-5 6.7-5Z"
            />
          </svg>
          Continue with Google
        </button>

        <div className="relative text-center">
          <span className="border-t border-slate-200 absolute inset-x-0 top-1/2" />
          <span className="relative bg-white px-3 text-xs text-slate-500">or continue with</span>
        </div>

        {/* Email / Phone Switcher */}
        <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F5F7FA] border border-slate-200">
          <button
            type="button"
            onClick={() => switchMethod('email')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              method === 'email'
                ? 'bg-white text-[#172C35] shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-[#172C35]'
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Email
          </button>
          <button
            type="button"
            onClick={() => switchMethod('phone')}
            className={`min-h-[38px] rounded-lg text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors ${
              method === 'phone'
                ? 'bg-white text-[#172C35] shadow-sm border border-slate-200/80'
                : 'text-slate-600 hover:text-[#172C35]'
            }`}
          >
            <Phone className="w-3.5 h-3.5" />
            Phone
          </button>
        </div>

        {method === 'email' ? (
          <>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {mode === 'register' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="auth-name">
                    Full name
                  </label>
                  <input
                    id="auth-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g., Aisha Bello"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="auth-email">
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                />
              </div>

              {mode !== 'forgot' && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="auth-pass">
                    Password
                  </label>
                  <input
                    id="auth-pass"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full min-h-[46px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors disabled:opacity-50"
              >
                {busy
                  ? 'Please wait...'
                  : mode === 'login'
                    ? 'Sign in'
                    : mode === 'register'
                      ? 'Create account'
                      : 'Send reset link'}
              </button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-medium text-slate-600 pt-1">
              {mode === 'login' ? (
                <>
                  <button type="button" onClick={() => setMode('forgot')} className="hover:text-[#2457D6]">
                    Forgot password?
                  </button>
                  <button type="button" onClick={() => setMode('register')} className="text-[#2457D6] font-semibold">
                    Create account
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setMode('login')} className="text-[#2457D6] font-semibold">
                  Back to sign in
                </button>
              )}
            </div>
          </>
        ) : !sentToPhone ? (
          <form onSubmit={handleSendPhoneCode} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="auth-phone">
                Phone number
              </label>
              <input
                id="auth-phone"
                type="tel"
                required
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="0803 123 4567 or +2348031234567"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:border-[#2457D6] focus:outline-none"
              />
              <p className="text-[11px] text-slate-500 mt-1.5">
                Nigerian numbers starting with 0 are formatted automatically as +234.
              </p>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[46px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors disabled:opacity-50"
            >
              {busy ? 'Sending code...' : 'Send SMS code'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyPhoneCode} className="space-y-3.5">
            <p className="text-xs text-slate-600">
              Enter the 6-digit code sent to <strong className="text-[#172C35]">{sentToPhone}</strong>.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1" htmlFor="auth-otp">
                Verification code
              </label>
              <input
                id="auth-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                minLength={6}
                maxLength={6}
                pattern="\d{6}"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="123456"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-slate-200 text-center text-lg font-bold tracking-[0.3em] tabular-nums focus:border-[#2457D6] focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={busy || otpCode.length < 6}
              className="w-full min-h-[46px] rounded-xl bg-[#2457D6] text-white text-sm font-bold hover:bg-[#1B46B3] transition-colors disabled:opacity-50"
            >
              {busy ? 'Verifying...' : 'Verify & sign in'}
            </button>
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 pt-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  clearPhoneVerification();
                  setSentToPhone(null);
                  setOtpCode('');
                }}
                className="hover:text-[#2457D6] disabled:opacity-50"
              >
                Change number
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResendPhoneCode()}
                className="text-[#2457D6] font-semibold disabled:opacity-50"
              >
                Resend code
              </button>
            </div>
          </form>
        )}

      </div>
    </div>
  );
};
