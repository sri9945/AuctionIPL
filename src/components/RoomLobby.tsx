import React, { useState } from 'react';
import { Bot, Check, Copy, Crown, LogOut, Play, Shield, Users, Zap } from 'lucide-react';
import { FRANCHISES, TEAM_IDS } from '../data/teams';
import {
  AuctionRoomDoc,
  AuctionStyle,
  RoomParticipantDoc,
  SetupMode,
  TeamId,
} from '../types/auction';
import { formatCurrency } from '../utils/formatters';
import { MusicControlBar } from './MusicControlBar';

interface RoomLobbyProps {
  room: AuctionRoomDoc;
  participants: RoomParticipantDoc[];
  myUid: string;
  isHost: boolean;
  busy: boolean;
  onClaimTeam: (teamId: TeamId) => void;
  onUpdateSettings: (auctionStyle: AuctionStyle, setupMode: SetupMode) => void;
  onStartAuction: () => void;
  onLeaveRoom: () => void;
}

export const RoomLobby: React.FC<RoomLobbyProps> = ({
  room,
  participants,
  myUid,
  isHost,
  busy,
  onClaimTeam,
  onUpdateSettings,
  onStartAuction,
  onLeaveRoom,
}) => {
  const [copied, setCopied] = useState(false);

  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${room.roomCode}`;

  const handleCopy = () => {
    navigator.clipboard?.writeText(room.roomCode).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyLink = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Lobby Header Bar */}
      <div className="bg-white border border-[#DCE5F4] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
            <span className="font-semibold text-[#0B3B8C]">Auction Waiting Room</span>
            <span aria-hidden="true">·</span>
            <span>{room.setupMode === 'retention_rtm' ? '2025 Retentions + RTM' : 'Fresh Mega Auction'}</span>
            <span aria-hidden="true">·</span>
            <span>{room.auctionStyle === 'accelerated' ? 'Accelerated (9s)' : 'Standard (16s)'}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#0B1D3A]">
              Room Code:{' '}
              <span className="font-mono-num text-[#0B3B8C] tracking-wider">{room.roomCode}</span>
            </h1>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#EFF6FF] border border-[#BFDBFE] text-[#0B3B8C] text-xs font-semibold rounded-lg hover:bg-[#DBEAFE] transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Code'}</span>
            </button>
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[#DCE5F4] text-[#334155] text-xs font-semibold rounded-lg hover:bg-[#F8FAFC] transition-colors cursor-pointer"
            >
              <span>Copy Invite Link</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <MusicControlBar />
          <button
            type="button"
            onClick={onLeaveRoom}
            disabled={busy}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold rounded-lg hover:bg-[#FEE2E2] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave Room</span>
          </button>
          {isHost && (
            <button
              type="button"
              onClick={onStartAuction}
              disabled={busy}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B3B8C] text-white text-sm font-semibold rounded-xl hover:bg-[#092E6E] transition-colors cursor-pointer disabled:opacity-50"
            >
              <Play className="w-4 h-4 text-[#F5C451]" />
              <span>Start Mega Auction</span>
            </button>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Franchise Selection Grid */}
        <div className="lg:col-span-8 bg-white border border-[#DCE5F4] rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-lg font-bold text-[#0B1D3A]">
                Select Your IPL Franchise
              </h2>
              <p className="text-xs text-[#475569]">
                Unclaimed teams are automatically operated by smart AI bots during the auction.
              </p>
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            {TEAM_IDS.map((tid) => {
              const franchise = FRANCHISES[tid];
              const state = room.teams[tid];
              const isMine = state.ownerUid === myUid;
              const takenByOther = !state.isBot && state.ownerUid && state.ownerUid !== myUid;

              return (
                <button
                  key={tid}
                  type="button"
                  disabled={busy || Boolean(takenByOther)}
                  onClick={() => onClaimTeam(tid)}
                  className={`p-4 rounded-xl border text-left transition-colors flex items-center justify-between gap-3 cursor-pointer disabled:cursor-not-allowed ${
                    isMine
                      ? 'border-[#0B3B8C] bg-[#EFF6FF] ring-1 ring-[#0B3B8C]'
                      : takenByOther
                      ? 'border-[#E2E8F0] bg-[#F8FAFC] opacity-80'
                      : 'border-[#DCE5F4] bg-white hover:border-[#93C5FD]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className="w-10 h-10 rounded-lg flex items-center justify-center text-white font-display font-bold text-sm shrink-0"
                      style={{ backgroundColor: franchise.primaryColor }}
                    >
                      {franchise.shortName}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B1D3A] truncate">
                        {franchise.name}
                      </p>
                      <p className="text-xs text-[#475569] font-mono-num">
                        {formatCurrency(state.purseLakhs)} · {state.squad.length} retained ·{' '}
                        {state.rtmLeft} RTM
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {isMine ? (
                      <span className="text-xs font-bold text-[#0B3B8C]">Your Team</span>
                    ) : takenByOther ? (
                      <span className="text-xs font-semibold text-[#334155]">
                        {state.ownerName}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#64748B]">
                        <Bot className="w-3.5 h-3.5" />
                        <span>AI Bot</span>
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Sidebar: Host Setup & Attendees */}
        <div className="lg:col-span-4 space-y-6">
          {/* Host Auction Configuration */}
          <div className="bg-white border border-[#DCE5F4] rounded-2xl p-5">
            <h2 className="font-display text-base font-bold text-[#0B1D3A] mb-3">
              Room Rules {isHost ? '(Host Controls)' : '(Host Managed)'}
            </h2>

            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#475569] mb-1.5">Auction Style</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!isHost || busy}
                    onClick={() => onUpdateSettings('standard', room.setupMode)}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70 ${
                      room.auctionStyle === 'standard'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF] text-[#0B3B8C]'
                        : 'border-[#DCE5F4] text-[#475569]'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Standard</span>
                  </button>
                  <button
                    type="button"
                    disabled={!isHost || busy}
                    onClick={() => onUpdateSettings('accelerated', room.setupMode)}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-70 ${
                      room.auctionStyle === 'accelerated'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF] text-[#0B3B8C]'
                        : 'border-[#DCE5F4] text-[#475569]'
                    }`}
                  >
                    <Zap className="w-3.5 h-3.5 text-[#C89B3C]" />
                    <span>Accelerated</span>
                  </button>
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold text-[#475569] mb-1.5">Pool Setup</p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!isHost || busy}
                    onClick={() => onUpdateSettings(room.auctionStyle, 'retention_rtm')}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-70 ${
                      room.setupMode === 'retention_rtm'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF] text-[#0B3B8C]'
                        : 'border-[#DCE5F4] text-[#475569]'
                    }`}
                  >
                    Retention + RTM
                  </button>
                  <button
                    type="button"
                    disabled={!isHost || busy}
                    onClick={() => onUpdateSettings(room.auctionStyle, 'fresh')}
                    className={`py-2 px-3 rounded-lg border text-xs font-semibold cursor-pointer disabled:opacity-70 ${
                      room.setupMode === 'fresh'
                        ? 'border-[#0B3B8C] bg-[#EFF6FF] text-[#0B3B8C]'
                        : 'border-[#DCE5F4] text-[#475569]'
                    }`}
                  >
                    Fresh Mega
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Connected Attendees */}
          <div className="bg-white border border-[#DCE5F4] rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-display text-base font-bold text-[#0B1D3A] flex items-center gap-2">
                <Users className="w-4 h-4 text-[#0B3B8C]" />
                <span>Managers in Room ({participants.length})</span>
              </h2>
            </div>

            <ul className="divide-y divide-[#E6EDF8]">
              {participants
                .slice()
                .sort((a, b) => a.joinedAtMs - b.joinedAtMs)
                .map((p) => {
                  const isRoomHost = p.uid === room.hostUid;
                  return (
                    <li key={p.uid} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {isRoomHost && <Crown className="w-4 h-4 text-[#C89B3C] shrink-0" />}
                        <span className="text-sm font-semibold text-[#0B1D3A] truncate">
                          {p.displayName}
                          {p.uid === myUid ? ' (You)' : ''}
                        </span>
                      </div>
                      <span className="text-xs font-mono-num font-semibold text-[#0B3B8C]">
                        {p.teamId || 'Spectator'}
                      </span>
                    </li>
                  );
                })}
            </ul>

            <p className="mt-3 text-[11px] text-[#64748B] leading-relaxed">
              If the host leaves or disconnects, host authority automatically switches to the next attendee in join order.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
};
