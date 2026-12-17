import React, { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Crown,
  FastForward,
  Gavel,
  Info,
  LayoutGrid,
  LogOut,
  Pause,
  Play,
  SkipForward,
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
import { AuctionHubModal, HubTab } from './AuctionHubModal';
import { AuctionResultCard } from './AuctionResultCard';
import { AuctionRoom3D, CameraPreset } from './AuctionRoom3D';
import { MusicControlBar } from './MusicControlBar';
import { PlayerPortrait } from './PlayerPortrait';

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
  { id: 'broadcast', label: 'TV Auto' },
  { id: 'table', label: 'Table' },
  { id: 'stage', label: 'Stage' },
  { id: 'wide', label: 'Wide' },
  { id: 'arc', label: 'Arc' },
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
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('broadcast');
  const [presetTriggerSeq, setPresetTriggerSeq] = useState(0);
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [hubOpen, setHubOpen] = useState(false);
  const [hubInitialTab, setHubInitialTab] = useState<HubTab>('players');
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
  let gavelCallout = 'OPEN';
  if (room.phase === 'paused') {
    gavelCallout = 'PAUSED';
  } else if (room.phase === 'rtm_pending') {
    gavelCallout = 'RTM CARD';
  } else if (room.phase === 'sold_banner') {
    gavelCallout = 'SOLD!';
  } else if (room.phase === 'unsold_banner') {
    gavelCallout = 'UNSOLD';
  } else if (room.highestBidderTeamId && remainingMs > 0 && remainingMs <= 2200) {
    gavelCallout = 'TWICE…';
  } else if (room.highestBidderTeamId && remainingMs > 0 && remainingMs <= 4500) {
    gavelCallout = 'ONCE…';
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

  const openHubTab = (tab: HubTab) => {
    setHubInitialTab(tab);
    setHubOpen(true);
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

      {/* SLIM TOP BROADCAST CONTROLS BAR (leaves center 3D table/stage completely open) */}
      <header className="pointer-events-none absolute top-1.5 inset-x-2 z-20 flex items-center justify-between gap-2">
        {/* Top Left: Quiet Match Badge */}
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
          <span className="hidden md:inline font-bold text-[#F5C451] truncate max-w-[165px]">
            · {setMeta?.title || currentPlayer.setCode}
          </span>
          {hostParticipant && (
            <span className="hidden xl:inline-flex items-center gap-1 text-[#CBD5E1] border-l border-[#24447E] pl-1.5">
              <Crown className="w-3 h-3 text-[#F5C451]" />
              <span className="truncate max-w-[90px]">{hostParticipant.displayName}</span>
            </span>
          )}
        </div>

        {/* Top Right: Camera Director + Audio + Pool + Pause + Rate All + Leave */}
        <div className="pointer-events-auto flex items-center gap-1 bg-[#061534]/90 border border-[#D4AF37]/40 rounded-lg px-1.5 py-0.5 shadow-md shrink-0">
          <MusicControlBar compactDark />

          <div className="hidden lg:flex items-center gap-0.5 bg-[#0C214F] border border-[#24447E] rounded-md px-1 py-0.5 shrink-0">
            <Camera className="w-3 h-3 text-[#93C5FD] mx-0.5" />
            {CAMERA_OPTIONS.map((cam) => (
              <button
                key={cam.id}
                type="button"
                onClick={() => handlePickCamera(cam.id)}
                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  cameraPreset === cam.id
                    ? 'bg-[#D4AF37] text-[#061534]'
                    : 'text-[#CBD5E1] hover:bg-[#173573]'
                }`}
              >
                {cam.label}
              </button>
            ))}
          </div>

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
                    <span className="hidden lg:inline">Resume</span>
                  </>
                ) : (
                  <>
                    <Pause className="w-3 h-3 text-[#FBBF24]" />
                    <span className="hidden lg:inline">Pause</span>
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

      {/* RC20-INSPIRED BOTTOM BROADCAST BAR (Purse + Auction Hub + Player Rating + Portrait + Current Bid + Bid By + Emerald BID!) */}
      <div className="pointer-events-none absolute bottom-1.5 inset-x-2 z-20 flex flex-col items-center">
        <div className="flex items-center gap-1.5 mb-0.5">
          <button
            type="button"
            onClick={() => setDockCollapsed((v) => !v)}
            className="pointer-events-auto inline-flex items-center gap-1 px-2.5 py-0.5 bg-[#061534]/90 border border-[#D4AF37]/35 text-[#E2E8F0] text-[10px] font-semibold rounded-full hover:bg-[#0D2457] transition-colors cursor-pointer"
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

          {/* Mobile & Tablet (<lg) compact camera cycling */}
          <button
            type="button"
            onClick={() => {
              const idx = CAMERA_OPTIONS.findIndex((c) => c.id === cameraPreset);
              handlePickCamera(CAMERA_OPTIONS[(idx + 1) % CAMERA_OPTIONS.length].id);
            }}
            className="lg:hidden pointer-events-auto inline-flex items-center gap-1 px-2 py-0.5 bg-[#061534]/90 border border-[#2C4B88] text-[#93C5FD] text-[10px] font-bold rounded-full cursor-pointer"
          >
            <Camera className="w-2.5 h-2.5" />
            <span>{CAMERA_OPTIONS.find((c) => c.id === cameraPreset)?.label}</span>
          </button>
        </div>

        {!dockCollapsed && (
          <div
            data-testid="lower-third-dock"
            className="pointer-events-auto w-full max-w-[1320px] bg-[#061534]/94 border border-[#D4AF37]/45 rounded-xl shadow-2xl overflow-hidden text-white"
          >
            {/* Slim Countdown Progress Bar */}
            <div className="h-1 bg-[#0C2150] w-full overflow-hidden">
              <div
                className={`h-full transition-none ${
                  progressPct < 28 ? 'bg-[#EF4444]' : 'bg-[#10B981]'
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>

            <div className="px-2 sm:px-3 py-1 sm:py-1.5 flex flex-wrap md:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 pb-[max(0.25rem,env(safe-area-inset-bottom))]">
              {/* 1. LEFT: WALLET BALANCE + AUCTION HUB + PLAYER QUICK PROFILE */}
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex flex-col gap-1 shrink-0">
                  {myTeam && myTeamId ? (
                    <div className="px-2 py-0.5 rounded bg-[#0C2355] border border-[#24447E] text-[10px] font-mono-num whitespace-nowrap">
                      <span className="text-[#93C5FD] font-semibold">BAL </span>
                      <span className="font-extrabold text-[#F5C451]">
                        {formatCurrency(myTeam.purseLakhs)}
                      </span>
                      <span className="hidden xl:inline text-[#CBD5E1]">
                        {' '}
                        · {myCounts?.total}/{MAX_SQUAD_SIZE}
                      </span>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    data-testid="auction-hub-btn"
                    onClick={() => openHubTab('players')}
                    className="inline-flex items-center justify-center gap-1 px-2.5 py-1 bg-[#1D4ED8] hover:bg-[#2563EB] border border-[#60A5FA]/40 text-white text-[10px] sm:text-[11px] font-extrabold tracking-wide rounded-md cursor-pointer whitespace-nowrap transition-colors"
                  >
                    <LayoutGrid className="w-3 h-3 shrink-0" />
                    <span>AUCTION HUB</span>
                  </button>
                </div>

                {/* Compact Player Rating & Base Box (like RC20 bottom-left player card) */}
                <div
                  data-testid="player-corner-bug"
                  className="flex items-center gap-2 pl-2 border-l border-[#1E3B78] min-w-0 max-w-[235px] sm:max-w-[265px]"
                >
                  <PlayerPortrait
                    player={currentPlayer}
                    teamId={(room.highestBidderTeamId as TeamId) || currentPlayer.prevTeam}
                    size="sm"
                  />
                  <div className="min-w-0">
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
                    <p className="text-[10px] text-[#93C5FD] font-mono-num leading-tight truncate">
                      Base {formatCurrency(currentPlayer.basePriceLakhs)} ·{' '}
                      {currentPlayer.stats.runs > 100
                        ? `Runs ${currentPlayer.stats.runs} (SR ${currentPlayer.stats.strikeRate.toFixed(0)})`
                        : `Wkts ${currentPlayer.stats.wickets} (Ec ${currentPlayer.stats.economy.toFixed(1)})`}
                    </p>
                  </div>
                </div>
              </div>

              {/* 2. CENTER: CURRENT BID + GAVEL STATUS + TIMER + PASS */}
              <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                <div className="text-center px-2.5 py-0.5 rounded-lg bg-[#0A1F4D] border border-[#24447E]">
                  <p className="text-[9px] uppercase tracking-wider text-[#93C5FD] leading-none">
                    {room.highestBidderTeamId ? 'Current Bid' : 'Base Price'}
                  </p>
                  <p className="font-mono-num text-sm sm:text-lg font-extrabold text-[#F5C451] leading-tight">
                    {formatCurrency(room.currentBidLakhs)}
                  </p>
                </div>

                <div className="flex flex-col items-center leading-tight">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#FDE68A]">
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

                {leadingTeam && leadingState ? (
                  <div className="flex items-center gap-1.5 bg-[#0C2355] border border-[#D4AF37]/50 rounded-lg px-2 py-1">
                    <span
                      className="w-6 h-6 rounded flex items-center justify-center text-white font-display font-extrabold text-[10px]"
                      style={{ backgroundColor: leadingTeam.primaryColor }}
                    >
                      {leadingTeam.shortName}
                    </span>
                    <div className="hidden sm:block leading-tight">
                      <p className="text-[9px] uppercase text-[#93C5FD] font-semibold">Bid By</p>
                      <p className="text-[11px] font-bold text-white truncate max-w-[68px]">
                        {leadingState.isBot ? leadingTeam.shortName : leadingState.ownerName}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="hidden sm:flex items-center px-2 py-1 rounded-lg bg-[#0A1D47] border border-[#1E3B78] text-[10px] text-[#93C5FD]">
                    Awaiting Paddle
                  </div>
                )}

                {myTeam && (
                  <div className="hidden xl:flex flex-col items-center px-2 py-0.5 rounded bg-[#0A1D47] border border-[#1E3B78] text-[10px]">
                    <span className="text-[#93C5FD] text-[9px]">RTM</span>
                    <span className="font-mono-num font-extrabold text-[#FDE68A]">
                      {myTeam.rtmLeft}
                    </span>
                  </div>
                )}
              </div>

              {/* 3. RIGHT: RTM OR SIGNATURE EMERALD-GREEN BID / PASS CONTROLS */}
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
                        className="min-h-[34px] px-3 bg-[#10B981] text-white text-xs font-extrabold rounded-md hover:bg-[#059669] cursor-pointer"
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
                <div className="flex items-center gap-1 sm:gap-1.5 justify-end shrink-0">
                  {isPassPlay && (
                    <div className="flex items-center gap-1 overflow-x-auto max-w-[165px] sm:max-w-[215px]">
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
                  )}

                  <button
                    type="button"
                    disabled={room.phase !== 'bidding' || isAlreadyHighest || hasPassed || busy}
                    onClick={onPassLot}
                    className="min-h-[36px] sm:min-h-[40px] px-2.5 bg-[#0E224C] border border-[#325191] text-[#CBD5E1] text-[11px] font-bold rounded-lg hover:bg-[#15316B] inline-flex items-center gap-1 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    <SkipForward className="w-3 h-3 hidden sm:inline" />
                    <span>{hasPassed ? 'Passed' : 'Pass'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={room.phase !== 'bidding' || !canBid50 || isAlreadyHighest || busy}
                    onClick={() => onPlaceBid(50)}
                    className="hidden lg:inline-flex items-center justify-center min-h-[36px] sm:min-h-[40px] px-2 bg-[#12316E] border border-[#3B64B0] text-white font-mono-num text-[11px] font-bold rounded-lg hover:bg-[#1A4396] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    +50L
                  </button>

                  <button
                    type="button"
                    disabled={room.phase !== 'bidding' || !canBid100 || isAlreadyHighest || busy}
                    onClick={() => onPlaceBid(100)}
                    className="hidden lg:inline-flex items-center justify-center min-h-[36px] sm:min-h-[40px] px-2 bg-[#12316E] border border-[#3B64B0] text-white font-mono-num text-[11px] font-bold rounded-lg hover:bg-[#1A4396] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                  >
                    +1Cr
                  </button>

                  <button
                    type="button"
                    data-testid="primary-bid-btn"
                    disabled={room.phase !== 'bidding' || !canBidNext || isAlreadyHighest || busy}
                    onClick={() => onPlaceBid()}
                    className="min-h-[36px] sm:min-h-[40px] px-3 sm:px-5 bg-[#059669] hover:bg-[#10B981] text-white font-display text-xs sm:text-sm font-extrabold rounded-lg border border-[#34D399]/50 active:scale-[0.99] transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 shadow-lg"
                  >
                    <Gavel className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {room.phase === 'paused'
                        ? 'Paused'
                        : isAlreadyHighest
                        ? `${myTeamId} Highest`
                        : `BID ${formatCurrency(nextBidLakhs)} (${myTeamId})`}
                    </span>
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
            </div>
          </div>
        )}
      </div>

      {/* UNIFIED RC20-STYLE AUCTION HUB (PLAYER LIST · MY SQUADS · TEAM WALLET) */}
      <AuctionHubModal
        open={hubOpen}
        initialTab={hubInitialTab}
        room={room}
        myTeamId={myTeamId}
        onClose={() => setHubOpen(false)}
        onClaimTeam={onClaimTeam}
        onInspectPlayer={onInspectPlayer}
      />
    </div>
  );
};
