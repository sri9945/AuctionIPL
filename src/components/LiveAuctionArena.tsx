import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Camera,
  ChevronDown,
  ChevronUp,
  Crown,
  FastForward,
  Gavel,
  Info,
  Layers,
  LogOut,
  Pause,
  Play,
  SkipForward,
  User,
  Users,
  X,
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
  getDecodedSquad,
  getNextBidLakhs,
  getTeamCounts,
} from '../utils/auctionEngine';
import { formatCurrency, roleFullLabel } from '../utils/formatters';
import { AuctionResultCard } from './AuctionResultCard';
import { AuctionRoom3D, CameraPreset } from './AuctionRoom3D';
import { MusicControlBar } from './MusicControlBar';
import { PlayerPortrait } from './PlayerPortrait';
import { SquadDeckColumns } from './SquadDeckColumns';

interface LiveAuctionArenaProps {
  room: AuctionRoomDoc;
  participants: RoomParticipantDoc[];
  myUid: string;
  myTeamId: TeamId | '';
  localHumanTeams: TeamId[];
  isHost: boolean;
  busy: boolean;
  onSelectLocalTeam: (teamId: TeamId) => void;
  onPlaceBid: (jumpLakhs?: number) => void;
  onPassLot: () => void;
  onRtmDecision: (useRtm: boolean) => void;
  onTogglePause: () => void;
  onToggleStyle: (style: AuctionStyle) => void;
  onSkipToEndAndRate: () => void;
  onClaimTeam: (teamId: TeamId) => void;
  onOpenPool: () => void;
  onLeaveRoom: () => void;
  onInspectPlayer: (player: AuctionPlayer, teamId?: TeamId, priceLakhs?: number) => void;
}

const CAMERA_OPTIONS: { id: CameraPreset; label: string }[] = [
  { id: 'stage', label: 'Stage' },
  { id: 'wide', label: 'Wide' },
  { id: 'horseshoe', label: 'Arc' },
  { id: 'bidder', label: 'Bidder' },
];

