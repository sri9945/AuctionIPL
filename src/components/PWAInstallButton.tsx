import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { canPromptInstall, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) return null;
  if (!canPromptInstall && !isIOS) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          if (canPromptInstall) {
            promptInstall();
          } else {
            setShowIosGuide(true);
          }
        }}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B3B8C] bg-[#EFF6FF] border border-[#BFDBFE] rounded-lg hover:bg-[#DBEAFE] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        title="Install IPL Auction as an Android/Mobile App"
      >
        {canPromptInstall ? (
          <Download className="w-3.5 h-3.5" />
        ) : (
          <Smartphone className="w-3.5 h-3.5" />
        )}
        <span className="hidden sm:inline">Install App</span>
        <span className="sm:hidden">App</span>
      </button>

      {showIosGuide && (
        <div
          className="fixed inset-0 z-50 bg-[#071B3E]/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-[#DCE5F4] rounded-2xl max-w-sm w-full p-5 shadow-xl space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#0B1D3A]">
                Install IPL Auction App
              </h3>
              <button
                type="button"
                onClick={() => setShowIosGuide(false)}
                className="p-1.5 rounded-lg text-[#64748B] hover:bg-[#F1F5F9] cursor-pointer"
                aria-label="Close install instructions"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#475569] leading-relaxed">
              Tap the browser Share icon, then choose <strong>Add to Home Screen</strong> to launch IPL Auction full-screen like a native app.
            </p>
          </div>
        </div>
      )}
    </>
  );
};
