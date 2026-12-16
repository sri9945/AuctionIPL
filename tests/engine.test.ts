import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAYERS_2025, PLAYER_BY_ID } from '../src/data/players2025';
import {
  FRESH_MEGA_PURSE_LAKHS,
  MAX_OVERSEAS,
  MAX_SQUAD_SIZE,
  SET_METADATA,
  TEAM_IDS,
} from '../src/data/teams';
import {
  buildAuctionQueue,
  canTeamBid,
  computePlayerMarketValueLakhs,
  createInitialTeams,
  evaluateAllSquads,
  getNextBidLakhs,
  getTeamCounts,
  pickBotBid,
} from '../src/utils/auctionEngine';
import {
  computeNextLotState,
  finishAndAutoFillRoom,
  resolveLotOutcome,
  resolveRtmDecision,
  stepHostBotAction,
} from '../src/services/hostAuctionLoop';
import { AuctionRoomDoc } from '../src/types/auction';
import { formatCurrency, getBidIncrementLakhs } from '../src/utils/formatters';
import { getPlayerInitials, getPlayerPhotoUrl } from '../src/utils/photoResolver';

function makeSimRoom(
  setupMode: 'fresh' | 'retention_rtm' = 'fresh',
  auctionStyle: 'standard' | 'accelerated' = 'standard'
): AuctionRoomDoc {
  const queueSeed = 424242;
  const queue = buildAuctionQueue(setupMode, queueSeed);
  const first = queue[0];
  return {
    roomCode: 'SIM001',
    createdByUid: 'bot-host',
    hostUid: 'bot-host',
    mode: 'solo',
    auctionStyle,
    setupMode,
    status: 'live',
    phase: 'bidding',
    timerSeconds: auctionStyle === 'accelerated' ? 9 : 16,
    timerEndsAtMs: Date.now() + 12000,
    queueSeed,
    queueIndex: 0,
    currentPlayerId: first.id,
    currentSetCode: first.setCode,
    currentBidLakhs: first.basePriceLakhs,
    highestBidderTeamId: '',
    highestBidderUid: '',
    bidSeq: 0,
    rtmCandidateTeamId: '',
    rtmOriginalBidLakhs: 0,
    rtmMatched: false,
    acceleratedUnlocked: auctionStyle === 'accelerated',
    passedTeamIds: [],
    unsoldIds: [],
    teams: createInitialTeams(setupMode),
  };
}

test('1. Dataset integrity: 2025 players, role sets, career stats & verified photo mapping', () => {
  assert.ok(PLAYERS_2025.length >= 120, `Expected >=120 players, got ${PLAYERS_2025.length}`);
  const seenIds = new Set<string>();
  const setCodesSeen = new Set<string>();
  let photoCount = 0;

  for (const p of PLAYERS_2025) {
    assert.ok(!seenIds.has(p.id), `Duplicate player id ${p.id}`);
    seenIds.add(p.id);
    assert.ok(SET_METADATA[p.setCode], `Unknown set code ${p.setCode} on ${p.name}`);
    setCodesSeen.add(p.setCode);
    assert.ok(p.basePriceLakhs >= 30 && p.basePriceLakhs <= 200, `Bad base price on ${p.name}`);
    assert.ok(p.stats.matches > 0, `Missing matches on ${p.name}`);
    const url = getPlayerPhotoUrl(p.id);
    if (url) {
      assert.ok(url.startsWith('https://'), `Invalid photo URL for ${p.name}`);
      photoCount++;
    }
    assert.ok(getPlayerInitials(p.name).length >= 2, `Missing initials fallback for ${p.name}`);
  }

  assert.ok(photoCount >= 75, `Expected >=75 verified Wikimedia portraits, got ${photoCount}`);
  for (const sc of ['M1', 'M2', 'BA1', 'AL1', 'WK1', 'FA1', 'SP1', 'UNC']) {
    assert.ok(setCodesSeen.has(sc), `Missing role set ${sc}`);
  }
});

test('2. Clean Fresh Mega Auction initializes 10 empty teams at ₹120 Cr with zero presets', () => {
  const freshTeams = createInitialTeams('fresh');
  assert.equal(Object.keys(freshTeams).length, 10);
  for (const tid of TEAM_IDS) {
    const t = freshTeams[tid];
    assert.equal(t.purseLakhs, FRESH_MEGA_PURSE_LAKHS);
    assert.equal(t.squad.length, 0);
    assert.equal(t.rtmLeft, 0);
    assert.equal(t.isBot, true);
  }
});

test('3. Official IPL increment progression & currency formatting', () => {
  assert.equal(getBidIncrementLakhs(30), 5);
  assert.equal(getBidIncrementLakhs(95), 5);
  assert.equal(getBidIncrementLakhs(100), 10);
  assert.equal(getBidIncrementLakhs(190), 10);
  assert.equal(getBidIncrementLakhs(200), 20);
  assert.equal(getBidIncrementLakhs(480), 20);
  assert.equal(getBidIncrementLakhs(500), 25);
  assert.equal(getBidIncrementLakhs(1800), 25);

  assert.equal(formatCurrency(30), '₹30 L');
  assert.equal(formatCurrency(100), '₹1.00 Cr');
  assert.equal(formatCurrency(1525), '₹15.25 Cr');
});

