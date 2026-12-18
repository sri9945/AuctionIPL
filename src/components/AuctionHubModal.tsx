import React, { useMemo, useState } from 'react';
import { Box, Search, Users, Wallet, X } from 'lucide-react';
import { PLAYER_BY_ID, PLAYERS_2025 } from '../data/players2025';
import { FRANCHISES, MAX_OVERSEAS, MAX_SQUAD_SIZE, SET_METADATA, TEAM_IDS } from '../data/teams';
import { AuctionPlayer, AuctionRoomDoc, TeamId } from '../types/auction';
import { buildAuctionQueue, getDecodedSquad, getTeamCounts } from '../utils/auctionEngine';
import { formatCurrency, roleFullLabel } from '../utils/formatters';
import { PlayerPortrait } from './PlayerPortrait';

export type HubTab = 'players' | 'squads' | 'wallet';
type HubRoleFilter = 'ALL' | 'BAT' | 'AR' | 'WK' | 'SPIN' | 'PACE';

interface AuctionHubModalProps {
  open: boolean;
  initialTab?: HubTab;
  room: AuctionRoomDoc;
  myTeamId: TeamId | '';
  onClose: () => void;
  onOpenStudio?: () => void;
  onClaimTeam: (teamId: TeamId) => void;
  onInspectPlayer: (player: AuctionPlayer, teamId?: TeamId, priceLakhs?: number) => void;
}

const ROLE_FILTERS: { id: HubRoleFilter; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'BAT', label: 'Batsman' },
  { id: 'AR', label: 'Allrounder' },
  { id: 'WK', label: 'Wicketkeeper' },
  { id: 'SPIN', label: 'Spin' },
  { id: 'PACE', label: 'Pace' },
];

function matchesRoleFilter(p: AuctionPlayer, rf: HubRoleFilter): boolean {
  if (rf === 'ALL') return true;
  if (rf === 'SPIN' || rf === 'PACE') {
    return p.role === 'BOWL' && p.bowlingSpecialty === rf;
  }
  return p.role === rf;
}

