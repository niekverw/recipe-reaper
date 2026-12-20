import { randomBytes, randomInt } from 'crypto'

export const USERNAME_MIN_LENGTH = 3
export const USERNAME_MAX_LENGTH = 24
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9_.-]*[a-z0-9]$/

export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'admin', 'administrator', 'support', 'reaper', 'recipereaper', 'api', 'root', 'system',
  'moderator', 'mod', 'staff', 'help', 'official', 'security', 'abuse', 'postmaster',
  'webmaster', 'null', 'undefined', 'anonymous', 'everyone', 'me', 'self'
])

export const ADJECTIVES = [
  'grim', 'haunted', 'cursed', 'undead', 'ghostly', 'wicked', 'doomed', 'spectral', 'eerie', 'macabre',
  'gloomy', 'ghastly', 'sinister', 'spooky', 'creepy', 'dreadful', 'morbid', 'shadowy', 'hollow', 'wretched',
  'bony', 'cryptic', 'dire', 'fiendish', 'ghoulish', 'grisly', 'hexed', 'moldy', 'midnight', 'pale',
  'restless', 'rotten', 'scary', 'shrouded', 'silent', 'sour', 'spicy', 'twisted', 'unholy', 'vengeful'
]

export const NOUNS = [
  'reaper', 'wraith', 'phantom', 'specter', 'ghoul', 'lich', 'banshee', 'ghost', 'shade', 'spirit',
  'zombie', 'skeleton', 'vampire', 'revenant', 'poltergeist', 'goblin', 'gremlin', 'warlock', 'witch', 'crypt'
]

export const FOODS = [
  'garlic', 'ramen', 'gnocchi', 'taco', 'pesto', 'croissant', 'dumpling', 'wasabi', 'basil', 'pepper',
  'onion', 'tomato', 'potato', 'carrot', 'pumpkin', 'beet', 'cabbage', 'kale', 'leek', 'radish',
  'turnip', 'mushroom', 'olive', 'pickle', 'chili', 'ginger', 'turmeric', 'saffron', 'thyme', 'sage',
  'rosemary', 'oregano', 'parsley', 'cilantro', 'mint', 'dill', 'paprika', 'cumin', 'curry', 'miso',
  'tofu', 'tempeh', 'noodle', 'pasta', 'lasagna', 'ravioli', 'risotto', 'paella', 'burrito', 'nacho',
  'salsa', 'guacamole', 'hummus', 'falafel', 'kebab', 'pita', 'bagel', 'pretzel', 'waffle', 'pancake',
  'crepe', 'muffin', 'brownie', 'cookie', 'cupcake', 'donut', 'eclair', 'macaron', 'tiramisu', 'custard',
  'pudding', 'sorbet', 'fudge', 'toffee', 'caramel', 'cocoa', 'espresso', 'matcha', 'cider', 'bacon',
  'sausage', 'meatball', 'brisket', 'ribs', 'steak', 'chicken', 'turkey', 'salmon', 'tuna', 'shrimp',
  'oyster', 'lobster', 'crab', 'sushi', 'bao', 'kimchi', 'pho', 'laksa', 'samosa', 'pierogi',
  'schnitzel', 'goulash', 'stew', 'soup', 'chowder', 'gumbo', 'quiche', 'frittata', 'omelet', 'toast',
  'sourdough', 'focaccia', 'brioche', 'baguette', 'cheddar', 'brie', 'feta', 'gouda', 'ricotta', 'yogurt',
  'butter', 'honey', 'maple', 'cinnamon', 'nutmeg', 'vanilla', 'almond', 'walnut', 'pecan', 'peanut',
  'mango', 'lemon', 'lime', 'cherry', 'plum', 'fig', 'quince', 'rhubarb', 'zucchini', 'eggplant'
]

function pick<T>(list: readonly T[]): T {
  return list[randomInt(list.length)]
}

/** Pick a word from `list`, preferring one that starts with `letter` about half the time. */
function pickAlliterative(list: readonly string[], letter: string): string {
  if (randomInt(2) === 0) {
    const matches = list.filter(w => w.startsWith(letter))
    if (matches.length > 0) return pick(matches)
  }
  return pick(list)
}

/** Two-word-ish reaper-themed handle, e.g. grim-garlic or garlic-ghoul. No digits. */
export function generateUsername(): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const roll = randomInt(100)
    let candidate: string
    if (roll < 70) {
      const adjective = pick(ADJECTIVES)
      candidate = `${adjective}-${pickAlliterative(FOODS, adjective[0])}`
    } else if (roll < 95) {
      const food = pick(FOODS)
      candidate = `${food}-${pickAlliterative(NOUNS, food[0])}`
    } else {
      candidate = `reaper-of-${pick(FOODS)}`
    }
    if (validateUsernameFormat(candidate) === null) return candidate
  }
  return generateFallbackUsername()
}

/** Three-word handle (e.g. grim-garlic-ghoul) for when two-word names keep colliding. No digits. */
export function generateThreeWordUsername(): string {
  for (let attempt = 0; attempt < 50; attempt++) {
    const adjective = pick(ADJECTIVES)
    const candidate = `${adjective}-${pickAlliterative(FOODS, adjective[0])}-${pick(NOUNS)}`
    if (validateUsernameFormat(candidate) === null) return candidate
  }
  return generateFallbackUsername()
}

/** Callers retry collisions: TWO_WORD_ATTEMPTS two-word names, THREE_WORD_ATTEMPTS three-word names, then the hex fallback. */
export const TWO_WORD_ATTEMPTS = 30
export const THREE_WORD_ATTEMPTS = 20

/** Collision-proof-ish handle (32 random bits) used when themed names keep colliding. */
export function generateFallbackUsername(): string {
  return `ghoul-${randomBytes(4).toString('hex')}`
}

export function normalizeUsername(input: string): string {
  return input.trim().toLowerCase()
}

/** Returns a user-facing reason if the (already normalized) name is not allowed, else null. */
export function validateUsernameFormat(username: unknown): string | null {
  if (typeof username !== 'string') return 'Username is required'
  if (username.length < USERNAME_MIN_LENGTH) return `Username must be at least ${USERNAME_MIN_LENGTH} characters`
  if (username.length > USERNAME_MAX_LENGTH) return `Username must be at most ${USERNAME_MAX_LENGTH} characters`
  if (!USERNAME_PATTERN.test(username)) {
    return 'Use only lowercase letters, numbers, dots, dashes and underscores, starting and ending with a letter or number'
  }
  if (RESERVED_USERNAMES.has(username)) return 'That username is reserved'
  return null
}
