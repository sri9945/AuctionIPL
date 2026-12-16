import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Bot,
  Cpu,
  KeyRound,
  RefreshCw,
  Shield,
  Users,
  Zap,
} from 'lucide-react';
import heroStageImg from '../assets/images/ipl_auction_hero_stage_1797398645625.jpg';
import stadiumDaylightImg from '../assets/images/cricket_stadium_daylight_1797398647467.jpg';
import { FRANCHISES, RETENTION_PURSE_LAKHS, TEAM_IDS } from '../data/teams';
import { PLAYERS_2025 } from '../data/players2025';
import {
  AuctionStyle,
  SetupMode,
  TeamId,
  UserProfileDoc,
} from '../types/auction';
import { formatCurrency } from '../utils/formatters';
import { MusicControlBar } from './MusicControlBar';

interface LandingHomeProps {
  user: User | null;
  profile: UserProfileDoc | null;
  hasLocalSoloSave: boolean;
  busy: boolean;
  errorMsg: string;
  onSignIn: () => void;
  onStartSolo: (params: {
    teamId: TeamId;
    auctionStyle: AuctionStyle;
    setupMode: SetupMode;
  }) => void;
  onResumeLocalSolo: () => void;
  onCreateRoom: (params: {
    teamId: TeamId;
    auctionStyle: AuctionStyle;
    setupMode: SetupMode;
  }) => void;
  onJoinRoom: (roomCode: string) => void;
  onReconnectRoom: (roomCode: string) => void;
}

