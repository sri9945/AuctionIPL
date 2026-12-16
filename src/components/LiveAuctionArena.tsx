import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Crown,
  FastForward,
  Gavel,
  Info,
  LogOut,
  Pause,
  Play,
  ShieldAlert,
  SkipForward,
  User,
  Zap,
} from 'lucide-react';
import { PLAYER_BY_ID } from '../data/players2025';
import { FRANCHISES, MAX_OVERSEAS, MAX_SQUAD_SIZE, SET_METADATA, TEAM_IDS } from '../data/teams';
import {
  AuctionPlayer,
  AuctionRoomDoc,
  AuctionStyle,
  RoomParticipantDoc,
  TeamId,
} from '../types/auction';
import {
  buildAuctionQueue,
  canTeamBid,
  getNextBidLakhs,
  getTeamCounts,
} from '../utils/auctionEngine';
import { formatCurrency, roleFullLabel } from '../utils/formatters';
import { MusicControlBar } from './MusicControlBar';
import { PlayerPortrait } from './PlayerPortrait';
import { SquadDeckColumns } from './SquadDeckColumns';

interface LiveAuctionArenaProps {
  room: AuctionRoomDoc;
  participants: RoomParticipantDoc[];
  myUid: string;
  myTeamId: TeamId | '';
  isHost: boolean;
  busy: boolean;
  onPlaceBid: (jumpLakhs?: number) => void;
  onPassLot: () => void;
  onRtmDecision: (useRtm: boolean) => void;
  onTogglePause: () => void;
  onToggleStyle: (style: AuctionStyle) => void;
  onSkipToEndAndRate: () => void;
  onClaimTeam: (teamId: TeamId) => void;
  onLeaveRoom: () => void;
  onInspectPlayer: (player: AuctionPlayer, teamId?: TeamId, priceLakhs?: number) => void;
}

