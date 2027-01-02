// The website builds its avatar library and accepts choose_avatar ids from this same manifest.
import avatarManifest from '../../data/avatars/manifest.json' with { type: 'json' };

export const AVATARS = (avatarManifest.characters || []).map((c) => ({
  id: c.id,
  name: c.display_name || c.id,
}));

const BY_ID = new Map(AVATARS.map((a) => [a.id, a]));

export function isKnownAvatar(id) {
  return typeof id === 'string' && BY_ID.has(id);
}

export function avatarLabel(id) {
  const a = BY_ID.get(id);
  return a ? a.name + ' (' + a.id + ')' : String(id ?? '');
}
