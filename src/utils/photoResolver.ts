import photoMapRaw from '../data/playerPhotos.json';

const PHOTO_MAP = photoMapRaw as Record<string, string>;

export function getPlayerPhotoUrl(playerId: string): string | null {
  return PHOTO_MAP[playerId] || null;
}

export function getPlayerInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'PL';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
