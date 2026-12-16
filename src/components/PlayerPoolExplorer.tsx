import React, { useMemo, useState } from 'react';
import { Info, Search } from 'lucide-react';
import { PLAYERS_2025, SET_ORDER } from '../data/players2025';
import { SET_METADATA, TEAM_IDS } from '../data/teams';
import { AuctionPlayer, AuctionRoomDoc, TeamId } from '../types/auction';
import { decodeSquadEntry, formatCurrency, roleFullLabel } from '../utils/formatters';
import { PlayerPortrait } from './PlayerPortrait';

interface PlayerPoolExplorerProps {
  room: AuctionRoomDoc | null;
  onInspectPlayer: (player: AuctionPlayer, teamId?: TeamId, priceLakhs?: number) => void;
}

type RoleTab = 'ALL' | 'BAT' | 'WK' | 'AR' | 'PACE' | 'SPIN' | 'OS';

export const PlayerPoolExplorer: React.FC<PlayerPoolExplorerProps> = ({
  room,
  onInspectPlayer,
}) => {
  const [roleTab, setRoleTab] = useState<RoleTab>('ALL');
  const [setFilter, setSetFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  // Map sold/retained owners from live room if present
  const ownershipMap = useMemo(() => {
    const map: Record<string, { teamId: TeamId; price: number; retained: boolean }> = {};
    if (!room) return map;
    for (const tid of TEAM_IDS) {
      for (const entry of room.teams[tid].squad) {
        const dec = decodeSquadEntry(entry);
        map[dec.playerId] = {
          teamId: tid,
          price: dec.priceLakhs,
          retained: dec.isRetained,
        };
      }
    }
    return map;
  }, [room]);

  const unsoldSet = useMemo(() => new Set(room?.unsoldIds || []), [room]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PLAYERS_2025.filter((p) => {
      if (setFilter !== 'ALL' && p.setCode !== setFilter) return false;
      if (roleTab === 'BAT' && p.role !== 'BAT') return false;
      if (roleTab === 'WK' && p.role !== 'WK') return false;
      if (roleTab === 'AR' && p.role !== 'AR') return false;
      if (roleTab === 'PACE' && p.bowlingSpecialty !== 'PACE') return false;
      if (roleTab === 'SPIN' && p.bowlingSpecialty !== 'SPIN') return false;
      if (roleTab === 'OS' && !p.isOverseas) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.country.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [roleTab, setFilter, search]);

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="bg-white border border-[#DCE5F4] rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold text-[#0B1D3A]">
              2025 IPL Mega Auction Player Sets
            </h1>
            <p className="text-xs text-[#475569] mt-0.5">
              Organized by auction sets and cricket specialties — click the info icon on any player for full career records.
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search player or country..."
              aria-label="Search 2025 IPL players"
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg focus:outline-none focus:border-[#0B3B8C]"
            />
          </div>
        </div>

        {/* Role & Specialty Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-[#EEF4FF] rounded-xl">
            {(
              [
                { id: 'ALL', label: 'All Roles' },
                { id: 'BAT', label: 'Batters' },
                { id: 'WK', label: 'Wicketkeepers' },
                { id: 'AR', label: 'All-Rounders' },
                { id: 'PACE', label: 'Pacers' },
                { id: 'SPIN', label: 'Spinners' },
                { id: 'OS', label: 'Overseas' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRoleTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  roleTab === tab.id
                    ? 'bg-white text-[#0B3B8C] shadow-xs'
                    : 'text-[#475569] hover:text-[#0B1D3A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={setFilter}
            onChange={(e) => setSetFilter(e.target.value)}
            aria-label="Filter by auction set"
            className="px-3 py-2 text-xs font-semibold bg-[#F8FAFC] border border-[#CBD5E1] rounded-lg text-[#0B1D3A] cursor-pointer"
          >
            <option value="ALL">All Auction Sets ({PLAYERS_2025.length})</option>
            {SET_ORDER.map((code) => (
              <option key={code} value={code}>
                {code} — {SET_METADATA[code]?.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Player Grid */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filtered.map((player) => {
          const owned = ownershipMap[player.id];
          const isUnsold = unsoldSet.has(player.id);
          const setMeta = SET_METADATA[player.setCode];

          return (
            <div
              key={player.id}
              className="bg-white border border-[#DCE5F4] rounded-xl p-4 flex flex-col justify-between gap-3 hover:border-[#93C5FD] transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <PlayerPortrait
                    player={player}
                    teamId={owned?.teamId || player.prevTeam}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium text-[#64748B] truncate">
                      {setMeta?.code} · {roleFullLabel(player.role)}
                      {player.isOverseas ? ' · Overseas' : ''}
                    </p>
                    <h3 className="font-display text-base font-bold text-[#0B1D3A] truncate">
                      {player.name}
                    </h3>
                    <p className="text-xs text-[#475569] truncate">
                      {player.country} · Impact {player.ratingBase}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onInspectPlayer(player, owned?.teamId, owned?.price)
                  }
                  aria-label={`Inspect ${player.name} career stats`}
                  title="Player Career Record"
                  className="p-1.5 rounded-lg text-[#475569] hover:text-[#0B3B8C] hover:bg-[#EFF6FF] transition-colors shrink-0 cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                </button>
              </div>

              <div className="pt-3 border-t border-[#E6EDF8] flex items-center justify-between text-xs">
                <div>
                  <span className="text-[#64748B]">Base </span>
                  <span className="font-mono-num font-bold text-[#0B1D3A]">
                    {formatCurrency(player.basePriceLakhs)}
                  </span>
                </div>

                {owned ? (
                  <span className="font-mono-num font-semibold text-[#15803D]">
                    {owned.retained ? 'Retained' : 'Sold'} · {owned.teamId}{' '}
                    {formatCurrency(owned.price)}
                  </span>
                ) : isUnsold ? (
                  <span className="font-semibold text-[#B91C1C]">Unsold</span>
                ) : (
                  <span className="text-[#64748B]">
                    {player.prevTeam !== 'NONE' ? `Ex-${player.prevTeam}` : 'Fresh Entry'}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
};