export const LiveAuctionArena: React.FC<LiveAuctionArenaProps> = ({
  room,
  participants,
  myUid,
  myTeamId,
  isHost,
  busy,
  onPlaceBid,
  onPassLot,
  onRtmDecision,
  onTogglePause,
  onToggleStyle,
  onSkipToEndAndRate,
  onClaimTeam,
  onLeaveRoom,
  onInspectPlayer,
}) => {
  const [remainingMs, setRemainingMs] = useState(0);

  const queue = useMemo(
    () => buildAuctionQueue(room.setupMode, room.queueSeed),
    [room.setupMode, room.queueSeed]
  );

  const currentPlayer = PLAYER_BY_ID[room.currentPlayerId] || queue[room.queueIndex];
  const upcomingPlayers = useMemo(
    () => queue.slice(room.queueIndex + 1, room.queueIndex + 6),
    [queue, room.queueIndex]
  );

  // Smooth 60fps progress countdown without heavy state churn
  useEffect(() => {
    if (room.phase !== 'bidding' && room.phase !== 'rtm_pending') {
      setRemainingMs(0);
      return;
    }

    let rafId = 0;
    const update = () => {
      const left = Math.max(0, room.timerEndsAtMs - Date.now());
      setRemainingMs(left);
      rafId = requestAnimationFrame(update);
    };
    rafId = requestAnimationFrame(update);
    return () => cancelAnimationFrame(rafId);
  }, [room.phase, room.timerEndsAtMs]);

  const totalDurationMs =
    room.phase === 'rtm_pending' ? 10000 : (room.auctionStyle === 'accelerated' ? 9 : 16) * 1000;
  const progressPct = Math.min(100, Math.max(0, (remainingMs / totalDurationMs) * 100));
  const secondsLeft = (remainingMs / 1000).toFixed(1);

  if (!currentPlayer) {
    return null;
  }

  const setMeta = SET_METADATA[currentPlayer.setCode];
  const myTeam = myTeamId ? room.teams[myTeamId] : null;
  const myCounts = myTeam ? getTeamCounts(myTeam) : null;
  const nextBidLakhs = getNextBidLakhs(room, currentPlayer);
  const canBidNext = myTeam ? canTeamBid(myTeam, currentPlayer, nextBidLakhs) : false;
  const isAlreadyHighest = Boolean(myTeamId && room.highestBidderTeamId === myTeamId);
  const hasPassed = Boolean(myTeamId && room.passedTeamIds.includes(myTeamId));

  const bid50Jump =
    (room.highestBidderTeamId ? room.currentBidLakhs : currentPlayer.basePriceLakhs) + 50;
  const bid100Jump =
    (room.highestBidderTeamId ? room.currentBidLakhs : currentPlayer.basePriceLakhs) + 100;

  const canBid50 = myTeam ? canTeamBid(myTeam, currentPlayer, Math.max(nextBidLakhs, bid50Jump)) : false;
  const canBid100 = myTeam ? canTeamBid(myTeam, currentPlayer, Math.max(nextBidLakhs, bid100Jump)) : false;

  const leadingTeam = room.highestBidderTeamId
    ? FRANCHISES[room.highestBidderTeamId as TeamId]
    : null;
  const leadingState = room.highestBidderTeamId
    ? room.teams[room.highestBidderTeamId as TeamId]
    : null;

  const rtmTeam = room.rtmCandidateTeamId
    ? FRANCHISES[room.rtmCandidateTeamId as TeamId]
    : null;
  const isMyRtmDecision =
    room.phase === 'rtm_pending' && myTeamId && room.rtmCandidateTeamId === myTeamId;

  const hostParticipant = participants.find((p) => p.uid === room.hostUid);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-6">
      {/* Live Workspace Control Strip */}
      <div className="bg-white border border-[#DCE5F4] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-mono-num font-bold text-[#0B3B8C] bg-[#EFF6FF] px-2.5 py-1 rounded-md">
            {room.mode === 'solo' ? 'SOLO VS AI' : `ROOM ${room.roomCode}`}
          </span>
          <span className="font-medium text-[#334155]">
            Lot {room.queueIndex + 1} / {queue.length}
          </span>
          <span aria-hidden="true" className="text-[#CBD5E1]">
            ·
          </span>
          <span className="font-semibold text-[#0B1D3A]">
            {setMeta?.title || currentPlayer.setCode}
          </span>
          {hostParticipant && (
            <>
              <span aria-hidden="true" className="text-[#CBD5E1]">
                ·
              </span>
              <span className="inline-flex items-center gap-1 text-[#475569]">
                <Crown className="w-3.5 h-3.5 text-[#C89B3C]" />
                <span>Host: {hostParticipant.displayName}</span>
              </span>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MusicControlBar />

          {isHost && (
            <>
              <button
                type="button"
                onClick={() =>
                  onToggleStyle(room.auctionStyle === 'standard' ? 'accelerated' : 'standard')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FFFBEB] border border-[#FDE68A] text-[#92400E] text-xs font-semibold rounded-lg hover:bg-[#FEF3C7] transition-colors cursor-pointer whitespace-nowrap"
                title="Switch between Standard (16s) and Accelerated (9s) pace"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>
                  {room.auctionStyle === 'accelerated' ? 'Accelerated (9s)' : 'Standard (16s)'}
                </span>
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#DCE5F4] text-[#0B1D3A] text-xs font-semibold rounded-lg hover:bg-[#F8FAFC] transition-colors cursor-pointer whitespace-nowrap"
              >
                {room.phase === 'paused' ? (
                  <>
                    <Play className="w-3.5 h-3.5 text-[#15803D]" />
                    <span>Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3.5 h-3.5 text-[#B45309]" />
                    <span>Pause</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onSkipToEndAndRate}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#0B3B8C] text-white text-xs font-semibold rounded-lg hover:bg-[#092E6E] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                title="Auto-complete remaining lots with AI and view 1–10 Squad Ratings"
              >
                <FastForward className="w-3.5 h-3.5 text-[#F5C451]" />
                <span>Finish & Rate Squads</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#FEF2F2] border border-[#FECACA] text-[#B91C1C] text-xs font-semibold rounded-lg hover:bg-[#FEE2E2] transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave</span>
          </button>
        </div>
      </div>

      {/* Main Live Stage + Side Franchise Purses */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 8 Columns: Central Bidding Podium */}
        <section className="lg:col-span-8 bg-white border border-[#DCE5F4] rounded-2xl overflow-hidden shadow-xs">
          {/* Timer Progress Bar */}
          <div className="h-2 bg-[#E2E8F0] w-full overflow-hidden">
            <div
              className={`h-full transition-none ${
                progressPct < 30 ? 'bg-[#DC2626]' : 'bg-[#0B3B8C]'
              }`}
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="p-5 sm:p-7 space-y-6">
            {/* Player Spotlight Row */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-5">
              <div className="flex items-center gap-5">
                <PlayerPortrait
                  player={currentPlayer}
                  teamId={
                    (room.highestBidderTeamId as TeamId) || currentPlayer.prevTeam
                  }
                  size="lg"
                />

                <div>
                  <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#475569]">
                    <span className="font-semibold text-[#0B3B8C]">
                      {setMeta?.title || currentPlayer.setCode}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{roleFullLabel(currentPlayer.role)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {currentPlayer.isOverseas
                        ? `Overseas (${currentPlayer.country})`
                        : 'Indian'}
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center gap-2.5">
                    <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1D3A]">
                      {currentPlayer.name}
                    </h1>
                    <button
                      type="button"
                      onClick={() =>
                        onInspectPlayer(
                          currentPlayer,
                          (room.highestBidderTeamId as TeamId) || undefined
                        )
                      }
                      aria-label={`View career stats for ${currentPlayer.name}`}
                      title="View full IPL career record"
                      className="p-1.5 rounded-full bg-[#EFF6FF] text-[#0B3B8C] hover:bg-[#DBEAFE] transition-colors cursor-pointer"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>

                  <p className="mt-1 text-xs text-[#475569]">
                    {currentPlayer.battingStyle}
                    {currentPlayer.bowlingStyle !== 'None'
                      ? ` · ${currentPlayer.bowlingStyle}`
                      : ''}
                  </p>

                  {/* Quick inline key stats */}
                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs border-t border-[#E6EDF8] pt-2.5">
                    <div>
                      <span className="text-[#64748B]">Base </span>
                      <span className="font-mono-num font-bold text-[#0B1D3A]">
                        {formatCurrency(currentPlayer.basePriceLakhs)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#64748B]">Matches </span>
                      <span className="font-mono-num font-bold text-[#0B1D3A]">
                        {currentPlayer.stats.matches}
                      </span>
                    </div>
                    {currentPlayer.stats.runs > 100 && (
                      <div>
                        <span className="text-[#64748B]">Runs / SR </span>
                        <span className="font-mono-num font-bold text-[#0B1D3A]">
                          {currentPlayer.stats.runs} ({currentPlayer.stats.strikeRate.toFixed(0)})
                        </span>
                      </div>
                    )}
                    {currentPlayer.stats.wickets > 5 && (
                      <div>
                        <span className="text-[#64748B]">Wkts / Econ </span>
                        <span className="font-mono-num font-bold text-[#0B3B8C]">
                          {currentPlayer.stats.wickets} ({currentPlayer.stats.economy.toFixed(2)})
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Countdown Readout */}
              <div className="self-stretch sm:self-center bg-[#F8FAFD] border border-[#DCE5F4] rounded-xl px-5 py-3 text-center min-w-[116px]">
                <p className="text-[11px] font-semibold text-[#64748B] uppercase tracking-wider">
                  {room.phase === 'paused'
                    ? 'Paused'
                    : room.phase === 'rtm_pending'
                    ? 'RTM Clock'
                    : 'Timer'}
                </p>
                <p
                  className={`mt-0.5 font-mono-num text-3xl font-bold ${
                    remainingMs > 0 && remainingMs < 4000 ? 'text-[#DC2626]' : 'text-[#0B1D3A]'
                  }`}
                >
                  {room.phase === 'bidding' || room.phase === 'rtm_pending' ? `${secondsLeft}s` : '—'}
                </p>
              </div>
            </div>

            {/* Live Bid Ticker Box */}
            <div className="bg-[#F5F8FF] border border-[#CBD8EE] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#475569]">
                  {room.highestBidderTeamId ? 'Current Highest Bid' : 'Opening Base Bid'}
                </p>
                <p className="mt-1 font-mono-num text-3xl sm:text-4xl font-extrabold text-[#0B3B8C]">
                  {formatCurrency(room.currentBidLakhs)}
                </p>
              </div>

              {leadingTeam && leadingState ? (
                <div className="flex items-center gap-3 bg-white border border-[#DCE5F4] rounded-xl px-4 py-2.5">
                  <span
                    className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm shrink-0"
                    style={{ backgroundColor: leadingTeam.primaryColor }}
                  >
                    {leadingTeam.shortName}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-[#0B1D3A]">{leadingTeam.name}</p>
                    <p className="text-xs text-[#475569] flex items-center gap-1">
                      {leadingState.isBot ? (
                        <>
                          <Bot className="w-3.5 h-3.5" />
                          <span>AI Franchise</span>
                        </>
                      ) : (
                        <>
                          <User className="w-3.5 h-3.5 text-[#0B3B8C]" />
                          <span>{leadingState.ownerName}</span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="text-xs font-medium text-[#64748B]">
                  Awaiting opening paddle raise…
                </div>
              )}
            </div>

            {/* Phase-Specific Controls or Banners */}
            {room.phase === 'sold_banner' && leadingTeam && (
              <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-[#059669] shrink-0" />
                  <div>
                    <p className="font-display text-lg font-bold text-[#065F46]">
                      SOLD to {leadingTeam.name} for {formatCurrency(room.currentBidLakhs)}
                    </p>
                    {room.rtmMatched && (
                      <p className="text-xs font-semibold text-[#047857]">
                        Acquired via Right-to-Match (RTM) Card
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {room.phase === 'unsold_banner' && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] rounded-xl p-4 flex items-center gap-3">
                <ShieldAlert className="w-5 h-5 text-[#DC2626] shrink-0" />
                <p className="font-display text-base font-bold text-[#991B1B]">
                  UNSOLD — {currentPlayer.name} moves to the unsold register.
                </p>
              </div>
            )}

            {room.phase === 'rtm_pending' && rtmTeam && (
              <div className="bg-[#FFFBEB] border border-[#F59E0B] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#B45309]">
                    Right-to-Match (RTM) Option Active
                  </p>
                  <p className="mt-1 text-sm font-semibold text-[#0B1D3A]">
                    {rtmTeam.name} can match {formatCurrency(room.currentBidLakhs)} to retain{' '}
                    {currentPlayer.name}.
                  </p>
                </div>

                {isMyRtmDecision ? (
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => onRtmDecision(true)}
                      className="px-4 py-2.5 bg-[#0B3B8C] text-white text-xs font-bold rounded-lg hover:bg-[#092E6E] cursor-pointer"
                    >
                      Exercise RTM ({formatCurrency(room.currentBidLakhs)})
                    </button>
                    <button
                      type="button"
                      onClick={() => onRtmDecision(false)}
                      className="px-4 py-2.5 bg-white border border-[#CBD5E1] text-[#334155] text-xs font-bold rounded-lg hover:bg-[#F8FAFC] cursor-pointer"
                    >
                      Decline RTM
                    </button>
                  </div>
                ) : (
                  <p className="text-xs font-medium text-[#92400E]">
                    Waiting for {rtmTeam.shortName} manager decision…
                  </p>
                )}
              </div>
            )}

            {room.phase === 'bidding' && (
              <>
                {myTeamId && myTeam && myCounts ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]">
                      <span>
                        Your Franchise:{' '}
                        <strong className="text-[#0B1D3A]">{FRANCHISES[myTeamId].name}</strong>
                      </span>
                      <span className="font-mono-num">
                        Purse: <strong className="text-[#0B3B8C]">{formatCurrency(myTeam.purseLakhs)}</strong> ·{' '}
                        Squad {myCounts.total}/{MAX_SQUAD_SIZE} · OS {myCounts.overseas}/{MAX_OVERSEAS}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="button"
                        disabled={!canBidNext || isAlreadyHighest || busy}
                        onClick={() => onPlaceBid()}
                        className="flex-1 min-w-[200px] py-3.5 px-5 bg-[#0B3B8C] text-white font-display text-base font-bold rounded-xl hover:bg-[#092E6E] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                      >
                        <Gavel className="w-4 h-4 text-[#F5C451]" />
                        <span>
                          {isAlreadyHighest
                            ? 'You Hold Highest Bid'
                            : `Bid ${formatCurrency(nextBidLakhs)}`}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={!canBid50 || isAlreadyHighest || busy}
                        onClick={() => onPlaceBid(50)}
                        className="py-3.5 px-4 bg-[#EFF6FF] border border-[#BFDBFE] text-[#0B3B8C] font-mono-num text-sm font-bold rounded-xl hover:bg-[#DBEAFE] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        +₹50 L
                      </button>

                      <button
                        type="button"
                        disabled={!canBid100 || isAlreadyHighest || busy}
                        onClick={() => onPlaceBid(100)}
                        className="py-3.5 px-4 bg-[#EFF6FF] border border-[#BFDBFE] text-[#0B3B8C] font-mono-num text-sm font-bold rounded-xl hover:bg-[#DBEAFE] transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        +₹1.00 Cr
                      </button>

                      <button
                        type="button"
                        disabled={isAlreadyHighest || hasPassed || busy}
                        onClick={onPassLot}
                        className="py-3.5 px-4 bg-white border border-[#CBD5E1] text-[#475569] text-sm font-semibold rounded-xl hover:bg-[#F8FAFC] transition-colors inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        <SkipForward className="w-4 h-4" />
                        <span>{hasPassed ? 'Passed' : 'Pass Lot'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="bg-[#F8FAFD] border border-[#DCE5F4] rounded-xl p-4">
                    <p className="text-xs font-semibold text-[#0B1D3A] mb-2">
                      You are spectating. Claim any AI-controlled franchise to start bidding:
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {TEAM_IDS.filter((id) => room.teams[id].isBot).map((id) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => onClaimTeam(id)}
                          className="px-3 py-1.5 bg-white border border-[#BFDBFE] text-[#0B3B8C] text-xs font-bold rounded-lg hover:bg-[#EFF6FF] cursor-pointer"
                        >
                          Take Over {id}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}

            {/* Up Next Queue Preview */}
            {upcomingPlayers.length > 0 && (
              <div className="pt-4 border-t border-[#E6EDF8]">
                <p className="text-xs font-semibold text-[#64748B] mb-2">Up Next in Set</p>
                <div className="flex flex-wrap items-center gap-3">
                  {upcomingPlayers.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onInspectPlayer(p)}
                      className="inline-flex items-center gap-2 px-3 py-1.5 bg-[#F8FAFD] border border-[#E2E8F0] rounded-lg text-xs text-[#0B1D3A] hover:border-[#93C5FD] transition-colors cursor-pointer"
                    >
                      <span className="font-semibold">{p.name}</span>
                      <span className="text-[#64748B] font-mono-num">
                        {p.role} · {formatCurrency(p.basePriceLakhs)}
                      </span>
                      <Info className="w-3.5 h-3.5 text-[#0B3B8C]" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Right 4 Columns: Live 10-Franchise Purse Table */}
        <aside className="lg:col-span-4 bg-white border border-[#DCE5F4] rounded-2xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-base font-bold text-[#0B1D3A]">
              Franchise Purses & Slots
            </h2>
            <span className="text-[11px] font-medium text-[#64748B]">Max 25 · 8 OS</span>
          </div>

          <div className="divide-y divide-[#EEF2F9]">
            {TEAM_IDS.map((tid) => {
              const f = FRANCHISES[tid];
              const state = room.teams[tid];
              const counts = getTeamCounts(state);
              const isLeading = room.highestBidderTeamId === tid;
              const isMine = myTeamId === tid;

              return (
                <div
                  key={tid}
                  className={`py-2.5 px-2.5 rounded-lg flex items-center justify-between gap-2 transition-colors ${
                    isLeading
                      ? 'bg-[#FFFBEB]'
                      : isMine
                      ? 'bg-[#EFF6FF]'
                      : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-7 h-7 rounded-md flex items-center justify-center text-white font-display font-bold text-[11px] shrink-0"
                      style={{ backgroundColor: f.primaryColor }}
                    >
                      {f.shortName}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-[#0B1D3A] truncate">
                        {f.shortName}
                        {isMine ? ' (You)' : ''}
                        {isLeading ? ' · Highest' : ''}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {state.isBot ? 'AI Bot' : state.ownerName}
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0 font-mono-num">
                    <p className="text-xs font-bold text-[#0B3B8C]">
                      {formatCurrency(state.purseLakhs)}
                    </p>
                    <p className="text-[10px] text-[#64748B]">
                      {counts.total}/25 · OS {counts.overseas}/8
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </aside>
      </div>

      {/* Live Smooth-Scrolling 10-Column Squad Deck View directly accessible below */}
      <SquadDeckColumns
        room={room}
        myTeamId={myTeamId}
        onInspectPlayer={onInspectPlayer}
      />
    </main>
  );
};
