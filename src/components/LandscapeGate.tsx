import React, { useEffect, useState } from 'react';
import { Maximize2, RotateCw, Smartphone } from 'lucide-react';

interface LockableOrientation {
  lock?: (orientation: 'landscape' | 'landscape-primary') => Promise<void>;
}

export const LandscapeGate: React.FC = () => {
  const [isPortraitBlocked, setIsPortraitBlocked] = useState(false);
  const [lockNote, setLockNote] = useState('');

  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      // Mandate landscape whenever height exceeds width on phones & tablets (< 1024px wide)
      setIsPortraitBlocked(h > w && w < 1024);
    };

    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortraitBlocked) {
    return null;
  }

  const handleLockLandscape = async () => {
    setLockNote('');
    try {
      const docEl = document.documentElement;
      if (docEl.requestFullscreen && !document.fullscreenElement) {
        await docEl.requestFullscreen();
      }
      const orientationApi = window.screen?.orientation as LockableOrientation | undefined;
      if (orientationApi?.lock) {
        await orientationApi.lock('landscape');
      }
    } catch {
      setLockNote(
        'Turn on Auto-Rotate in your quick settings and hold your device horizontally.'
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="landscape-gate-title"
      className="fixed inset-0 z-[100] bg-[#051433] text-white flex flex-col items-center justify-center px-6 py-8 text-center select-none"
    >
      <div className="max-w-sm w-full space-y-6">
        <div className="mx-auto w-24 h-24 rounded-2xl bg-[#0B2559] border border-[#D4AF37]/45 flex items-center justify-center relative">
          <Smartphone className="w-11 h-11 text-[#F5C451] rotate-90" />
          <RotateCw className="w-5 h-5 text-white absolute top-2.5 right-2.5" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-bold uppercase tracking-widest text-[#F5C451]">
            IPL Mega Auction Arena
          </p>
          <h1
            id="landscape-gate-title"
            className="font-display text-2xl font-extrabold tracking-tight text-balance"
          >
            Rotate to Landscape Mode
          </h1>
          <p className="text-sm text-[#CBD5E1] leading-relaxed">
            The 3D auction auditorium, ten franchise tables, and live bidding dock require horizontal landscape view.
          </p>
        </div>

        <div className="space-y-3">
          <button
            type="button"
            onClick={handleLockLandscape}
            className="w-full min-h-[48px] px-5 py-3 bg-[#D4AF37] text-[#051433] font-display text-sm font-extrabold rounded-xl hover:bg-[#E7C44F] active:scale-[0.99] transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>Switch to Fullscreen Landscape</span>
          </button>

          {lockNote && (
            <p className="text-xs text-[#FDE68A] leading-relaxed">{lockNote}</p>
          )}
        </div>
      </div>
    </div>
  );
};
