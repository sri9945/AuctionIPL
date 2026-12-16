import React, { useMemo, useState } from 'react';
import { Award, CheckCircle2, Info, RotateCcw, Trophy } from 'lucide-react';
import trophyGavelImg from '../assets/images/ipl_golden_gavel_trophy_1797398645326.jpg';
import { PLAYER_BY_ID } from '../data/players2025';
import { FRANCHISES } from '../data/teams';
import { AuctionPlayer, AuctionRoomDoc, TeamId } from '../types/auction';
import { evaluateAllSquads, getDecodedSquad } from '../utils/auctionEngine';
import { formatCurrency, roleFullLabel } from '../utils/formatters';
import { PlayerPortrait } from './PlayerPortrait';

interface FinalRatingsViewProps {
  room: AuctionRoomDoc;
  myTeamId: TeamId | '';
  onPlayAgain: () => void;
  onInspectPlayer: (player: AuctionPlayer, teamId?: TeamId, priceLakhs?: number) => void;
}

export const FinalRatingsView: React.FC<FinalRatingsViewProps> = ({
  room,
  myTeamId,
  onPlayAgain,
  onInspectPlayer,
}) => {
  const reports = useMemo(() => evaluateAllSquads(room.teams), [room.teams]);
  const [selectedTeamId, setSelectedTeamId] = useState<TeamId>(
    reports[0]?.teamId || 'CSK'
  );

  const champion = reports[0];
  const championFranchise = FRANCHISES[champion.teamId];
  const selectedReport =
    reports.find((r) => r.teamId === selectedTeamId) || champion;
  const selectedFranchise = FRANCHISES[selectedReport.teamId];
  const selectedTeamState = room.teams[selectedReport.teamId];
  const decodedSquad = getDecodedSquad(selectedTeamState);
  const priceMap = Object.fromEntries(decodedSquad.map((s) => [s.playerId, s.priceLakhs]));

  return (
    <main className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Champion Hero Banner */}
      <section className="bg-white border border-[#DCE5F4] rounded-2xl p-6 sm:p-8 grid md:grid-cols-12 gap-6 items-center shadow-xs">
        <div className="md:col-span-8 space-y-3">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#B45309]">
            <Trophy className="w-4 h-4 text-[#C89B3C]" />
            <span>2025 IPL Mega Auction Verdict</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#0B1D3A] text-balance">
            #1 Rated Squad: {championFranchise.name} ({champion.overallScore.toFixed(1)} / 10)
          </h1>
          <p className="text-sm text-[#475569] leading-relaxed max-w-2xl">
            Every franchise has been graded on a 1.0 to 10.0 championship scale evaluating Best XI batting firepower, pace & spin variety, all-rounder balance, overseas cap compliance, and purse efficiency.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onPlayAgain}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0B3B8C] text-white text-sm font-semibold rounded-xl hover:bg-[#092E6E] transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 text-[#F5C451]" />
              <span>Start New Auction</span>
            </button>
            <span className="text-xs font-medium text-[#475569]">
              Grade: <strong className="text-[#0B1D3A]">{champion.gradeLabel}</strong> · Purse Left:{' '}
              <strong className="font-mono-num text-[#0B3B8C]">
                {formatCurrency(room.teams[champion.teamId].purseLakhs)}
              </strong>
            </span>
          </div>
        </div>

        <div className="md:col-span-4 flex justify-center">
          <div className="w-48 h-48 rounded-2xl overflow-hidden border border-[#DCE5F4]">
            <img
              src={trophyGavelImg}
              alt="Championship IPL Auction Trophy and Gavel"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* Leaderboard + Detailed Best XI Inspector */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left 5 Columns: 1-10 Standings */}
        <section className="lg:col-span-5 bg-white border border-[#DCE5F4] rounded-2xl p-5 shadow-xs">
          <h2 className="font-display text-lg font-bold text-[#0B1D3A] mb-3">
            Final Franchise Ratings (1–10)
          </h2>

          <div className="divide-y divide-[#E6EDF8]">
            {reports.map((rep, idx) => {
              const f = FRANCHISES[rep.teamId];
              const state = room.teams[rep.teamId];
              const isSelected = selectedTeamId === rep.teamId;
              const isMine = myTeamId === rep.teamId;

              return (
                <button
                  key={rep.teamId}
                  type="button"
                  onClick={() => setSelectedTeamId(rep.teamId)}
                  className={`w-full py-3 px-3 rounded-xl text-left flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#EFF6FF]' : 'hover:bg-[#F8FAFD]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="font-mono-num text-xs font-bold text-[#64748B] w-5">
                      #{idx + 1}
                    </span>
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-white font-display font-bold text-xs shrink-0"
                      style={{ backgroundColor: f.primaryColor }}
                    >
                      {f.shortName}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#0B1D3A] truncate">
                        {f.name}
                        {isMine ? ' · You' : ''}
                      </p>
                      <p className="text-[11px] text-[#64748B] truncate">
                        {rep.gradeLabel} · {state.squad.length} players
                      </p>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <p className="font-mono-num text-lg font-extrabold text-[#0B3B8C]">
                      {rep.overallScore.toFixed(1)}
                    </p>
                    <p className="text-[10px] text-[#64748B]">/ 10.0</p>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right 7 Columns: Selected Team Breakdown & Best XI */}
        <section className="lg:col-span-7 bg-white border border-[#DCE5F4] rounded-2xl p-6 shadow-xs space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#E6EDF8]">
            <div className="flex items-center gap-3">
              <span
                className="w-11 h-11 rounded-xl flex items-center justify-center text-white font-display font-bold text-sm"
                style={{ backgroundColor: selectedFranchise.primaryColor }}
              >
                {selectedFranchise.shortName}
              </span>
              <div>
                <h2 className="font-display text-xl font-bold text-[#0B1D3A]">
                  {selectedFranchise.name}
                </h2>
                <p className="text-xs text-[#475569]">
                  {selectedTeamState.isBot ? 'AI Bot Franchise' : `Managed by ${selectedTeamState.ownerName}`} ·{' '}
                  {selectedReport.gradeLabel}
                </p>
              </div>
            </div>

            <div className="text-right">
              <p className="text-xs font-semibold text-[#64748B]">Overall Squad Score</p>
              <p className="font-mono-num text-3xl font-extrabold text-[#0B3B8C]">
                {selectedReport.overallScore.toFixed(1)}{' '}
                <span className="text-sm font-medium text-[#64748B]">/ 10</span>
              </p>
            </div>
          </div>

          {/* 4 Sub-Score Pillars */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: 'Batting', val: selectedReport.battingScore },
              { label: 'Bowling', val: selectedReport.bowlingScore },
              { label: 'Balance', val: selectedReport.balanceScore },
              { label: 'Value', val: selectedReport.valueScore },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-[#F8FAFD] border border-[#E2E8F0] rounded-xl p-3.5"
              >
                <p className="text-xs text-[#64748B]">{item.label}</p>
                <p className="mt-0.5 font-mono-num text-xl font-bold text-[#0B1D3A]">
                  {item.val.toFixed(1)}
                </p>
              </div>
            ))}
          </div>

          {/* Strengths & Gaps */}
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <div className="bg-[#ECFDF5] border border-[#A7F3D0] rounded-xl p-4">
              <p className="font-bold text-[#065F46] mb-1.5 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>Key Strengths</span>
              </p>
              {selectedReport.strengths.length > 0 ? (
                <ul className="space-y-1 text-[#065F46]">
                  {selectedReport.strengths.map((s) => (
                    <li key={s}>• {s}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[#065F46]">Solid core foundation</p>
              )}
            </div>

            <div className="bg-[#FFFBEB] border border-[#FDE68A] rounded-xl p-4">
              <p className="font-bold text-[#92400E] mb-1.5 flex items-center gap-1.5">
                <Award className="w-4 h-4" />
                <span>Tactical Notes</span>
              </p>
              {[...selectedReport.complianceNotes, ...selectedReport.gaps].length > 0 ? (
                <ul className="space-y-1 text-[#92400E]">
                  {[...selectedReport.complianceNotes, ...selectedReport.gaps].map((g) => (
                    <li key={g}>• {g}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[#92400E]">Zero structural gaps detected across XI.</p>
              )}
            </div>
          </div>

          {/* Best Playing XI + Impact Sub */}
          <div>
            <h3 className="font-display text-base font-bold text-[#0B1D3A] mb-3">
              Projected Best Playing XI & Impact Player
            </h3>
            <div className="grid sm:grid-cols-2 gap-2.5">
              {selectedReport.bestXIIds.map((pid, idx) => {
                const p = PLAYER_BY_ID[pid];
                if (!p) return null;
                return (
                  <div
                    key={pid}
                    className="p-2.5 border border-[#E2E8F0] rounded-xl flex items-center justify-between gap-2"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono-num text-xs font-bold text-[#64748B] w-5">
                        {idx + 1}.
                      </span>
                      <PlayerPortrait player={p} teamId={selectedReport.teamId} size="sm" />
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#0B1D3A] truncate">
                          {p.name}
                        </p>
                        <p className="text-[11px] text-[#475569] truncate">
                          {roleFullLabel(p.role)}
                          {p.isOverseas ? ' · OS' : ''} ·{' '}
                          <span className="font-mono-num">
                            {formatCurrency(priceMap[pid] || 0)}
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onInspectPlayer(p, selectedReport.teamId, priceMap[pid])
                      }
                      aria-label={`Inspect ${p.name}`}
                      className="p-1.5 text-[#475569] hover:text-[#0B3B8C] cursor-pointer"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                );
              })}

              {selectedReport.impactSubId && PLAYER_BY_ID[selectedReport.impactSubId] && (
                <div className="p-2.5 border border-[#C89B3C] bg-[#FFFBEB] rounded-xl flex items-center justify-between gap-2">
                  {(() => {
                    const p = PLAYER_BY_ID[selectedReport.impactSubId!];
                    return (
                      <>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-mono-num text-[10px] font-bold text-[#92400E] w-5">
                            IMP
                          </span>
                          <PlayerPortrait
                            player={p}
                            teamId={selectedReport.teamId}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[#0B1D3A] truncate">
                              {p.name}
                            </p>
                            <p className="text-[11px] text-[#92400E] truncate">
                              Impact Sub · {roleFullLabel(p.role)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onInspectPlayer(p, selectedReport.teamId, priceMap[p.id])
                          }
                          aria-label={`Inspect ${p.name}`}
                          className="p-1.5 text-[#92400E] hover:text-[#0B3B8C] cursor-pointer"
                        >
                          <Info className="w-4 h-4" />
                        </button>
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
};
