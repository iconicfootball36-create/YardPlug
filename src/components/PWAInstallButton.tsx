import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'inline' | 'banner';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'inline',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (!isInstallable && !isIOS) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  return (
    <>
      {variant === 'banner' ? (
        <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white px-4 py-3.5">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#172C35]">Install YardPlug app</p>
            <p className="text-xs text-slate-600 mt-0.5">
              Fast access from your home screen with offline fallback.
            </p>
          </div>
          <button
            type="button"
            onClick={handleClick}
            className="min-h-[40px] px-4 rounded-xl bg-[#2457D6] text-white text-xs font-semibold hover:bg-[#1B46B3] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Install
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[40px] px-3.5 rounded-xl border border-slate-200 bg-white text-[#172C35] text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5 text-[#2457D6]" />
          {isIOS ? 'Install on iOS' : 'Install App'}
        </button>
      )}

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#172C35]/50 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl border border-slate-200">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172C35]">Install on iPhone or iPad</h3>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="p-2 -m-2 text-slate-500 hover:text-[#172C35]"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <ol className="mt-3 space-y-2 text-sm text-slate-600 list-decimal list-inside leading-relaxed">
              <li>Tap the <strong>Share</strong> button in Safari.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> to launch YardPlug like an app.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-5 w-full min-h-[44px] rounded-xl bg-[#2457D6] text-white text-sm font-semibold hover:bg-[#1B46B3] transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
};
