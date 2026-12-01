// Vocabulary shared by the server and the web app. No runtime dependencies.
export const TYPES = {
  dinner: { label: 'Dinner', emoji: '🍝', hour: 19.5 }, drinks: { label: 'Drinks', emoji: '🍸', hour: 19 },
  brunch: { label: 'Brunch', emoji: '🥐', hour: 11 }, coffee: { label: 'Coffee', emoji: '☕', hour: 10 },
  walk: { label: 'Walk', emoji: '🌿', hour: 10 }, picnic: { label: 'Picnic', emoji: '🧺', hour: 13 },
  game: { label: 'Game night', emoji: '🎲', hour: 19 }, house: { label: 'House hangout', emoji: '🛋️', hour: 18 },
} as const
export type EventType = keyof typeof TYPES
export const VIBES = {
  deep: { label: 'Deep conversations', short: 'deep talks', emoji: '🌙' }, fun: { label: 'Fun and light', short: 'fun and light', emoji: '🎈' },
  creative: { label: 'Creative', short: 'creative', emoji: '🎨' }, network: { label: 'Networking-ish', short: 'networking-ish', emoji: '✨' },
  lowkey: { label: 'Low-key', short: 'low-key', emoji: '🕯️' },
} as const
export type Vibe = keyof typeof VIBES
export const SIZES = [4, 6, 8]
export const CIRCLE_IDEAS = ['Work', 'College', 'Gym', 'Creative friends', 'Crypto', 'Neighborhood', 'Travel friends']
export const VIBE_TAGS = ['funny', 'chill', 'ambitious', 'deep thinker', 'sporty', 'creative', 'introvert friendly', 'analytical', 'connector']
export const INTERESTS = ['food', 'travel', 'music', 'books', 'film', 'art', 'fitness', 'tech', 'startups', 'crypto', 'design', 'nature', 'games', 'wellness', 'fashion', 'photography']
export const DIETS = ['vegetarian', 'vegan', 'gluten-free', 'dairy-free', 'nut allergy', 'halal', 'kosher', 'no alcohol']
export const FREE = { weeknight: 'Weeknights', weekday: 'Weekdays', weekendday: 'Weekend days', weekendnight: 'Weekend nights' } as const
export type Slot = keyof typeof FREE
export const DISTANCES = { near: 'Nearby', across: 'Across town', far: 'Out of town' } as const
export const EMOJI = ['❤️', '😂', '🙌', '🔥']
export const CADENCE = { weekly: 'Weekly', biweekly: 'Every two weeks', monthly: 'Monthly' } as const
export const COLORS = ['#6866D6', '#F47435', '#E88BA5', '#E2B65B', '#A78BDB', '#7FA6D9', '#C46A8E', '#EFA37C']
export const TEMPLATES = [
  { id: 'supper', name: 'Supper club', line: 'Long table, shared plates, one good question each.', type: 'dinner', size: 8, vibe: 'deep' },
  { id: 'makers', name: 'Makers’ brunch', line: 'Everyone brings something they’re working on.', type: 'brunch', size: 6, vibe: 'creative' },
  { id: 'walktalk', name: 'Walk and talk', line: 'Two laps of the park. Swap partners halfway.', type: 'walk', size: 4, vibe: 'network' },
  { id: 'salon', name: 'Living room salon', line: 'Sofas, candles, a topic. Phones in the bowl.', type: 'house', size: 6, vibe: 'deep' },
] as const
/** Kinds of places, not real venues. The app links each to a map search. */
export const VENUE_IDEAS: Record<EventType, string[]> = {
  dinner: ['Cosy trattoria with shared plates', 'Mezze restaurant', 'Neighborhood bistro'], drinks: ['Quiet wine bar', 'Cocktail bar with booths', 'Rooftop terrace'],
  brunch: ['Sunny brunch café', 'Bakery with big tables', 'All-day diner'], coffee: ['Roastery café', 'Bookshop café', 'Garden café'],
  walk: ['Riverside path', 'Botanical garden', 'Old town loop'], picnic: ['Big park lawn', 'Lakeside meadow', 'Hilltop viewpoint'],
  game: ['Board game café', 'Bowling alley', 'Pub with a quiz night'], house: ['My place', 'A friend’s terrace', 'Community studio'],
}
export function slotOf(iso: string, tz: string): Slot {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: tz, weekday: 'short', hour: 'numeric', hourCycle: 'h23' }).formatToParts(new Date(iso))
  const day = p.find(x => x.type === 'weekday')!.value, hour = +p.find(x => x.type === 'hour')!.value, night = hour >= 17
  if (day === 'Sat' || (day === 'Sun' && !night) || (day === 'Fri' && night)) return night ? 'weekendnight' : 'weekendday'
  return night ? 'weeknight' : 'weekday'
}
