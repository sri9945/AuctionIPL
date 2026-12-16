import { SquadAcquisition } from '../types/auction';

export function formatCurrency(lakhs: number): string {
  if (lakhs <= 0) return '₹0 L';
  if (lakhs >= 100) {
    const crores = lakhs / 100;
    const formatted = Number.isInteger(crores)
      ? crores.toFixed(2)
      : crores.toFixed(2).replace(/0$/, '');
    return `₹${formatted} Cr`;
  }
  return `₹${lakhs} L`;
}

export function getBidIncrementLakhs(currentLakhs: number): number {
  if (currentLakhs < 100) return 5;
  if (currentLakhs < 200) return 10;
  if (currentLakhs < 500) return 20;
  return 25;
}

export function encodeSquadEntry(
  playerId: string,
  priceLakhs: number,
  isRetained: boolean
): string {
  return `${playerId}:${priceLakhs}:${isRetained ? 1 : 0}`;
}

export function decodeSquadEntry(entry: string): SquadAcquisition {
  const [playerId, priceStr, retainedFlag] = entry.split(':');
  return {
    playerId: playerId || '',
    priceLakhs: Number(priceStr) || 0,
    isRetained: retainedFlag === '1',
  };
}

export function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  for (let i = 0; i < 6; i++) {
    result += chars[Math.floor(Math.random() * chars.length)];
  }
  return result;
}

export function countryFlagCode(country: string): string {
  const map: Record<string, string> = {
    India: 'IND',
    Australia: 'AUS',
    England: 'ENG',
    'South Africa': 'RSA',
    'New Zealand': 'NZ',
    'West Indies': 'WI',
    Afghanistan: 'AFG',
    'Sri Lanka': 'SL',
    Bangladesh: 'BAN',
    Ireland: 'IRE',
    Singapore: 'SGP',
  };
  return map[country] || country.slice(0, 3).toUpperCase();
}

export function roleFullLabel(role: 'BAT' | 'BOWL' | 'AR' | 'WK'): string {
  switch (role) {
    case 'BAT':
      return 'Batter';
    case 'BOWL':
      return 'Bowler';
    case 'AR':
      return 'All-Rounder';
    case 'WK':
      return 'Wicketkeeper';
  }
}