export const AuctionHubModal: React.FC<AuctionHubModalProps> = ({
  open,
  initialTab = 'players',
  room,
  myTeamId,
  onClose,
  onOpenStudio,
  onClaimTeam,
  onInspectPlayer,
}) => {
  const [hubTab, setHubTab] = useState<HubTab>(initialTab);
  const [selectedTeam, setSelectedTeam] = useState<TeamId>(myTeamId || 'CSK');
  const [roleFilter, setRoleFilter] = useState<HubRoleFilter>('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSet, setSelectedSet] = useState<string>('ALL');

  const queue = useMemo(
    () => buildAuctionQueue(room.setupMode, room.queueSeed),
    [room.setupMode, room.queueSeed]
  );

  // Lookup map: playerId -> { teamId, priceLakhs, isUnsold }
  const soldLookup = useMemo(() => {
    const map: Record<string, { teamId: TeamId; priceLakhs: number }> = {};
    for (const tid of TEAM_IDS) {
      const entries = getDecodedSquad(room.teams[tid]);
      for (const entry of entries) {
        map[entry.playerId] = { teamId: tid, priceLakhs: entry.priceLakhs };
      }
    }
    return map;
  }, [room.teams]);

  const unsoldSet = useMemo(() => new Set(room.unsoldIds || []), [room.unsoldIds]);

  const filteredPlayers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const list = queue.length > 0 ? queue : PLAYERS_2025;
    return list.filter((p) => {
      if (selectedSet !== 'ALL' && p.setCode !== selectedSet) return false;
      if (!matchesRoleFilter(p, roleFilter)) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.country.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [queue, selectedSet, roleFilter, searchTerm]);

  const setCodes = useMemo(() => {
    const seen = new Set<string>();
    queue.forEach((p) => seen.add(p.setCode));
    return Array.from(seen);
  }, [queue]);

  const chosenTeamState = room.teams[selectedTeam];
  const chosenFranchise = FRANCHISES[selectedTeam];
  const chosenCounts = getTeamCounts(chosenTeamState);
  const chosenRoster = useMemo(() => {
    return getDecodedSquad(chosenTeamState).filter((entry) => {
      const p = PLAYER_BY_ID[entry.playerId];
      if (!p) return false;
      return matchesRoleFilter(p, roleFilter);
    });
  }, [chosenTeamState, roleFilter]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Auction Hub"
      data-testid="auction-hub-modal"
      className="fixed inset-0 z-50 bg-[#040D21]/85 flex items-center justify-center p-2 sm:p-4"
    >
      <div className="bg-[#091B42] border border-[#D4AF37]/45 rounded-2xl w-full max-w-[1260px] h-[90dvh] flex flex-col overflow-hidden text-white shadow-2xl">
        {/* RC20 Broadcast Header + 3 Navigation Tabs */}
        <div className="bg-[#061433] border-b border-[#1E3B78] px-3 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-3 min-w-0">
            <h2 className="font-display text-sm sm:text-xl font-extrabold tracking-wide text-white shrink-0">
              AUCTION HUB
            </h2>
            <div className="flex items-center gap-1 bg-[#0C214F] p-1 rounded-lg border border-[#1E3B78] overflow-x-auto max-w-full">
              {[
                { id: 'players' as HubTab, label: 'PLAYER LIST' },
                { id: 'squads' as HubTab, label: 'MY SQUADS' },
                { id: 'wallet' as HubTab, label: 'TEAM WALLET' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setHubTab(tab.id)}
                  className={`px-2 sm:px-3 py-1.5 rounded-md text-[11px] sm:text-xs font-extrabold tracking-wide transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    hubTab === tab.id
                      ? 'bg-[#2563EB] text-white'
                      : 'text-[#93C5FD] hover:text-white hover:bg-[#14306B]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenStudio && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenStudio();
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0F2659] border border-[#D4AF37]/40 text-xs font-bold text-[#F5C451] hover:bg-[#17367A] cursor-pointer"
              >
                <Box className="w-3.5 h-3.5" />
                <span>3D Models</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Auction Hub"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#122D65] border border-[#3B64B0] text-xs font-bold text-white hover:bg-[#1B4291] cursor-pointer"
            >
              <X className="w-4 h-4" />
              <span>Back</span>
            </button>
          </div>
        </div>

        {/* TAB 1: PLAYER LIST (Name, Batting, Bowling, Base, Sold At, Sold To) */}
        {hubTab === 'players' && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 sm:px-5 py-2 bg-[#08173A] border-b border-[#18336B] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                <button
                  type="button"
                  onClick={() => setSelectedSet('ALL')}
                  className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    selectedSet === 'ALL'
                      ? 'bg-[#D4AF37] text-[#061534]'
                      : 'bg-[#0F2659] text-[#CBD5E1] hover:bg-[#17367A]'
                  }`}
                >
                  All Sets ({queue.length})
                </button>
                {setCodes.map((sc) => (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => setSelectedSet(sc)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                      selectedSet === sc
                        ? 'bg-[#D4AF37] text-[#061534]'
                        : 'bg-[#0F2659] text-[#CBD5E1] hover:bg-[#17367A]'
                    }`}
                  >
                    {sc}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#93C5FD] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    placeholder="Search player or country..."
                    className="pl-8 pr-3 py-1 bg-[#0C214F] border border-[#2C4B88] rounded-md text-xs text-white placeholder-[#93C5FD] focus:outline-none focus:border-[#F5C451]"
                  />
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-auto squad-scroll">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 bg-[#0D2457] text-[#93C5FD] uppercase text-[11px] tracking-wider z-10">
                  <tr>
                    <th className="py-2.5 px-3">Player</th>
                    <th className="py-2.5 px-2">Role</th>
                    <th className="py-2.5 px-2 text-right">Runs (SR)</th>
                    <th className="py-2.5 px-2 text-right">Wkts (Econ)</th>
                    <th className="py-2.5 px-2 text-right">Base</th>
                    <th className="py-2.5 px-2 text-right">Sold At</th>
                    <th className="py-2.5 px-3 text-right">Sold To</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#163066]">
                  {filteredPlayers.map((p) => {
                    const sold = soldLookup[p.id];
                    const isUnsold = !sold && unsoldSet.has(p.id);
                    const isLive = room.currentPlayerId === p.id && room.status === 'live';
                    const f = sold ? FRANCHISES[sold.teamId] : null;
                    return (
                      <tr
                        key={p.id}
                        onClick={() => onInspectPlayer(p, sold?.teamId, sold?.priceLakhs)}
                        className={`hover:bg-[#122D65] cursor-pointer transition-colors ${
                          isLive ? 'bg-[#18387D]' : ''
                        }`}
                      >
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-semibold text-white truncate">{p.name}</span>
                            <span className="text-[10px] text-[#93C5FD] shrink-0">
                              {p.isOverseas ? p.country : 'IND'}
                            </span>
                          </div>
                        </td>
                        <td className="py-2 px-2 text-[#CBD5E1]">{roleFullLabel(p.role)}</td>
                        <td className="py-2 px-2 text-right font-mono-num text-[#E2E8F0]">
                          {p.stats.runs > 0
                            ? `${p.stats.runs} (${p.stats.strikeRate.toFixed(0)})`
                            : '—'}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num text-[#E2E8F0]">
                          {p.stats.wickets > 0
                            ? `${p.stats.wickets} (${p.stats.economy.toFixed(2)})`
                            : '—'}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num text-[#93C5FD]">
                          {formatCurrency(p.basePriceLakhs)}
                        </td>
                        <td className="py-2 px-2 text-right font-mono-num font-bold text-[#F5C451]">
                          {sold
                            ? formatCurrency(sold.priceLakhs)
                            : isUnsold
                            ? 'UNSOLD'
                            : isLive
                            ? 'ON BLOCK'
                            : '—'}
                        </td>
                        <td className="py-2 px-3 text-right">
                          {f ? (
                            <span
                              className="inline-block px-2 py-0.5 rounded text-[10px] font-extrabold text-white"
                              style={{ backgroundColor: f.primaryColor }}
                            >
                              {f.shortName}
                            </span>
                          ) : (
                            <span className="text-[#64748B]">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 2: MY SQUADS (10-Team Franchise Strip + Role Tabs + Player Cards) */}
        {hubTab === 'squads' && (
          <div className="flex-1 flex flex-col min-h-0">
            <div className="px-3 sm:px-5 py-2 bg-[#08173A] border-b border-[#18336B] flex items-center gap-1.5 overflow-x-auto">
              {TEAM_IDS.map((tid) => {
                const f = FRANCHISES[tid];
                const cnt = getTeamCounts(room.teams[tid]).total;
                const active = tid === selectedTeam;
                return (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => setSelectedTeam(tid)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors cursor-pointer shrink-0 flex items-center gap-1.5 border ${
                      active
                        ? 'bg-[#D4AF37] text-[#061534] border-[#F5C451]'
                        : 'bg-[#0F2659] text-white border-[#234385] hover:bg-[#17367A]'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: f.primaryColor }}
                    />
                    <span>{f.shortName}</span>
                    <span className="font-mono-num text-[10px] opacity-85">({cnt})</span>
                  </button>
                );
              })}
            </div>

            <div className="px-3 sm:px-5 py-2 bg-[#0A1D47] border-b border-[#18336B] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span
                  className="px-2 py-0.5 rounded font-display font-extrabold text-white"
                  style={{ backgroundColor: chosenFranchise.primaryColor }}
                >
                  {chosenFranchise.name}
                </span>
                <span className="font-mono-num text-[#F5C451] font-bold">
                  Purse {formatCurrency(chosenTeamState.purseLakhs)}
                </span>
                <span className="font-mono-num text-[#93C5FD]">
                  Squad {chosenCounts.total}/{MAX_SQUAD_SIZE} · OS {chosenCounts.overseas}/{MAX_OVERSEAS} · RTM{' '}
                  {chosenTeamState.rtmLeft}
                </span>
              </div>

              <div className="flex items-center gap-1 overflow-x-auto">
                {ROLE_FILTERS.map((rf) => (
                  <button
                    key={rf.id}
                    type="button"
                    onClick={() => setRoleFilter(rf.id)}
                    className={`px-2.5 py-1 rounded text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                      roleFilter === rf.id
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-[#0F2659] text-[#CBD5E1] hover:bg-[#17367A]'
                    }`}
                  >
                    {rf.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 sm:p-5 squad-scroll">
              {chosenRoster.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center py-10 text-[#93C5FD]">
                  <Users className="w-9 h-9 mb-2 opacity-60" />
                  <p className="text-sm font-semibold text-white">No players matching this filter yet</p>
                  <p className="text-xs mt-1">
                    Return to the auction floor or switch franchise tabs to inspect another squad.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {chosenRoster.map((entry) => {
                    const p = PLAYER_BY_ID[entry.playerId];
                    if (!p) return null;
                    return (
                      <button
                        key={entry.playerId}
                        type="button"
                        onClick={() => onInspectPlayer(p, selectedTeam, entry.priceLakhs)}
                        className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#0D2457] hover:bg-[#14347A] border border-[#22438A] text-left cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <PlayerPortrait player={p} teamId={selectedTeam} size="sm" />
                          <div className="min-w-0">
                            <p className="font-display text-xs font-extrabold text-white truncate">
                              {p.name}
                            </p>
                            <p className="text-[11px] text-[#93C5FD] truncate">
                              {roleFullLabel(p.role)} · {p.isOverseas ? p.country : 'India'}
                              {entry.isRetained ? ' · Retained' : ''}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-num text-xs font-extrabold text-[#F5C451] shrink-0">
                          {formatCurrency(entry.priceLakhs)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: TEAM WALLET (10-Franchise Remaining Purse, Squad, Overseas, RTM Table) */}
        {hubTab === 'wallet' && (
          <div className="flex-1 overflow-auto p-3 sm:p-5 squad-scroll">
            <div className="flex items-center gap-2 mb-3 text-xs text-[#93C5FD]">
              <Wallet className="w-4 h-4 text-[#F5C451]" />
              <span>Real-time remaining budgets and roster compliance across all 10 franchises</span>
            </div>
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead className="bg-[#0D2457] text-[#93C5FD] uppercase text-[11px] tracking-wider">
                <tr>
                  <th className="py-2.5 px-3">Franchise</th>
                  <th className="py-2.5 px-2">Controller</th>
                  <th className="py-2.5 px-2 text-right">Funds Remaining</th>
                  <th className="py-2.5 px-2 text-right">Overseas</th>
                  <th className="py-2.5 px-2 text-right">Total Players</th>
                  <th className="py-2.5 px-3 text-right">RTM</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#163066]">
                {TEAM_IDS.map((tid) => {
                  const f = FRANCHISES[tid];
                  const state = room.teams[tid];
                  const counts = getTeamCounts(state);
                  const isMine = myTeamId === tid;
                  return (
                    <tr key={tid} className={isMine ? 'bg-[#143375]' : 'hover:bg-[#0E2454]'}>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-2">
                          <span
                            className="w-7 h-7 rounded flex items-center justify-center font-display text-[10px] font-extrabold text-white shrink-0"
                            style={{ backgroundColor: f.primaryColor }}
                          >
                            {f.shortName}
                          </span>
                          <span className="font-semibold text-white">{f.name}</span>
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-[#CBD5E1]">
                        {state.isBot ? 'AI Strategist' : state.ownerName || 'Manager'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num font-extrabold text-[#F5C451]">
                        {formatCurrency(state.purseLakhs)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-[#E2E8F0]">
                        {counts.overseas} / {MAX_OVERSEAS}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono-num text-white font-bold">
                        {counts.total} / {MAX_SQUAD_SIZE}
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono-num text-[#93C5FD]">
                        {!myTeamId && state.isBot ? (
                          <button
                            type="button"
                            onClick={() => {
                              onClaimTeam(tid);
                              onClose();
                            }}
                            className="px-2 py-1 rounded bg-[#D4AF37] text-[#061534] text-[11px] font-bold cursor-pointer"
                          >
                            Take Over
                          </button>
                        ) : (
                          state.rtmLeft
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