export const LiveAuctionArena: React.FC<LiveAuctionArenaProps> = ({
  room,
  participants,
  myTeamId,
  localHumanTeams,
  isHost,
  busy,
  onSelectLocalTeam,
  onPlaceBid,
  onPassLot,
  onRtmDecision,
  onTogglePause,
  onToggleStyle,
  onSkipToEndAndRate,
  onClaimTeam,
  onOpenPool,
  onLeaveRoom,
  onInspectPlayer,
}) => {
  const [remainingMs, setRemainingMs] = useState(0);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('stage');
  const [presetTriggerSeq, setPresetTriggerSeq] = useState(0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [squadDrawerOpen, setSquadDrawerOpen] = useState(false);
  const [inspectedTeamId, setInspectedTeamId] = useState<TeamId | null>(null);

  const queue = useMemo(
    () => buildAuctionQueue(room.setupMode, room.queueSeed),
    [room.setupMode, room.queueSeed]
  );

  const currentPlayer = PLAYER_BY_ID[room.currentPlayerId] || queue[room.queueIndex];

  // Smooth 60fps progress countdown without Firestore churn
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

  const canBid50 = myTeam
    ? canTeamBid(myTeam, currentPlayer, Math.max(nextBidLakhs, bid50Jump))
    : false;
  const canBid100 = myTeam
    ? canTeamBid(myTeam, currentPlayer, Math.max(nextBidLakhs, bid100Jump))
    : false;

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
    room.phase === 'rtm_pending' &&
    ((myTeamId && room.rtmCandidateTeamId === myTeamId) ||
      localHumanTeams.includes(room.rtmCandidateTeamId as TeamId));

  const hostParticipant = participants.find((p) => p.uid === room.hostUid);
  const isPassPlay = localHumanTeams.length > 1;

  // Authentic Real Cricket 20 Gavel Callout
  let gavelCallout = 'Open';
  let gavelCalloutClass = 'bg-[#122E69] text-[#93C5FD] border-[#2C509B]';
  if (room.phase === 'paused') {
    gavelCallout = 'Paused';
    gavelCalloutClass = 'bg-[#1E293B] text-[#CBD5E1] border-[#475569]';
  } else if (room.phase === 'rtm_pending') {
    gavelCallout = 'RTM Card';
    gavelCalloutClass = 'bg-[#452806] text-[#FCD34D] border-[#B45309]';
  } else if (room.phase === 'sold_banner') {
    gavelCallout = 'Sold!';
    gavelCalloutClass = 'bg-[#064E3B] text-[#6EE7B7] border-[#059669]';
  } else if (room.phase === 'unsold_banner') {
    gavelCallout = 'Unsold';
    gavelCalloutClass = 'bg-[#7F1D1D] text-[#FCA5A5] border-[#DC2626]';
  } else if (room.highestBidderTeamId && remainingMs > 0 && remainingMs <= 2200) {
    gavelCallout = 'Twice…';
    gavelCalloutClass = 'bg-[#7F1D1D] text-[#FECACA] border-[#DC2626]';
  } else if (room.highestBidderTeamId && remainingMs > 0 && remainingMs <= 4500) {
    gavelCallout = 'Once…';
    gavelCalloutClass = 'bg-[#452806] text-[#FDE68A] border-[#B45309]';
  }

  const handle3DDeskClick = (tid: TeamId) => {
    setInspectedTeamId((prev) => (prev === tid ? null : tid));
    if (isPassPlay && localHumanTeams.includes(tid)) {
      onSelectLocalTeam(tid);
    }
  };

  const handlePickCamera = (preset: CameraPreset) => {
    setInspectedTeamId(null);
    setCameraPreset(preset);
    setPresetTriggerSeq((s) => s + 1);
  };

  const inspectedTeamState = inspectedTeamId ? room.teams[inspectedTeamId] : null;
  const inspectedFranchise = inspectedTeamId ? FRANCHISES[inspectedTeamId] : null;
  const inspectedCounts = inspectedTeamState ? getTeamCounts(inspectedTeamState) : null;
  const inspectedSquad = inspectedTeamState ? getDecodedSquad(inspectedTeamState) : [];

  return (
    <div className="relative w-full h-full min-h-[280px] bg-[#091E4A] overflow-hidden select-none">
      {/* Full-Viewport 3D Illuminated Auction Hall */}
      <AuctionRoom3D
        room={room}
        player={currentPlayer}
        myTeamId={myTeamId}
        inspectedTeamId={inspectedTeamId}
        remainingMs={remainingMs}
        cameraPreset={cameraPreset}
        presetTriggerSeq={presetTriggerSeq}
        onSelectTeamDesk={handle3DDeskClick}
      />

      {/* SINGLE SLIM TOP BROADCAST STRIP (40px height, leaves 3D hall dominant) */}
      <header className="pointer-events-none absolute top-1.5 inset-x-2 z-20 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-1.5 bg-[#061534]/90 border border-[#D4AF37]/40 rounded-lg px-2 py-1 text-[11px] text-white shadow-md min-w-0">
          <span className="font-mono-num font-bold bg-[#D4AF37] text-[#061534] px-1.5 py-0.5 rounded shrink-0">
            {isPassPlay
              ? `PASS & PLAY (${localHumanTeams.length})`
              : room.mode === 'solo'
              ? 'SOLO VS AI'
              : `ROOM ${room.roomCode}`}
          </span>
          <span className="font-mono-num font-semibold text-[#E2E8F0] shrink-0">
            Lot {room.queueIndex + 1}/{queue.length}
          </span>
          <span className="hidden md:inline font-bold text-[#F5C451] truncate max-w-[175px]">
            · {setMeta?.title || currentPlayer.setCode}
          </span>
          {hostParticipant && (
            <span className="hidden xl:inline-flex items-center gap-1 text-[#CBD5E1] border-l border-[#24447E] pl-1.5">
              <Crown className="w-3 h-3 text-[#F5C451]" />
              <span className="truncate max-w-[90px]">{hostParticipant.displayName}</span>
            </span>
          )}
        </div>

        <div className="pointer-events-auto flex items-center gap-1 bg-[#061534]/90 border border-[#D4AF37]/40 rounded-lg px-1.5 py-0.5 shadow-md shrink-0">
          <MusicControlBar compactDark />

          <button
            type="button"
            onClick={() => setSquadDrawerOpen(true)}
            className="inline-flex items-center gap-1 px-2 py-1 bg-[#122D65] border border-[#3B64B0] text-white text-[11px] font-semibold rounded-md hover:bg-[#1A3B82] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Layers className="w-3 h-3 text-[#F5C451]" />
            <span>Squads</span>
          </button>

          <button
            type="button"
            onClick={onOpenPool}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 bg-[#0E2352] border border-[#2C4B88] text-[#DBEAFE] text-[11px] font-semibold rounded-md hover:bg-[#173573] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Users className="w-3 h-3 text-[#93C5FD]" />
            <span>Pool</span>
          </button>

          {isHost && (
            <>
              <button
                type="button"
                onClick={() =>
                  onToggleStyle(room.auctionStyle === 'standard' ? 'accelerated' : 'standard')
                }
                className="inline-flex items-center gap-1 px-1.5 py-1 bg-[#241B05] border border-[#926917] text-[#FDE68A] text-[11px] font-semibold rounded-md hover:bg-[#382A08] transition-colors cursor-pointer whitespace-nowrap"
                title="Switch between Standard (16s) and Accelerated (9s)"
              >
                <Zap className="w-3 h-3 text-[#F5C451]" />
                <span>{room.auctionStyle === 'accelerated' ? '9s' : '16s'}</span>
              </button>

              <button
                type="button"
                onClick={onTogglePause}
                aria-label={room.phase === 'paused' ? 'Resume auction' : 'Pause auction'}
                className="inline-flex items-center gap-1 px-1.5 py-1 bg-[#102654] border border-[#2C4B88] text-white text-[11px] font-semibold rounded-md hover:bg-[#173573] transition-colors cursor-pointer whitespace-nowrap"
              >
                {room.phase === 'paused' ? (
                  <>
                    <Play className="w-3 h-3 text-[#4ADE80]" />
                    <span className="hidden md:inline">Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3 h-3 text-[#FBBF24]" />
                    <span className="hidden md:inline">Pause</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onSkipToEndAndRate}
                disabled={busy}
                className="inline-flex items-center gap-1 px-2 py-1 bg-[#D4AF37] text-[#061534] text-[11px] font-extrabold rounded-md hover:bg-[#E7C44F] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
              >
                <FastForward className="w-3 h-3" />
                <span className="hidden sm:inline">Rate All</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={onLeaveRoom}
            aria-label="Leave auction"
            className="inline-flex items-center gap-1 px-1.5 py-1 bg-[#450A0A] border border-[#991B1B] text-[#FECACA] text-[11px] font-semibold rounded-md hover:bg-[#7F1D1D] transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3 h-3" />
            <span className="hidden md:inline">Leave</span>
          </button>
        </div>
      </header>

      {/* COMPACT CORNER PLAYER BUG (small dark-navy broadcast pill — never hides the 3D dais) */}
      <aside
        data-testid="player-corner-bug"
        className="pointer-events-auto absolute top-11 left-2 z-20 w-[224px] sm:w-[248px] bg-[#061534]/88 border border-[#D4AF37]/40 rounded-xl shadow-lg px-2 py-1.5 text-white"
      >
        <div className="flex items-center gap-2 min-w-0">
          <PlayerPortrait
            player={currentPlayer}
            teamId={(room.highestBidderTeamId as TeamId) || currentPlayer.prevTeam}
            size="sm"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <h1 className="font-display text-xs sm:text-[13px] font-extrabold text-white truncate">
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
                title="Career Stats"
                className="p-0.5 rounded-full bg-[#12316E] text-[#F5C451] hover:bg-[#1B4596] transition-colors cursor-pointer shrink-0"
              >
                <Info className="w-3 h-3" />
              </button>
            </div>
            <p className="text-[10px] text-[#CBD5E1] truncate leading-tight">
              {roleFullLabel(currentPlayer.role)} ·{' '}
              {currentPlayer.isOverseas ? currentPlayer.country : 'India'}
            </p>
            <p className="text-[10px] text-[#93C5FD] font-mono-num leading-tight">
              Base {formatCurrency(currentPlayer.basePriceLakhs)}
            </p>
          </div>
        </div>
      </aside>

      {/* CLICKED 3D TEAM TABLE INSPECTOR POPOVER */}
      {inspectedTeamId && inspectedTeamState && inspectedFranchise && inspectedCounts && (
        <aside
          data-testid="desk-inspector-card"
          aria-label={`${inspectedFranchise.name} table details`}
          className="pointer-events-auto absolute top-11 right-2 z-30 w-[calc(100%-1rem)] max-w-[275px] sm:max-w-[295px] bg-[#061534]/94 border border-[#D4AF37]/50 rounded-xl shadow-xl overflow-hidden text-white"
        >
          <div
            className="px-3 py-2 text-white flex items-center justify-between gap-2"
            style={{ backgroundColor: inspectedFranchise.primaryColor }}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-display font-extrabold text-xs tracking-wide">
                  {inspectedFranchise.shortName}
                </span>
                <span className="text-[10px] opacity-90 truncate">
                  {inspectedTeamState.isBot
                    ? 'AI Franchise'
                    : inspectedTeamState.ownerName || 'Manager'}
                </span>
              </div>
              <p className="text-[11px] font-semibold truncate">{inspectedFranchise.name}</p>
            </div>
            <button
              type="button"
              onClick={() => setInspectedTeamId(null)}
              aria-label="Close team table view"
              className="p-1 rounded-md bg-black/25 hover:bg-black/40 text-white cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="p-2.5 space-y-2">
            <div className="grid grid-cols-3 gap-1 text-center bg-[#0B204B] border border-[#1E3B78] rounded-lg p-1.5">
              <div>
                <p className="text-[9px] text-[#93C5FD] font-semibold">Purse Left</p>
                <p className="font-mono-num text-[11px] font-extrabold text-[#F5C451]">
                  {formatCurrency(inspectedTeamState.purseLakhs)}
                </p>
              </div>
              <div>
                <p className="text-[9px] text-[#93C5FD] font-semibold">Squad / OS</p>
                <p className="font-mono-num text-[11px] font-extrabold text-white">
                  {inspectedCounts.total}/25 · {inspectedCounts.overseas}/8
                </p>
              </div>
              <div>
                <p className="text-[9px] text-[#93C5FD] font-semibold">RTM</p>
                <p className="font-mono-num text-[11px] font-extrabold text-[#FDE68A]">
                  {inspectedTeamState.rtmLeft}
                </p>
              </div>
            </div>

            <div className="max-h-36 overflow-y-auto squad-scroll space-y-1 pr-0.5">
              {inspectedSquad.length === 0 ? (
                <p className="text-[11px] text-[#93C5FD] text-center py-2">
                  No players signed yet.
                </p>
              ) : (
                inspectedSquad.map((entry) => {
                  const p = PLAYER_BY_ID[entry.playerId];
                  if (!p) return null;
                  return (
                    <button
                      key={entry.playerId}
                      type="button"
                      onClick={() =>
                        onInspectPlayer(p, inspectedTeamId, entry.priceLakhs)
                      }
                      className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-[#0B204B] hover:bg-[#12316E] border border-[#1E3B78] text-left cursor-pointer"
                    >
                      <span className="text-[11px] font-semibold text-white truncate">
                        {p.name}{' '}
                        <span className="text-[9px] font-normal text-[#93C5FD]">
                          ({p.role}
                          {entry.isRetained ? ' · RTN' : ''})
                        </span>
                      </span>
                      <span className="font-mono-num text-[11px] font-bold text-[#F5C451] shrink-0">
                        {formatCurrency(entry.priceLakhs)}
                      </span>
                    </button>
                  );
                })
              )}
            </div>

            {!myTeamId && inspectedTeamState.isBot && (
              <button
                type="button"
                onClick={() => {
                  onClaimTeam(inspectedTeamId);
                  setInspectedTeamId(null);
                }}
                className="w-full py-1.5 px-3 bg-[#D4AF37] text-[#061534] text-xs font-bold rounded-lg hover:bg-[#E7C44F] cursor-pointer"
              >
                Take Over {inspectedTeamId} Table
              </button>
            )}
          </div>
        </aside>
      )}

      {/* FLOATING SOLD / UNSOLD BROADCAST RESULT CARD OVER THE 3D FLOOR */}
      {(room.phase === 'sold_banner' || room.phase === 'unsold_banner') && (
        <div className="pointer-events-auto absolute bottom-20 left-1/2 -translate-x-1/2 z-30 w-[calc(100%-1.25rem)] max-w-md">
          <AuctionResultCard room={room} player={currentPlayer} />
        </div>
      )}

      {/* ULTRA-SLEEK SINGLE-ROW LOWER-THIRD BROADCAST DOCK */}
      <div className="pointer-events-none absolute bottom-1.5 inset-x-2 z-20 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setDockCollapsed((v) => !v)}
          className="pointer-events-auto mb-0.5 inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#061534]/90 border border-[#D4AF37]/35 text-[#E2E8F0] text-[10px] font-semibold rounded-full hover:bg-[#0D2457] transition-colors cursor-pointer"
        >
          {dockCollapsed ? (
            <>
              <ChevronUp className="w-3 h-3 text-[#F5C451]" />
              <span>Controls</span>
            </>
          ) : (
            <>
              <ChevronDown className="w-3 h-3 text-[#F5C451]" />
              <span>Hide</span>
            </>
          )}
        </button>

        {!dockCollapsed && (
          <div
            data-testid="lower-third-dock"
            className="pointer-events-auto w-full max-w-6xl bg-[#061534]/90 border border-[#D4AF37]/40 rounded-xl shadow-2xl overflow-hidden text-white"
          >
            {/* Slim Countdown Strip */}
            <div className="h-1 bg-[#0C2150] w-full overflow-hidden">
              <div
                className={`h-full transition-none ${
                  progressPct < 28 ? 'bg-[#EF4444]' : 'bg-[#F5C451]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="px-2 py-1.5 flex flex-wrap lg:flex-nowrap items-center justify-between gap-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
              {/* Left: Live Bid + Leader + Countdown Clock */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                <div>
                  <p className="text-[9px] uppercase tracking-wider text-[#93C5FD] leading-none">
                    {room.highestBidderTeamId ? 'Current Bid' : 'Base Price'}
                  </p>
                  <p className="font-mono-num text-xs sm:text-base font-extrabold text-[#F5C451] leading-tight">
                    {formatCurrency(room.currentBidLakhs)}
                  </p>
                </div>

                {leadingTeam && leadingState ? (
                  <div className="flex items-center gap-1 bg-[#0C2355] border border-[#D4AF37]/50 rounded-md px-1.5 py-0.5">
                    <span
                      className="w-5 h-5 rounded flex items-center justify-center text-white font-display font-bold text-[9px]"
                      style={{ backgroundColor: leadingTeam.primaryColor }}
                    >
                      {leadingTeam.shortName}
                    </span>
                    <span className="hidden sm:inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#E2E8F0] max-w-[56px] truncate">
                      {leadingState.isBot ? (
                        <>
                          <Bot className="w-2.5 h-2.5 shrink-0" />
                          <span>AI</span>
                        </>
                      ) : (
                        <>
                          <User className="w-2.5 h-2.5 text-[#F5C451] shrink-0" />
                          <span className="truncate">{leadingState.ownerName}</span>
                        </>
                      )}
                    </span>
                  </div>
                ) : null}

                <div className="flex items-center gap-1 pl-1 border-l border-[#1E3B78]">
                  <span
                    className={`hidden md:inline-block px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase ${gavelCalloutClass}`}
                  >
                    {gavelCallout}
                  </span>
                  <span
                    className={`font-mono-num text-xs sm:text-sm font-extrabold ${
                      remainingMs > 0 && remainingMs < 4000 ? 'text-[#FCA5A5]' : 'text-white'
                    }`}
                  >
                    {room.phase === 'bidding' || room.phase === 'rtm_pending'
                      ? `${secondsLeft}s`
                      : '—'}
                  </span>
                </div>
              </div>

              {/* Center: Active Team Purse + Primary Bid Buttons or RTM */}
              {room.phase === 'rtm_pending' && rtmTeam ? (
                <div className="flex items-center justify-center gap-2 bg-[#2B1B05] border border-[#B45309] rounded-lg px-2.5 py-1 shrink-0">
                  <span className="text-[11px] font-semibold text-[#FDE68A]">
                    RTM: {rtmTeam.shortName} match {formatCurrency(room.currentBidLakhs)}?
                  </span>
                  {isMyRtmDecision ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onRtmDecision(true)}
                        className="min-h-[34px] px-3 bg-[#D4AF37] text-[#061534] text-xs font-extrabold rounded-md hover:bg-[#E7C44F] cursor-pointer"
                      >
                        Use RTM
                      </button>
                      <button
                        type="button"
                        onClick={() => onRtmDecision(false)}
                        className="min-h-[34px] px-2.5 bg-[#0C2355] border border-[#3B64B0] text-white text-xs font-semibold rounded-md hover:bg-[#173A85] cursor-pointer"
                      >
                        Decline
                      </button>
                    </div>
                  ) : (
                    <span className="text-[10px] text-[#FCD34D]">Waiting…</span>
                  )}
                </div>
              ) : myTeamId && myTeam && myCounts ? (
                <div className="flex items-center gap-1 sm:gap-1.5 justify-center shrink-0">
                  {isPassPlay ? (
                    <div className="flex items-center gap-1 overflow-x-auto max-w-[175px] sm:max-w-[230px]">
                      {localHumanTeams.map((tid) => {
                        const state = room.teams[tid];
                        const selected = tid === myTeamId;
                        return (
                          <button
                            key={tid}
                            type="button"
                            onClick={() => onSelectLocalTeam(tid)}
                            className={`px-2 py-1 rounded text-[10px] font-bold whitespace-nowrap shrink-0 cursor-pointer border ${
                              selected
                                ? 'bg-[#D4AF37] text-[#061534] border-[#F5C451]'
                                : 'bg-[#0C2355] text-[#CBD5E1] border-[#2C4B88]'
                            }`}
                          >
                            {tid} {formatCurrency(state.purseLakhs)}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="hidden xl:flex items-center gap-1.5 bg-[#0B204B] border border-[#1E3B78] rounded-lg px-2 py-1 text-[10px] shrink-0">
                      <span
                        className="px-1.5 py-0.5 rounded text-white font-display font-bold text-[9px]"
                        style={{ backgroundColor: FRANCHISES[myTeamId].primaryColor }}
                      >
                        {myTeamId}
                      </span>
                      <span className="font-mono-num font-bold text-[#F5C451]">
                        {formatCurrency(myTeam.purseLakhs)}
                      </span>
                      <span className="font-mono-num text-[#93C5FD]">
                        {myCounts.total}/{MAX_SQUAD_SIZE} · OS {myCounts.overseas}/{MAX_OVERSEAS}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={room.phase !== 'bidding' || !canBidNext || isAlreadyHighest || busy}
                    onClick={() => onPlaceBid()}
                    className="min-h-[36px] sm:min-h-[38px] px-2.5 sm:px-3.5 bg-[#D4AF37] text-[#061534] font-display text-xs sm:text-sm font-extrabold rounded-lg hover:bg-[#E7C44F] active:scale-[0.99] transition-all flex items-center justify-center gap-1 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <Gavel className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {room.phase === 'paused'
                        ? 'Paused'
                        : isAlreadyHighest
                        ? `${myTeamId} Highest`
                        : `Bid ${formatCurrency(nextBidLakhs)} (${myTeamId})`}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={room.phase !== 'bidding' || !canBid50 || isAlreadyHighest || busy}
                    onClick={() => onPlaceBid(50)}
                    className="min-h-[36px] sm:min-h-[38px] px-2 sm:px-2.5 bg-[#12316E] border border-[#3B64B0] text-white font-mono-num text-[11px] font-bold rounded-lg hover:bg-[#1A4396] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    +50L
                  </button>

                  <button
                    type="button"
                    disabled={room.phase !== 'bidding' || !canBid100 || isAlreadyHighest || busy}
                    onClick={() => onPlaceBid(100)}
                    className="min-h-[36px] sm:min-h-[38px] px-2 sm:px-2.5 bg-[#12316E] border border-[#3B64B0] text-white font-mono-num text-[11px] font-bold rounded-lg hover:bg-[#1A4396] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    +1Cr
                  </button>

                  <button
                    type="button"
                    disabled={room.phase !== 'bidding' || isAlreadyHighest || hasPassed || busy}
                    onClick={onPassLot}
                    className="min-h-[36px] sm:min-h-[38px] px-2 sm:px-2.5 bg-[#0C1D42] border border-[#2C4B88] text-[#CBD5E1] text-[11px] font-semibold rounded-lg hover:bg-[#132B5E] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <SkipForward className="w-3 h-3 hidden sm:inline" />
                    <span>{hasPassed ? 'Passed' : 'Pass'}</span>
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1">
                  {TEAM_IDS.filter((id) => room.teams[id].isBot)
                    .slice(0, 5)
                    .map((id) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onClaimTeam(id)}
                        className="px-2 py-1 bg-[#12316E] border border-[#3B64B0] text-white text-[10px] font-bold rounded-md hover:bg-[#1A4396] cursor-pointer"
                      >
                        Claim {id}
                      </button>
                    ))}
                </div>
              )}

              {/* Right: 3D Camera Angle Presets */}
              <div className="flex items-center gap-1 shrink-0">
                <Camera className="w-3.5 h-3.5 text-[#93C5FD] hidden xl:inline mr-0.5" />
                {CAMERA_OPTIONS.map((cam) => (
                  <button
                    key={cam.id}
                    type="button"
                    onClick={() => handlePickCamera(cam.id)}
                    className={`px-1.5 sm:px-2 py-1 rounded-md text-[10px] font-bold transition-colors cursor-pointer shrink-0 ${
                      cameraPreset === cam.id
                        ? 'bg-[#D4AF37] text-[#061534]'
                        : 'bg-[#0C2355] text-[#CBD5E1] hover:bg-[#15357A]'
                    }`}
                  >
                    {cam.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* SLIDE-OVER / MODAL 10-FRANCHISE SQUAD DECKS DRAWER */}
      {squadDrawerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="10-Franchise Squad Decks"
          className="fixed inset-0 z-50 bg-[#050F24]/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="bg-[#F6F8FC] w-full max-w-[1400px] h-[88dvh] sm:h-[85vh] rounded-t-2xl sm:rounded-2xl border border-[#CBD8EE] flex flex-col overflow-hidden shadow-2xl">
            <div className="bg-white border-b border-[#DCE5F4] px-4 sm:px-6 py-3 flex items-center justify-between">
              <div>
                <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0B1D3A]">
                  Live 10-Franchise Squad Decks &amp; Remaining Purses
                </h2>
                <p className="text-xs text-[#64748B]">
                  Tap any player card to inspect their IPL career stats
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSquadDrawerOpen(false)}
                aria-label="Close squad decks drawer"
                className="p-2 rounded-lg bg-[#EFF6FF] text-[#0B3B8C] hover:bg-[#DBEAFE] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-5">
              <SquadDeckColumns
                room={room}
                myTeamId={myTeamId}
                onInspectPlayer={onInspectPlayer}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
