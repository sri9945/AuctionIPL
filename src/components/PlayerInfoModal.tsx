import React from 'react';
import { Award, ShieldCheck, Trophy, X } from 'lucide-react';
import { FRANCHISES, SET_METADATA } from '../data/teams';
import { AuctionPlayer, TeamId } from '../types/auction';
import { formatCurrency, roleFullLabel } from '../utils/formatters';
import { PlayerPortrait } from './PlayerPortrait';

interface PlayerInfoModalProps {
  player: AuctionPlayer | null;
  currentTeamId?: TeamId | 'NONE';
  soldPriceLakhs?: number;
  onClose: () => void;
}

export const PlayerInfoModal: React.FC<PlayerInfoModalProps> = ({
  player,
  currentTeamId,
  soldPriceLakhs,
  onClose,
}) => {
  if (!player) return null;

  const setInfo = SET_METADATA[player.setCode];
  const team =
    currentTeamId && currentTeamId !== 'NONE'
      ? FRANCHISES[currentTeamId]
      : player.prevTeam !== 'NONE'
      ? FRANCHISES[player.prevTeam]
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0B1D3A]/65 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-record-title"
      onClick={onClose}
    >
      <div
        className="max-w-2xl w-full max-h-[92dvh] flex flex-col bg-white border border-[#D6E1F2] rounded-2xl shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Band */}
        <div className="bg-gradient-to-r from-[#0B3B8C] to-[#154BA6] px-4 sm:px-6 py-4 sm:py-5 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-4">
            <PlayerPortrait player={player} teamId={currentTeamId} size="md" />
            <div>
              <div className="flex items-center gap-2 text-xs text-[#FDE68A] font-medium">
                <span>{setInfo?.title || player.setCode}</span>
                <span aria-hidden="true">·</span>
                <span>{roleFullLabel(player.role)}</span>
                <span aria-hidden="true">·</span>
                <span>{player.isOverseas ? `Overseas (${player.country})` : 'India'}</span>
              </div>
              <h2 id="player-record-title" className="mt-1 font-display text-2xl font-bold tracking-tight">
                {player.name}
              </h2>
              <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-white/85">
                <span>Age {player.age}</span>
                <span aria-hidden="true">·</span>
                <span>{player.battingStyle}</span>
                {player.bowlingStyle !== 'None' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{player.bowlingStyle}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close player record"
            className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto squad-scroll">
          <p className="text-sm text-[#334155] leading-relaxed">{player.bio}</p>

          {/* Valuation & Franchise Row */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-y border-[#E6EDF8] py-3.5">
            <div>
              <p className="text-[11px] font-medium text-[#64748B]">Base Price</p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#0B1D3A]">
                {formatCurrency(player.basePriceLakhs)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#64748B]">
                {soldPriceLakhs ? 'Acquired For' : 'Previous Team'}
              </p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#0B3B8C]">
                {soldPriceLakhs
                  ? formatCurrency(soldPriceLakhs)
                  : team
                  ? team.shortName
                  : 'Uncapped Pool'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#64748B]">Impact Index</p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#B45309] flex items-center gap-1">
                <Award className="w-3.5 h-3.5" />
                <span>{player.ratingBase} / 100</span>
              </p>
            </div>
            <div>
              <p className="text-[11px] font-medium text-[#64748B]">IPL Titles</p>
              <p className="mt-0.5 font-mono-num text-sm font-bold text-[#0B1D3A] flex items-center gap-1">
                <Trophy className="w-3.5 h-3.5 text-[#C89B3C]" />
                <span>{player.stats.iplTitles}</span>
              </p>
            </div>
          </div>

          {/* Career Record Table */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <h3 className="text-xs font-semibold tracking-wide text-[#0B3B8C] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#C89B3C]" />
                <span>IPL & T20 Career Record</span>
              </h3>
              <span className="text-xs text-[#64748B] font-mono-num">
                {player.stats.matches} Matches · {player.stats.catches} Catches
              </span>
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-5 gap-3 bg-[#F8FAFD] border border-[#E2E8F0] rounded-xl p-4">
              <div>
                <p className="text-[11px] text-[#64748B]">Runs</p>
                <p className="font-mono-num text-base font-bold text-[#0B1D3A]">
                  {player.stats.runs}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Bat Avg</p>
                <p className="font-mono-num text-base font-bold text-[#0B1D3A]">
                  {player.stats.average ? player.stats.average.toFixed(2) : '-'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Strike Rate</p>
                <p className="font-mono-num text-base font-bold text-[#0B1D3A]">
                  {player.stats.strikeRate ? player.stats.strikeRate.toFixed(1) : '-'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">High Score</p>
                <p className="font-mono-num text-base font-bold text-[#0B1D3A]">
                  {player.stats.highScore}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">50s / 100s</p>
                <p className="font-mono-num text-base font-bold text-[#0B1D3A]">
                  {player.stats.fifties} / {player.stats.hundreds}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Wickets</p>
                <p className="font-mono-num text-base font-bold text-[#0B3B8C]">
                  {player.stats.wickets}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Economy</p>
                <p className="font-mono-num text-base font-bold text-[#0B3B8C]">
                  {player.stats.economy ? player.stats.economy.toFixed(2) : '-'}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Best Bowl</p>
                <p className="font-mono-num text-base font-bold text-[#0B3B8C]">
                  {player.stats.bestBowling}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">Specialty</p>
                <p className="text-xs font-semibold text-[#0B1D3A] mt-1">
                  {player.bowlingSpecialty === 'NONE' ? 'Specialist Bat' : player.bowlingSpecialty}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-[#64748B]">2025 Status</p>
                <p className="text-xs font-semibold text-[#0B1D3A] mt-1">
                  {player.retained2025By ? `Retained (${player.retained2025By})` : 'Auction Pool'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
