import React, { useState } from 'react';
import { Bot, Info, Shield, User } from 'lucide-react';
import { PLAYER_BY_ID } from '../data/players2025';
import { FRANCHISES, MAX_OVERSEAS, MAX_SQUAD_SIZE, TEAM_IDS } from '../data/teams';
import { AuctionPlayer, AuctionRoomDoc, TeamId } from '../types/auction';
import { getDecodedSquad, getTeamCounts } from '../utils/auctionEngine';
import { formatCurrency } from '../utils/formatters';
import { PlayerPortrait } from './PlayerPortrait';

interface SquadDeckColumnsProps {
  room: AuctionRoomDoc;
  myTeamId: TeamId | '';
  onInspectPlayer: (player: AuctionPlayer, teamId?: TeamId, priceLakhs?: number) => void;
}

export const SquadDeckColumns: React.FC<SquadDeckColumnsProps> = ({
  room,
  myTeamId,
  onInspectPlayer,
}) => {
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'BAT' | 'BOWL' | 'AR' | 'WK' | 'OS'>('ALL');

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-bold text-[#0B1D3A]">
            Live 10-Franchise Squad Decks
          </h2>
          <p className="text-xs text-[#475569]">
            Scroll smoothly across all 10 franchise columns to inspect purses, overseas slots, and player cards.
          </p>
        </div>

        {/* Role Filter Segmented Bar */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF4FF] rounded-xl">
          {(
            [
              { id: 'ALL', label: 'All Players' },
              { id: 'BAT', label: 'Batters' },
              { id: 'AR', label: 'All-Rounders' },
              { id: 'WK', label: 'Keepers' },
              { id: 'BOWL', label: 'Bowlers' },
              { id: 'OS', label: 'Overseas' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setRoleFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                roleFilter === tab.id
                  ? 'bg-white text-[#0B3B8C] shadow-xs'
                  : 'text-[#475569] hover:text-[#0B1D3A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Horizontal Columnar Squad Deck Container */}
      <div className="squad-scroll overflow-x-auto pb-3">
        <div className="flex gap-4 min-w-max">
          {TEAM_IDS.map((tid) => {
            const franchise = FRANCHISES[tid];
            const teamState = room.teams[tid];
            const counts = getTeamCounts(teamState);
            const isMine = tid === myTeamId;
            const isLeading = room.highestBidderTeamId === tid && room.status === 'live';

            const decoded = getDecodedSquad(teamState).filter((item) => {
              const p = PLAYER_BY_ID[item.playerId];
              if (!p) return false;
              if (roleFilter === 'ALL') return true;
              if (roleFilter === 'OS') return p.isOverseas;
              return p.role === roleFilter;
            });

            return (
              <div
                key={tid}
                className={`w-[272px] shrink-0 bg-white rounded-2xl border flex flex-col max-h-[620px] ${
                  isLeading
                    ? 'border-[#C89B3C] ring-2 ring-[#C89B3C]/30'
                    : isMine
                    ? 'border-[#0B3B8C] ring-1 ring-[#0B3B8C]/40'
                    : 'border-[#DCE5F4]'
                }`}
              >
                {/* Sticky Column Header */}
                <div className="p-4 border-b border-[#E6EDF8] rounded-t-2xl bg-[#F8FAFD]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-display font-bold text-xs shrink-0"
                        style={{ backgroundColor: franchise.primaryColor }}
                      >
                        {franchise.shortName}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#0B1D3A] truncate">
                          {franchise.shortName} {isMine ? '· You' : ''}
                        </p>
                        <p className="text-[11px] text-[#475569] flex items-center gap-1 truncate">
                          {teamState.isBot ? (
                            <>
                              <Bot className="w-3 h-3 shrink-0" />
                              <span>AI Bot</span>
                            </>
                          ) : (
                            <>
                              <User className="w-3 h-3 text-[#0B3B8C] shrink-0" />
                              <span className="truncate">{teamState.ownerName || 'Manager'}</span>
                            </>
                          )}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono-num text-sm font-bold text-[#0B3B8C]">
                        {formatCurrency(teamState.purseLakhs)}
                      </p>
                      <p className="text-[10px] font-medium text-[#64748B]">Purse Left</p>
                    </div>
                  </div>

                  {/* Squad Metrics */}
                  <div className="mt-3 pt-2.5 border-t border-[#E2E8F0] grid grid-cols-3 gap-2 text-center">
                    <div>
                      <p className="text-[10px] text-[#64748B]">Squad</p>
                      <p className="font-mono-num text-xs font-bold text-[#0B1D3A]">
                        {counts.total}/{MAX_SQUAD_SIZE}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#64748B]">Overseas</p>
                      <p className="font-mono-num text-xs font-bold text-[#0B1D3A]">
                        {counts.overseas}/{MAX_OVERSEAS}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#64748B]">RTM</p>
                      <p className="font-mono-num text-xs font-bold text-[#B45309]">
                        {teamState.rtmLeft}
                      </p>
                    </div>
                  </div>

                  {/* Role Breakdown Summary */}
                  <div className="mt-2 flex items-center justify-between text-[10px] font-medium text-[#475569] font-mono-num">
                    <span>BAT {counts.bat}</span>
                    <span>AR {counts.ar}</span>
                    <span>WK {counts.wk}</span>
                    <span>PACE {counts.pacers}</span>
                    <span>SPIN {counts.spinners}</span>
                  </div>
                </div>

                {/* Scrollable Player Card Deck */}
                <div className="squad-scroll flex-1 overflow-y-auto p-3 space-y-2">
                  {decoded.length === 0 ? (
                    <div className="py-10 text-center text-xs text-[#64748B]">
                      <Shield className="w-5 h-5 mx-auto mb-1.5 text-[#CBD5E1]" />
                      <p>No players matching filter yet</p>
                    </div>
                  ) : (
                    decoded.map((item) => {
                      const player = PLAYER_BY_ID[item.playerId];
                      if (!player) return null;
                      return (
                        <div
                          key={player.id}
                          className="p-2.5 rounded-xl border border-[#E6EDF8] bg-[#FAFBFD] hover:border-[#BFDBFE] transition-colors flex items-center justify-between gap-2.5"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <PlayerPortrait player={player} teamId={tid} size="sm" />
                            <div className="min-w-0">
                              <p className="text-xs font-bold text-[#0B1D3A] truncate">
                                {player.name}
                              </p>
                              <p className="text-[11px] text-[#475569] truncate">
                                {player.role}
                                {player.bowlingSpecialty !== 'NONE'
                                  ? ` (${player.bowlingSpecialty === 'PACE' ? 'Pace' : 'Spin'})`
                                  : ''}
                                {player.isOverseas ? ` · OS` : ''}
                                {item.isRetained ? ' · Retained' : ''}
                              </p>
                              <p className="font-mono-num text-xs font-semibold text-[#0B3B8C] mt-0.5">
                                {formatCurrency(item.priceLakhs)}
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => onInspectPlayer(player, tid, item.priceLakhs)}
                            aria-label={`View career stats for ${player.name}`}
                            title="View career stats & record"
                            className="p-1.5 rounded-lg text-[#475569] hover:text-[#0B3B8C] hover:bg-[#EFF6FF] transition-colors shrink-0 cursor-pointer"
                          >
                            <Info className="w-4 h-4" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
