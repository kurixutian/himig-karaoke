export const USER_IDENTITY_KEY = 'himig_user_profile_v1';
export const ANIMAL_AVATARS = [
  { id: 'cat', emoji: '🐱', label: 'Cat' }, { id: 'dog', emoji: '🐶', label: 'Dog' },
  { id: 'fox', emoji: '🦊', label: 'Fox' }, { id: 'panda', emoji: '🐼', label: 'Panda' },
  { id: 'rabbit', emoji: '🐰', label: 'Rabbit' }, { id: 'bear', emoji: '🐻', label: 'Bear' },
  { id: 'lion', emoji: '🦁', label: 'Lion' }, { id: 'frog', emoji: '🐸', label: 'Frog' },
  { id: 'penguin', emoji: '🐧', label: 'Penguin' }, { id: 'owl', emoji: '🦉', label: 'Owl' },
  { id: 'koala', emoji: '🐨', label: 'Koala' }, { id: 'tiger', emoji: '🐯', label: 'Tiger' },
] as const;
export interface UserIdentity { displayName: string; avatarId: string }
export function loadUserIdentity(): UserIdentity {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(USER_IDENTITY_KEY) || 'null');
    if (value && typeof value === 'object') {
      const v = value as Record<string, unknown>;
      return { displayName: typeof v.displayName === 'string' ? v.displayName.slice(0, 32) : '', avatarId: ANIMAL_AVATARS.some((a) => a.id === v.avatarId) ? String(v.avatarId) : 'cat' };
    }
  } catch { /* recover from malformed local data */ }
  return { displayName: '', avatarId: 'cat' };
}
export function saveUserIdentity(identity: UserIdentity): void {
  try { localStorage.setItem(USER_IDENTITY_KEY, JSON.stringify({ displayName: identity.displayName.slice(0, 32), avatarId: ANIMAL_AVATARS.some((a) => a.id === identity.avatarId) ? identity.avatarId : 'cat' })); } catch { /* private mode or quota */ }
}
