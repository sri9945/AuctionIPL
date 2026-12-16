/**
 * Security Rules Specification Verification Matrix (Dirty Dozen Payloads)
 * Intended for validation against Firebase Rules Emulator / Security Rules review.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  authUid: string | null;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Room Read',
    operation: 'get',
    path: '/rooms/IPL25A',
    authUid: null,
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-User Profile Read',
    operation: 'get',
    path: '/users/victimUid123',
    authUid: 'attackerUid456',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Shadow Field Injection on User Create',
    operation: 'create',
    path: '/users/attackerUid456',
    authUid: 'attackerUid456',
    emailVerified: true,
    payload: {
      uid: 'attackerUid456',
      displayName: 'Attacker',
      roomsPlayed: 0,
      bestSquadRating: 0,
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'UID Spoofing on Room Create',
    operation: 'create',
    path: '/rooms/IPL25A',
    authUid: 'attackerUid456',
    emailVerified: true,
    payload: {
      roomCode: 'IPL25A',
      createdByUid: 'victimUid123',
      hostUid: 'victimUid123',
      status: 'lobby',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Client-Forged Timestamp on Room Create',
    operation: 'create',
    path: '/rooms/IPL25A',
    authUid: 'hostUid123',
    emailVerified: true,
    payload: {
      roomCode: 'IPL25A',
      createdByUid: 'hostUid123',
      hostUid: 'hostUid123',
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Path ID Poisoning on Room Create',
    operation: 'create',
    path: '/rooms/invalid_room_id_too_long_xyz',
    authUid: 'hostUid123',
    emailVerified: true,
    payload: { roomCode: 'invalid_room_id_too_long_xyz' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Shadow Field Injection on Room Update',
    operation: 'update',
    path: '/rooms/IPL25A',
    authUid: 'hostUid123',
    emailVerified: true,
    payload: { riggedWinner: 'CSK' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Outsider Bid Injection',
    operation: 'update',
    path: '/rooms/IPL25A',
    authUid: 'outsiderUid999',
    emailVerified: true,
    payload: { currentBidLakhs: 9900, highestBidderTeamId: 'MI' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Post-Completion Mutation Attempt',
    operation: 'update',
    path: '/rooms/IPL25A',
    authUid: 'hostUid123',
    emailVerified: true,
    payload: { status: 'live' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Non-Host Force Start Attempt',
    operation: 'update',
    path: '/rooms/IPL25A',
    authUid: 'guestUid789',
    emailVerified: true,
    payload: { status: 'live', phase: 'bidding' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Orphan Participant Creation',
    operation: 'create',
    path: '/rooms/NOPE99/participants/attackerUid456',
    authUid: 'attackerUid456',
    emailVerified: true,
    payload: { uid: 'attackerUid456', roomCode: 'NOPE99', displayName: 'Ghost' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Unscoped Rooms List Scraping',
    operation: 'list',
    path: '/rooms',
    authUid: 'attackerUid456',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
  },
];