test('4. Value-based realistic valuation prevents absurd bidding & differentiates marquee vs uncapped', () => {
  const pant = PLAYERS_2025.find((p) => p.name.includes('Rishabh Pant'));
  const uncapped = PLAYERS_2025.find((p) => p.setCode === 'UNC' && p.basePriceLakhs <= 50);
  assert.ok(pant, 'Expected Rishabh Pant in 2025 pool');
  assert.ok(uncapped, 'Expected uncapped player in UNC');

  const pantVal = computePlayerMarketValueLakhs(pant);
  const uncappedVal = computePlayerMarketValueLakhs(uncapped);

  assert.ok(
    pantVal >= 1400 && pantVal <= 2650,
    `Expected marquee Pant market value ₹14–26.5 Cr, got ${formatCurrency(pantVal)}`
  );
  assert.ok(
    uncappedVal <= 500,
    `Expected uncapped player market value <= ₹5 Cr, got ${formatCurrency(uncappedVal)}`
  );
  assert.ok(pantVal > uncappedVal * 3, 'Marquee star valuation must exceed uncapped player significantly');
});

test('5. Bot restraint: bots stop before insane prices and obey purse & overseas limits', () => {
  const room = makeSimRoom('fresh');
  const pant = PLAYERS_2025.find((p) => p.name.includes('Rishabh Pant'))!;
  room.currentPlayerId = pant.id;
  room.currentBidLakhs = 2600; // ₹26 Cr — past realistic bot ceiling (2350)
  room.highestBidderTeamId = 'MI';

  const bidAboveCeiling = pickBotBid(room, pant);
  assert.equal(bidAboveCeiling, null, 'Bots must not keep bidding past practical ceiling');

  // Overseas cap test: fill 8 overseas slots and verify bot cannot bid on 9th overseas
  const osPlayer = PLAYERS_2025.find((p) => p.isOverseas)!;
  const overseasPool = PLAYERS_2025.filter((p) => p.isOverseas).slice(0, MAX_OVERSEAS);
  room.teams.CSK.squad = overseasPool.map((p) => `${p.id}:200:0`);
  room.teams.CSK.purseLakhs = 9000;
  assert.equal(canTeamBid(room.teams.CSK, osPlayer, 200), false, 'Cannot exceed 8 overseas players');
});

test('6. Full 45-lot realistic multi-bot simulation + auto-fill + 1-to-10 squad ratings', () => {
  let room = makeSimRoom('retention_rtm', 'standard');
  let maxSalePrice = 0;
  let soldCount = 0;

  for (let lot = 0; lot < 45 && room.status === 'live'; lot++) {
    const player = PLAYER_BY_ID[room.currentPlayerId];
    assert.ok(player, `Missing player for lot ${lot}`);

    for (let step = 0; step < 50; step++) {
      const bidPatch = stepHostBotAction(room);
      if (!bidPatch) break;
      room = { ...room, ...bidPatch };
      if (room.highestBidderTeamId) {
        assert.ok(room.currentBidLakhs <= 2800, `Bot bid went unrealistic: ${room.currentBidLakhs}`);
      }
    }

    const outcome = resolveLotOutcome(room, player);
    room = { ...room, ...outcome };

    if (room.phase === 'rtm_pending') {
      const rtmPatch = stepHostBotAction(room);
      if (rtmPatch) {
        room = { ...room, ...rtmPatch };
      } else {
        room = { ...room, ...resolveRtmDecision(room, player, false) };
      }
    }

    if (room.phase === 'sold_banner') {
      soldCount++;
      if (room.currentBidLakhs > maxSalePrice) maxSalePrice = room.currentBidLakhs;
    }

    const nextPatch = computeNextLotState(
      room,
      room.phase === 'unsold_banner' ? player.id : undefined
    );
    room = { ...room, ...nextPatch };
  }

  assert.ok(soldCount >= 20, `Expected healthy activity (>=20 sold in 45 lots), got ${soldCount}`);
  assert.ok(
    maxSalePrice <= 2800,
    `Expected realistic max sale price <= ₹28 Cr, got ${formatCurrency(maxSalePrice)}`
  );

  // Fast-forward finish & verify 1-to-10 squad rating engine
  const finalPatch = finishAndAutoFillRoom(room);
  room = { ...room, ...finalPatch };
  assert.equal(room.status, 'completed');

  for (const tid of TEAM_IDS) {
    const t = room.teams[tid];
    const counts = getTeamCounts(t);
    assert.ok(t.purseLakhs >= 0, `${tid} negative purse ${t.purseLakhs}`);
    assert.ok(
      counts.total >= 11 && counts.total <= MAX_SQUAD_SIZE,
      `${tid} playable squad size out of range: ${counts.total}`
    );
    assert.ok(counts.overseas <= MAX_OVERSEAS, `${tid} overseas ${counts.overseas} > 8`);
  }

  const ratings = evaluateAllSquads(room.teams);
  assert.equal(ratings.length, 10);
  for (const r of ratings) {
    assert.ok(
      r.overallScore >= 1 && r.overallScore <= 10,
      `${r.teamId} score ${r.overallScore} out of [1,10]`
    );
    assert.ok(r.battingScore >= 1 && r.battingScore <= 10);
    assert.ok(r.bowlingScore >= 1 && r.bowlingScore <= 10);
    assert.ok(r.balanceScore >= 1 && r.balanceScore <= 10);
    assert.ok(r.gradeLabel.length > 3);
  }
});

test('7. Multi-player room next-bid increment never double-counts base price', () => {
  const room = makeSimRoom('fresh');
  const firstPlayer = PLAYER_BY_ID[room.currentPlayerId];
  assert.equal(room.highestBidderTeamId, '');
  assert.equal(getNextBidLakhs(room, firstPlayer), firstPlayer.basePriceLakhs);

  room.highestBidderTeamId = 'RCB';
  room.currentBidLakhs = firstPlayer.basePriceLakhs;
  const expectedSecond =
    firstPlayer.basePriceLakhs + getBidIncrementLakhs(firstPlayer.basePriceLakhs);
  assert.equal(getNextBidLakhs(room, firstPlayer), expectedSecond);
});
