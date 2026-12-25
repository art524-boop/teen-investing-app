// Must match AVATARS in supabase/functions/_shared/common.ts and teen_update_profile (migration 064).
// The pictures are in src/art/animals.ts.
export const ALL_AVATARS = [
  { key: 'koala', label: 'Koala', bg: '#dde9e2' },
  { key: 'kangaroo', label: 'Kangaroo', bg: '#fbe6c8' },
  { key: 'wombat', label: 'Wombat', bg: '#e9e0f2' },
  { key: 'platypus', label: 'Platypus', bg: '#d9eef6' },
  { key: 'echidna', label: 'Echidna', bg: '#e3f1d8' },
  { key: 'quoll', label: 'Quoll', bg: '#d5ede4' },
  { key: 'owl', label: 'Owl', bg: '#f6ebc4' },
  { key: 'cockatoo', label: 'Cockatoo', bg: '#cfe9f7' },
  { key: 'turtle', label: 'Turtle', bg: '#dcf3e4' },
  { key: 'frog', label: 'Tree frog', bg: '#fff0c4' },
  { key: 'dolphin', label: 'Dolphin', bg: '#fde3d8' },
  { key: 'wattle', label: 'Wattle', bg: '#dff0e2' },
  { key: 'fox', label: 'Fox', bg: '#dceee6' },
  { key: 'sunflower', label: 'Sunflower', bg: '#dff0fa' },
] as const

export type AvatarKey = (typeof ALL_AVATARS)[number]['key']
/** Offered today. The fox and the sunflower stay for teens who already have them. */
export const AVATARS = ALL_AVATARS.filter((a) => a.key !== 'fox' && a.key !== 'sunflower')
/** The choices for someone who has `current`: theirs is always among them. */
export const avatarChoices = (current?: string) => (AVATARS.some((a) => a.key === current) ? AVATARS : [...AVATARS, ...ALL_AVATARS.filter((a) => a.key === current)])

export function avatarFor(key: string) {
  return ALL_AVATARS.find((a) => a.key === key) ?? ALL_AVATARS[0]
}

/** Same rule as the server: no all-same-digit PINs or straight runs. */
export function weakPin(pin: string): boolean {
  if (/^(\d)\1{5}$/.test(pin)) return true
  return ['012345', '123456', '234567', '345678', '456789', '987654', '876543', '765432', '654321', '543210'].includes(pin)
}
