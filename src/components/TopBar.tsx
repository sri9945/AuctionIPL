import React from 'react';
import { User } from 'firebase/auth';
import { Gavel, LogIn, LogOut } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type ActiveTab = 'floor' | 'squads' | 'pool' | 'ratings';

interface TopBarProps {
  user: User | null;
  activeTab: ActiveTab;
  inRoom: boolean;
  isCompleted: boolean;
  firebaseReady: boolean;
  onSelectTab: (tab: ActiveTab) => void;
  onGoHome: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  user,
  activeTab,
  inRoom,
  isCompleted,
  firebaseReady,
  onSelectTab,
  onGoHome,
  onSignIn,
  onSignOut,
}) => {
  const navItems: { id: ActiveTab; label: string; enabled: boolean }[] = [
    { id: 'floor', label: 'Auction Floor', enabled: true },
    { id: 'squads', label: 'Squad Decks', enabled: inRoom },
    { id: 'pool', label: 'Player Pool', enabled: true },
    { id: 'ratings', label: 'Ratings', enabled: inRoom && isCompleted },
  ];

  return (
    <header className="sticky top-0 z-30 bg-[#072152] text-white border-b border-[#D4AF37]/35 shadow-xs">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 md:px-6 h-11 md:h-14 flex items-center justify-between gap-2 md:gap-6 lg:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2 sm:gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#F5C451] rounded-md"
        >
          <span className="w-7 h-7 md:w-8 md:h-8 rounded-lg bg-[#D4AF37] text-[#072152] flex items-center justify-center shrink-0">
            <Gavel className="w-4 h-4" />
          </span>
          <span className="font-display text-sm md:text-base font-bold tracking-tight text-white">
            IPL Mega Auction
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden sm:flex items-center gap-2.5 md:gap-5 lg:gap-6 text-[11px] md:text-sm font-medium min-w-0">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                disabled={!item.enabled}
                onClick={() => onSelectTab(item.id)}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                  isActive
                    ? 'border-[#F5C451] text-[#F5C451] font-semibold'
                    : 'border-transparent text-[#CBD5E1] hover:text-white'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: PWA Install + Account Action */}
        <div className="flex items-center gap-1.5 sm:gap-2 md:gap-3 shrink-0">
          <PWAInstallButton />

          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Signed in as ${user.displayName || 'Manager'} — Click to sign out`}
              className="inline-flex items-center gap-2 px-2.5 sm:px-3 py-1.5 text-xs font-semibold text-white bg-white/10 border border-white/20 rounded-lg hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#072152] text-[10px] font-bold flex items-center justify-center">
                  {(user.displayName || 'M')[0]}
                </span>
              )}
              <span className="max-w-[76px] md:max-w-[120px] truncate">
                {user.displayName || 'Manager'}
              </span>
              <LogOut className="w-3.5 h-3.5 text-[#CBD5E1]" />
            </button>
          ) : firebaseReady ? (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 px-2.5 md:px-4 py-1.5 md:py-2 text-xs font-bold text-[#072152] bg-[#F5C451] rounded-lg hover:bg-[#E8B844] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Google Sign In</span>
              <span className="md:hidden">Sign In</span>
            </button>
          ) : null}
        </div>
      </div>
    </header>
  );
};
