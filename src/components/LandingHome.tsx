import React, { useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowRight,
  Bot,
  Check,
  KeyRound,
  RefreshCw,
  Shield,
  Smartphone,
  Users,
  Zap,
} from 'lucide-react';
import heroStageImg from '../assets/images/ipl_auction_hero_stage_1797398645625.jpg';
import stadiumDaylightImg from '../assets/images/cricket_stadium_daylight_1797398647467.jpg';
import {
  FRESH_MEGA_PURSE_LAKHS,
  FRANCHISES,
  RETENTION_PURSE_LAKHS,
  SET_METADATA,
  TEAM_IDS,
} from '../data/teams';
import { PLAYERS_2025, SET_ORDER } from '../data/players2025';
import {
  AuctionStyle,
  SetupMode,
  TeamId,
  UserProfileDoc,
} from '../types/auction';
import { formatCurrency } from '../utils/formatters';
import { MusicControlBar } from './MusicControlBar';
import { PlayerPortrait } from './PlayerPortrait';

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
  onStartPassAndPlay: (params: {
    teamIds: TeamId[];
    teamOwners: Partial<Record<TeamId, string>>;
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
  onStartPassAndPlay,
  onResumeLocalSolo,
  onCreateRoom,
  onJoinRoom,
  onReconnectRoom,
}) => {
  const [selectedMode, setSelectedMode] = useState<'solo' | 'pass_play' | 'online'>('solo');
  const [selectedTeam, setSelectedTeam] = useState<TeamId | ''>('');
  const [passTeams, setPassTeams] = useState<TeamId[]>([]);
  const [managerNames, setManagerNames] = useState<Partial<Record<TeamId, string>>>({});
  const [auctionStyle, setAuctionStyle] = useState<AuctionStyle>('standard');
  const [setupMode, setSetupMode] = useState<SetupMode>('fresh');
  const [joinCode, setJoinCode] = useState('');

  const togglePassTeam = (tid: TeamId) => {
    setPassTeams((prev) =>
      prev.includes(tid) ? prev.filter((x) => x !== tid) : [...prev, tid]
    );
  };

  const canSubmit =
    selectedMode === 'pass_play' ? passTeams.length >= 2 : Boolean(selectedTeam);

  const handleLaunch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;

    if (selectedMode === 'solo' && selectedTeam) {
      onStartSolo({ teamId: selectedTeam, auctionStyle, setupMode });
    } else if (selectedMode === 'pass_play') {
      const owners: Partial<Record<TeamId, string>> = {};
      passTeams.forEach((tid) => {
        const custom = managerNames[tid]?.trim();
        owners[tid] = custom || `${tid} Manager`;
      });
      onStartPassAndPlay({
        teamIds: passTeams,
        teamOwners: owners,
        auctionStyle,
        setupMode,
      });
    } else if (selectedTeam) {
      onCreateRoom({ teamId: selectedTeam, auctionStyle, setupMode });
    }
  };

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (joinCode.trim().length < 4) return;
    onJoinRoom(joinCode.trim().toUpperCase());
  };

  const retainedCore = useMemo(() => {
    if (!selectedTeam || setupMode !== 'retention_rtm') return [];
    return PLAYERS_2025.filter((p) => p.retained2025By === selectedTeam);
  }, [selectedTeam, setupMode]);

  const setSummary = useMemo(
    () =>
      SET_ORDER.map((code) => ({
        code,
        title: SET_METADATA[code]?.title || code,
        count: PLAYERS_2025.filter((p) => p.setCode === code).length,
      })),
    []
  );

  return (
    <main className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-6">
      {/* Broadcast Pre-Show Masthead */}
      <section className="relative rounded-2xl overflow-hidden border border-[#1E3A8A] bg-[#061638] text-white shadow-sm">
        <img
          src={heroStageImg}
          alt="IPL 2025 3D Mega Auction Broadcast Auditorium"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
        />
        <div className="relative bg-gradient-to-r from-[#051433]/96 via-[#072152]/86 to-[#051433]/72 px-4 sm:px-8 py-4 sm:py-8 flex flex-col md:flex-row md:items-end justify-between gap-4 sm:gap-5">
          <div className="space-y-2 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#F5C451]">
              <span>2025 IPL Mega Auction</span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="text-white/85">{PLAYERS_2025.length} Verified Players</span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="text-white/85">Two-Tier 3D Auction Theater</span>
              <span aria-hidden="true" className="text-white/40">
                ·
              </span>
              <span className="text-white/85">1–10 Squad Rating</span>
            </div>

            <h1 className="font-display text-xl sm:text-4xl font-extrabold tracking-tight text-balance leading-tight">
              Step Inside the Live 3D Franchise Auction Table
            </h1>

            <p className="hidden sm:block text-sm text-[#CBD5E1] leading-relaxed max-w-2xl">
              Command any IPL franchise across a free-orbit 3D auditorium with spring-lifted bidding paddles, real-time purse discipline, and post-auction squad grading.
            </p>
          </div>

          <div className="shrink-0">
            <MusicControlBar />
          </div>
        </div>
      </section>

      {/* Active Session Reconnection & Local Save Banners */}
      {user && profile?.activeRoomCode && (
        <div className="bg-[#EFF6FF] border border-[#BFDBFE] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <RefreshCw className="w-5 h-5 text-[#0B3B8C] shrink-0" />
            <div>
              <p className="text-sm font-semibold text-[#0B1D3A]">
                Active Room Available:{' '}
                <span className="font-mono-num text-[#0B3B8C]">{profile.activeRoomCode}</span>
              </p>
              <p className="text-xs text-[#475569]">
                Your franchise {profile.activeTeamId ? `(${profile.activeTeamId})` : ''} is being held by an AI substitute. Rejoin anytime.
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

      {hasLocalSoloSave && (
        <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm font-medium text-[#78350F]">
            You have an in-progress local auction saved in this browser.
          </p>
          <button
            type="button"
            onClick={onResumeLocalSolo}
            className="px-4 py-2 bg-[#B45309] text-white text-xs font-semibold rounded-lg hover:bg-[#92400E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Resume Saved Auction
          </button>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="bg-[#FEF2F2] border border-[#FECACA] text-[#991B1B] px-4 py-3 rounded-xl text-xs sm:text-sm font-medium"
        >
          {errorMsg}
        </div>
      )}

      {/* Main 2-Column Broadcast Franchise Desk & Room Launch Console */}
      <section className="grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 Cols: 10-Franchise Table Allocation & Live Roster Brief */}
        <div className="lg:col-span-7 bg-white border border-[#DCE5F4] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-lg font-extrabold text-[#0B1D3A]">
                  {selectedMode === 'pass_play'
                    ? `Select 2–10 Friend Tables (${passTeams.length} active)`
                    : 'Assign Your Franchise Table'}
                </h2>
                <p className="text-xs text-[#475569]">
                  Unclaimed tables are piloted by purse-disciplined AI strategists
                </p>
              </div>
              <span className="text-xs font-mono-num font-semibold text-[#0B3B8C]">
                {setupMode === 'fresh'
                  ? 'Fresh ₹120 Cr Purse'
                  : '2025 Retentions + RTM Active'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {TEAM_IDS.map((tid) => {
                const f = FRANCHISES[tid];
                const active =
                  selectedMode === 'pass_play'
                    ? passTeams.includes(tid)
                    : selectedTeam === tid;
                const purse =
                  setupMode === 'retention_rtm'
                    ? RETENTION_PURSE_LAKHS[tid].purseLakhs
                    : FRESH_MEGA_PURSE_LAKHS;
                const rtm =
                  setupMode === 'retention_rtm' ? RETENTION_PURSE_LAKHS[tid].rtmLeft : 0;

                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() =>
                      selectedMode === 'pass_play' ? togglePassTeam(tid) : setSelectedTeam(tid)
                    }
                    className={`relative rounded-xl border text-left transition-all cursor-pointer overflow-hidden ${
                      active
                        ? 'border-[#0B3B8C] bg-[#EFF6FF] ring-2 ring-[#0B3B8C]/40'
                        : 'border-[#DCE5F4] bg-white hover:border-[#94A3B8]'
                    }`}
                  >
                    <div className="h-1.5 w-full" style={{ backgroundColor: f.primaryColor }} />
                    <div className="p-2.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display text-sm font-extrabold text-[#0B1D3A]">
                          {f.shortName}
                        </span>
                        {active && (
                          <span className="w-4 h-4 rounded-full bg-[#0B3B8C] text-white flex items-center justify-center">
                            <Check className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-[#475569] truncate mt-0.5">{f.city}</p>
                      <p className="mt-1.5 font-mono-num text-xs font-bold text-[#0B3B8C]">
                        {formatCurrency(purse)}
                        {rtm > 0 ? ` · ${rtm} RTM` : ''}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Dynamic Table Brief / Pass & Play Manager Inputs */}
          <div className="border-t border-[#E6EDF8] pt-4">
            {selectedMode === 'pass_play' ? (
              passTeams.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#0B1D3A]">
                    Optional Friend Manager Names
                  </p>
                  <div className="grid sm:grid-cols-2 gap-2">
                    {passTeams.map((tid) => (
                      <input
                        key={tid}
                        type="text"
                        maxLength={18}
                        value={managerNames[tid] || ''}
                        onChange={(e) =>
                          setManagerNames((prev) => ({ ...prev, [tid]: e.target.value }))
                        }
                        placeholder={`${tid} Manager name`}
                        aria-label={`Manager name for ${tid}`}
                        className="px-3 py-2 text-xs bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0B3B8C]"
                      />
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-[#64748B]">
                  Select at least 2 franchise tables above to configure Pass &amp; Play on one device.
                </p>
              )
            ) : selectedTeam ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-bold text-[#0B1D3A]">
                    {FRANCHISES[selectedTeam].name}
                  </p>
                  <span className="text-xs font-mono-num text-[#475569]">
                    {setupMode === 'fresh'
                      ? '0/25 Roster · ₹120.00 Cr Opening Purse'
                      : `${retainedCore.length} Retained · ${formatCurrency(
                          RETENTION_PURSE_LAKHS[selectedTeam].purseLakhs
                        )} Purse · ${RETENTION_PURSE_LAKHS[selectedTeam].rtmLeft} RTM`}
                  </span>
                </div>

                {setupMode === 'retention_rtm' && retainedCore.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {retainedCore.map((rp) => (
                      <div
                        key={rp.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#F8FAFD] border border-[#DCE5F4]"
                      >
                        <PlayerPortrait player={rp} teamId={selectedTeam} size="sm" />
                        <div className="text-xs">
                          <p className="font-semibold text-[#0B1D3A] leading-tight">{rp.name}</p>
                          <p className="font-mono-num text-[11px] text-[#0B3B8C] font-bold">
                            {formatCurrency(rp.retained2025PriceLakhs ?? rp.basePriceLakhs)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#64748B]">
                Choose any franchise table above to inspect its opening purse or retained core before entering the 3D auditorium.
              </p>
            )}
          </div>
        </div>

        {/* Right 5 Cols: Match Setup & Launch Controls */}
        <div className="lg:col-span-5 bg-white border border-[#DCE5F4] rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            {/* 3-Way Mode Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#EEF4FF] rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedMode('solo')}
                className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 sm:py-2.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === 'solo'
                    ? 'bg-white text-[#0B3B8C] shadow-xs'
                    : 'text-[#475569] hover:text-[#0B1D3A]'
                }`}
              >
                <Bot className="w-3.5 h-3.5 shrink-0" />
                <span>vs PC (AI)</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('pass_play')}
                className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 sm:py-2.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === 'pass_play'
                    ? 'bg-white text-[#0B3B8C] shadow-xs'
                    : 'text-[#475569] hover:text-[#0B1D3A]'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5 shrink-0" />
                <span>Pass &amp; Play</span>
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode('online')}
                className={`flex items-center justify-center gap-1 sm:gap-1.5 py-2 sm:py-2.5 px-1 sm:px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  selectedMode === 'online'
                    ? 'bg-white text-[#0B3B8C] shadow-xs'
                    : 'text-[#475569] hover:text-[#0B1D3A]'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Online Room</span>
              </button>
            </div>

            <form onSubmit={handleLaunch} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#0B1D3A] mb-1.5">
                  Auction Format
                </label>
                <div className="grid grid-cols-2 gap-2.5">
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
                      ₹120 Cr empty squads · All 124 open
                    </p>
                  </button>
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
                      Official retained cores &amp; RTM cards
                    </p>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B1D3A] mb-1.5">
                  Bidding Clock Pace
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
                      Full tactical bidding clock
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
                      Rapid-fire gavel rounds
                    </p>
                  </button>
                </div>
              </div>

              {selectedMode === 'online' && !user ? (
                <button
                  type="button"
                  onClick={onSignIn}
                  disabled={busy}
                  className="w-full min-h-[48px] py-3 px-4 bg-[#0B3B8C] text-white text-sm font-semibold rounded-xl hover:bg-[#092E6E] transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <span>Sign In with Google to Host Online Room</span>
                  <ArrowRight className="w-4 h-4 text-[#F5C451]" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={busy || !canSubmit}
                  className="w-full min-h-[48px] py-3 px-4 bg-[#0B3B8C] text-white text-sm font-semibold rounded-xl hover:bg-[#092E6E] transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  <span>
                    {selectedMode === 'solo'
                      ? selectedTeam
                        ? `Enter 3D Auction Hall as ${selectedTeam}`
                        : 'Select a Franchise Table'
                      : selectedMode === 'pass_play'
                      ? passTeams.length >= 2
                        ? `Enter 3D Auction (${passTeams.length} Friends)`
                        : 'Pick 2+ Franchise Tables'
                      : selectedTeam
                      ? `Create Online Room as ${selectedTeam}`
                      : 'Select a Franchise Table'}
                  </span>
                  <ArrowRight className="w-4 h-4 text-[#F5C451]" />
                </button>
              )}
            </form>
          </div>

          {/* Join Multiplayer Room by Code */}
          <div className="pt-4 border-t border-[#E6EDF8]">
            <form onSubmit={handleJoinSubmit} className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <KeyRound className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  maxLength={6}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="Enter 6-char room code"
                  aria-label="Enter 6-character room code"
                  className="w-full pl-9 pr-3 py-2.5 min-h-[44px] text-sm font-mono-num uppercase bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0B3B8C]"
                />
              </div>
              <button
                type="submit"
                disabled={busy || joinCode.trim().length < 4}
                className="min-h-[44px] px-4 py-2.5 bg-[#FFFBEB] border border-[#C89B3C] text-[#92400E] text-xs font-bold rounded-lg hover:bg-[#FEF3C7] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {user ? 'Join Room' : 'Sign In & Join'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Broadcast 2025 Set Order & Stadium Championship Banner */}
      <section className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-white border border-[#DCE5F4] rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-sm font-extrabold uppercase tracking-wider text-[#0B1D3A]">
              2025 Role-Sorted Auction Set Order
            </h2>
            <span className="text-xs text-[#64748B]">
              Batters · Bowlers · All-Rounders · Wicketkeepers · Pacers · Spinners
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
            {setSummary.map((s) => (
              <div
                key={s.code}
                className="px-3 py-2 rounded-lg bg-[#F8FAFD] border border-[#E6EDF8] flex items-center justify-between gap-2"
              >
                <span className="text-xs font-semibold text-[#0B1D3A] truncate">{s.title}</span>
                <span className="font-mono-num text-xs font-bold text-[#0B3B8C] shrink-0">
                  {s.count}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 rounded-2xl overflow-hidden border border-[#DCE5F4] relative min-h-[150px]">
          <img
            src={stadiumDaylightImg}
            alt="Daylight cricket stadium arena"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#051433]/92 via-[#072152]/65 to-transparent p-5 flex flex-col justify-end text-white">
            <p className="font-display text-base font-extrabold">
              Automated 1–10 Championship Rating
            </p>
            <p className="text-xs text-white/85 mt-1">
              End-of-auction evaluation scores batting depth, bowling attack, role balance, and Best XI.
            </p>
          </div>
        </div>
      </section>
    </main>
  );
};
