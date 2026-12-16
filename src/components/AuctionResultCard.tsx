import React from 'react';
import { CheckCircle2, Gavel, ShieldAlert } from 'lucide-react';
import { FRANCHISES } from '../data/teams';
import { AuctionPlayer, AuctionRoomDoc, TeamId } from '../types/auction';
import { getTeamCounts } from '../utils/auctionEngine';
import { formatCurrency, roleFullLabel } from '../utils/formatters';
import { PlayerPortrait } from './PlayerPortrait';

interface AuctionResultCardProps {
  room: AuctionRoomDoc;
  player: AuctionPlayer;
}

export const AuctionResultCard: React.FC<AuctionResultCardProps> = ({ room, player }) => {
  if (room.phase !== 'sold_banner' && room.phase !== 'unsold_banner') {
    return null;
  }

  const isSold = room.phase === 'sold_banner' && Boolean(room.highestBidderTeamId);
  const franchise = isSold ? FRANCHISES[room.highestBidderTeamId as TeamId] : null;
  const teamState = isSold ? room.teams[room.highestBidderTeamId as TeamId] : null;
  const counts = teamState ? getTeamCounts(teamState) : null;

  return (
    <div
      role="status"
      aria-live="polite"
      className={`rounded-2xl border-2 overflow-hidden shadow-md ${
        isSold
          ? 'border-[#D4AF37] bg-white'
          : 'border-[#DC2626] bg-[#FEF2F2]'
      }`}
    >
      {/* Broadcast Top Strip */}
      <div
        className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-white"
        style={{
          backgroundColor: isSold && franchise ? franchise.primaryColor : '#991B1B',
        }}
      >
        <div className="flex items-center gap-2">
          {isSold ? (
            <CheckCircle2 className="w-5 h-5 text-[#F5C451] shrink-0" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-[#FECACA] shrink-0" />
          )}
          <span className="font-display text-base sm:text-lg font-extrabold tracking-wide uppercase">
            {isSold
              ? room.rtmMatched
                ? `SOLD VIA RTM TO ${franchise?.name}`
                : `SOLD TO ${franchise?.name}`
              : 'PLAYER UNSOLD'}
          </span>
        </div>

        <span className="text-xs font-mono-num font-bold uppercase tracking-wider px-2.5 py-0.5 rounded bg-black/25">
          {isSold ? 'Hammer Down' : 'Reserve Pool'}
        </span>
      </div>

      {/* Card Body */}
      <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <PlayerPortrait
            player={player}
            teamId={isSold ? (room.highestBidderTeamId as TeamId) : player.prevTeam}
            size="md"
          />

          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B]">
              {player.setCode} · {roleFullLabel(player.role)} ·{' '}
              {player.isOverseas ? player.country : 'India'}
            </p>
            <h3 className="font-display text-xl sm:text-2xl font-extrabold text-[#0B1D3A] truncate">
              {player.name}
            </h3>
            <p className="text-xs text-[#475569] font-mono-num mt-0.5">
              Base {formatCurrency(player.basePriceLakhs)}
              {isSold && teamState && counts
                ? ` · ${franchise?.shortName} Purse Left ${formatCurrency(teamState.purseLakhs)} · Squad ${counts.total}/25`
                : ' · Moves to Unsold Register'}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#64748B] flex items-center justify-end gap-1">
            <Gavel className="w-3.5 h-3.5 text-[#C89B3C]" />
            <span>{isSold ? 'Final Hammer Price' : 'Unsold Status'}</span>
          </p>
          <p
            className={`mt-0.5 font-mono-num text-2xl sm:text-3xl font-extrabold ${
              isSold ? 'text-[#0B3B8C]' : 'text-[#B91C1C]'
            }`}
          >
            {isSold ? formatCurrency(room.currentBidLakhs) : 'UNSOLD'}
          </p>
        </div>
      </div>
    </div>
  );
};