export const LandingHome: React.FC<LandingHomeProps> = ({
  user,
  profile,
  hasLocalSoloSave,
  busy,
  errorMsg,
  onSignIn,
  onStartSolo,
  onResumeLocalSolo,
  onCreateRoom,
  onJoinRoom,
  onReconnectRoom,
}) => {
  const [selectedMode, setSelectedMode] = useState<'solo' | 'multiplayer'>('solo');
  const [selectedTeam, setSelectedTeam] = useState<TeamId>('CSK');
  const [auctionStyle, setAuctionStyle] = useState<AuctionStyle>('standard');
  const [setupMode, setSetupMode] = useState<SetupMode>('retention_rtm');
  const [joinCode, setJoinCode] = useState('');

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedMode === 'solo') {
      onStartSolo({ teamId: selectedTeam, auctionStyle, setupMode });
    } else {
      onCreateRoom({ teamId: selectedTeam, auctionStyle, setupMode });
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCode.trim().length < 4) return;
    onJoinRoom(joinCode.trim().toUpperCase());
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-10 space-y-10">
      {/* Workspace Utility Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="text-xs font-medium text-[#475569] flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#0B3B8C]">2025 IPL Mega Auction</span>
          <span aria-hidden="true">·</span>
          <span>{PLAYERS_2025.length} Verified Players</span>
          <span aria-hidden="true">·</span>
          <span>10 Franchises</span>
          <span aria-hidden="true">·</span>
          <span>1–10 Squad Rating</span>
        </div>
        <MusicControlBar />
      </div>

      {/* Active Session Reconnection Banner */}
      {user && profile?.activeRoomCode && (
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <RefreshCw className="w-5 h-5 text-[#0B3B8C] shrink-0" />
            <div>
              <p className="text-sm font-semibold text-[#0B1D3A]">
                Active Room Available: <span className="font-mono-num text-[#0B3B8C]">{profile.activeRoomCode}</span>
              </p>
              <p className="text-xs text-[#475569]">
                Your franchise {profile.activeTeamId ? `(${profile.activeTeamId})` : ''} is being held by an AI substitute. Rejoin anytime to reclaim control.
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => onReconnectRoom(profile.activeRoomCode!)}
            className="px-4 py-2 bg-[#0B3B8C] text-white text-xs font-semibold rounded-lg hover:bg-[#092E6E] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            Reconnect Now
          </button>
        </div>
      )}

      {!user && hasLocalSoloSave && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <p className="text-sm font-medium text-[#78350F]">
            You have an in-progress Solo vs PC auction saved in this browser.
          </p>
          <button
            type="button"
            onClick={onResumeLocalSolo}
            className="px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-lg hover:bg-[#92400E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Resume Solo Auction
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] px-4 py-3 rounded-xl text-sm font-medium"
        >
          {errorMsg}
        </div>
      )}

      {/* Hero Split */}
      <section className="grid lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between bg-white border border-[#DCE5F4] rounded-2xl p-6 sm:p-8 shadow-xs">
          <div>
            <p className="text-xs font-semibold tracking-wider text-[#B45309] uppercase">
              2025 Mega Auction Simulator
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl lg:text-[42px] font-bold text-[#0B1D3A] leading-tight text-balance">
              Outbid Rivals, Play RTM Cards, and Build a 10/10 Championship Squad.
            </h1>
            <p className="mt-3 text-base text-[#475569] leading-relaxed max-w-2xl">
              Step onto the auction floor solo against nine intelligent AI franchises or host a live multiplayer room with friends. Empty seats and disconnected managers are seamlessly covered by bots, with instant Google reconnection and automatic host migration.
            </p>
          </div>

          <div className="mt-6 relative rounded-xl overflow-hidden border border-[#DCE5F4] aspect-[16/9]">
            <img
              src={heroStageImg}
              alt="IPL Mega Auction broadcast podium in blue, white, and gold"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1D3A]/80 via-[#0B1D3A]/20 to-transparent flex items-end p-5">
              <div className="text-white flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-medium">
                <span>Role-Sorted Sets</span>
                <span aria-hidden="true">·</span>
                <span>Live 10-Team Squad Decks</span>
                <span aria-hidden="true">·</span>
                <span>Low-Data Real-Time Sync</span>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Launch & Room Code Controls */}
        <div className="lg:col-span-5 bg-white border border-[#DCE5F4] rounded-2xl p-6 sm:p-8 shadow-xs flex flex-col justify-between">
          <div className="space-y-6">
            {/* Mode Switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EEF4FF] rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedMode('solo')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === 'solo'
                    ? 'bg-white text-[#0B3B8C] shadow-xs'
                    : 'text-[#475569] hover:text-[#0B1D3A]'
                }`}
              >
                <Bot className="w-4 h-4" />
                <span>Play vs PC (AI)</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('multiplayer')}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === 'multiplayer'
                    ? 'bg-white text-[#0B3B8C] shadow-xs'
                    : 'text-[#475569] hover:text-[#0B1D3A]'
                }`}
              >
                <Users className="w-4 h-4" />
                <span>Multiplayer Room</span>
              </button>
            </div>

            <form onSubmit={handleLaunch} className="space-y-5">
              {/* Setup Mode: Retention+RTM vs Fresh */}
              <div>
                <label className="block text-xs font-semibold text-[#0B1D3A] mb-2">
                  Mega Auction Format
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSetupMode('retention_rtm')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      setupMode === 'retention_rtm'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF]'
                        : 'border-[#DCE5F4] hover:border-[#94A3B8]'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#0B1D3A]">2025 Retentions + RTM</p>
                    <p className="mt-0.5 text-[11px] text-[#475569]">
                      Official squads & Right-to-Match cards
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSetupMode('fresh')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      setupMode === 'fresh'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF]'
                        : 'border-[#DCE5F4] hover:border-[#94A3B8]'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#0B1D3A]">Fresh Mega Auction</p>
                    <p className="mt-0.5 text-[11px] text-[#475569]">
                      ₹120 Cr full purse · Every star in pool
                    </p>
                  </button>
                </div>
              </div>

              {/* Auction Style: Standard vs Accelerated */}
              <div>
                <label className="block text-xs font-semibold text-[#0B1D3A] mb-2">
                  Auction Pace
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setAuctionStyle('standard')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      auctionStyle === 'standard'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF]'
                        : 'border-[#DCE5F4] hover:border-[#94A3B8]'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#0B1D3A] flex items-center gap-1.5">
                      <Shield className="w-3.5 h-3.5 text-[#0B3B8C]" />
                      <span>Standard (16s)</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#475569]">
                      Tactical pace for strategic bidding
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuctionStyle('accelerated')}
                    className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                      auctionStyle === 'accelerated'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF]'
                        : 'border-[#DCE5F4] hover:border-[#94A3B8]'
                    }`}
                  >
                    <p className="text-xs font-bold text-[#0B1D3A] flex items-center gap-1.5">
                      <Zap className="w-3.5 h-3.5 text-[#C89B3C]" />
                      <span>Accelerated (9s)</span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#475569]">
                      Rapid-fire gavel for faster rounds
                    </p>
                  </button>
                </div>
              </div>

              {/* Pick Franchise */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-[#0B1D3A]">
                    Select Your Franchise
                  </label>
                  <span className="text-[11px] font-mono-num text-[#475569]">
                    Purse:{' '}
                    {setupMode === 'retention_rtm'
                      ? formatCurrency(RETENTION_PURSE_LAKHS[selectedTeam].purseLakhs)
                      : '₹120.00 Cr'}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {TEAM_IDS.map((tid) => {
                    const f = FRANCHISES[tid];
                    const active = selectedTeam === tid;
                    return (
                      <button
                        key={tid}
                        type="button"
                        onClick={() => setSelectedTeam(tid)}
                        className={`py-2 px-1 rounded-lg border text-center transition-colors cursor-pointer ${
                          active
                            ? 'border-[#0B3B8C] bg-[#EFF6FF] ring-1 ring-[#0B3B8C]'
                            : 'border-[#DCE5F4] bg-white hover:bg-[#F8FAFC]'
                        }`}
                      >
                        <span
                          className="inline-block w-3 h-3 rounded-full mb-1"
                          style={{ backgroundColor: f.primaryColor }}
                        />
                        <p className="text-xs font-bold text-[#0B1D3A]">{f.shortName}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Primary CTA */}
              {selectedMode === 'multiplayer' && !user ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={busy}
                  className="w-full py-3 px-4 bg-[#0B3B8C] text-white text-sm font-semibold rounded-xl hover:bg-[#092E6E] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Sign In with Google to Host Room</span>
                  <ArrowRight className="w-4 h-4 text-[#F5C451]" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full py-3 px-4 bg-[#0B3B8C] text-white text-sm font-semibold rounded-xl hover:bg-[#092E6E] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <span>
                    {selectedMode === 'solo'
                      ? `Start Solo Auction as ${selectedTeam}`
                      : `Create Room as ${selectedTeam}`}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#F5C451]" />
                </button>
              )}
            </form>

            {/* Join Room by Code */}
            <div className="pt-4 border-t border-[#E6EDF8]">
              <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
                <div className="relative flex-1">
                  <KeyRound className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    maxLength={6}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="Enter 6-char room code"
                    aria-label="Enter 6-character room code"
                    className="w-full pl-9 pr-3 py-2.5 text-sm font-mono-num uppercase bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0B3B8C]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busy || joinCode.trim().length < 4}
                  className="px-4 py-2.5 bg-[#FFFBEB] border border-[#C89B3C] text-[#92400E] text-xs font-bold rounded-lg hover:bg-[#FEF3C7] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                >
                  {user ? 'Join Room' : 'Sign In & Join'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Highlights Strip */}
      <section className="grid md:grid-cols-4 gap-4">
        <div className="bg-white border border-[#DCE5F4] rounded-xl p-5">
          <Cpu className="w-5 h-5 text-[#0B3B8C]" />
          <h2 className="mt-2.5 font-display text-base font-bold text-[#0B1D3A]">
            Adaptive AI Franchises
          </h2>
          <p className="mt-1 text-xs text-[#475569] leading-relaxed">
            Unclaimed teams and disconnected friends are instantly operated by purse-aware AI bots that target squad gaps.
          </p>
        </div>
        <div className="bg-white border border-[#DCE5F4] rounded-xl p-5">
          <Users className="w-5 h-5 text-[#C89B3C]" />
          <h2 className="mt-2.5 font-display text-base font-bold text-[#0B1D3A]">
            Host Auto-Migration
          </h2>
          <p className="mt-1 text-xs text-[#475569] leading-relaxed">
            If the room host leaves or drops offline, control automatically passes to the next attendee without interrupting the auction.
          </p>
        </div>
        <div className="bg-white border border-[#DCE5F4] rounded-xl p-5">
          <Shield className="w-5 h-5 text-[#0B3B8C]" />
          <h2 className="mt-2.5 font-display text-base font-bold text-[#0B1D3A]">
            Role-Organized 2025 Sets
          </h2>
          <p className="mt-1 text-xs text-[#475569] leading-relaxed">
            Marquee stars, Batters, All-Rounders, Wicketkeepers, Pacers, Spinners, and Uncapped pools with full career stats.
          </p>
        </div>
        <div className="bg-white border border-[#DCE5F4] rounded-xl overflow-hidden relative min-h-[120px]">
          <img
            src={stadiumDaylightImg}
            alt="Daylight cricket stadium pitch"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#0B1D3A]/90 via-[#0B1D3A]/55 to-transparent p-5 flex flex-col justify-end text-white">
            <p className="font-display text-base font-bold">1–10 Championship Rating</p>
            <p className="text-xs text-white/85">
              Automated Best XI, Impact Sub, and balance grading for all 10 teams.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
};
