import React from 'react';
import { User } from 'firebase/auth';
import { Gavel, LogIn, LogOut } from 'lucide-react';

export type ActiveTab = 'floor' | 'squads' | 'pool' | 'ratings';

interface TopBarProps {
  user: User | null;
  activeTab: ActiveTab;
  inRoom: boolean;
  isCompleted: boolean;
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
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-[#DCE5F4]">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={onGoHome}
          className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#0B3B8C] rounded-md"
        >
          <span className="w-8 h-8 rounded-lg bg-[#0B3B8C] text-[#F5C451] flex items-center justify-center shrink-0">
            <Gavel className="w-4 h-4" />
          </span>
          <span className="font-display text-lg font-bold tracking-tight text-[#0B1D3A]">
            IPL Mega Auction
          </span>
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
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
                    ? 'border-[#C89B3C] text-[#0B3B8C] font-semibold'
                    : 'border-transparent text-[#475569] hover:text-[#0B1D3A]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Primary Account Action */}
        <div className="flex items-center gap-3 shrink-0">
          {user ? (
            <button
              type="button"
              onClick={onSignOut}
              title={`Signed in as ${user.displayName || 'Manager'} — Click to sign out`}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#0B1D3A] bg-[#EEF4FF] border border-[#CBD8EE] rounded-lg hover:bg-[#E2ECFC] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User'}
                  referrerPolicy="no-referrer"
                  className="w-5 h-5 rounded-full object-cover"
                />
              ) : (
                <span className="w-5 h-5 rounded-full bg-[#0B3B8C] text-white text-[10px] flex items-center justify-center">
                  {(user.displayName || 'M')[0]}
                </span>
              )}
              <span className="max-w-[120px] truncate">{user.displayName || 'Manager'}</span>
              <LogOut className="w-3.5 h-3.5 text-[#475569]" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B3B8C] rounded-lg hover:bg-[#092F70] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5 text-[#F5C451]" />
              <span>Google Sign In</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
};
