/** Keep ratings, Combo requirements and character restrictions out of the picker. */
const UVS_KEYWORD_ABILITIES = [
  "Breaker",
  "Combo",
  "Deflect",
  "Desperation",
  "EX",
  "Echo",
  "Elusive",
  "Flash",
  "Frenzy",
  "Gauge",
  "Multiple",
  "Only",
  "Powerful",
  "Quest",
  "Reversal",
  "Safe",
  "Shift",
  "Stun",
  "Tension",
  "Terrain",
  "Throw",
  "Unique",
] as const;

export const UVS_KEYWORD_TRAITS = [
  "Ally",
  "Armor",
  "Charge",
  "Diplomacy",
  "Doopler",
  "Fury",
  "Item",
  "Kick",
  "Party",
  "Pizza",
  "Psycho",
  "Punch",
  "Ranged",
  "Scheme",
  "Shadow",
  "Ship",
  "Slam",
  "Spell",
  "Stance",
  "Taunt",
  "Tech",
  "Titan",
  "Vestige",
  "Weapon",
  "XP",
] as const;

export const UVS_CHARACTER_TRAITS = [
  "1-A",
  "1-B",
  "Assassin",
  "Bells Hells",
  "Big 3",
  "Brawler",
  "Brute",
  "Champion",
  "Crown Keepers",
  "E-Rank",
  "Ensign",
  "Entertainer",
  "Garrison",
  "Giant",
  "Healer",
  "Hunter",
  "Inventor",
  "Lurkers",
  "Mage",
  "Mighty Nein",
  "Military Police Brigade",
  "Monster",
  "Mutant",
  "My Hero Academia: League of Villains",
  "Nomu",
  "Occultist",
  "Pactbound",
  "Pirate",
  "Pro Hero",
  "Samurai",
  "Scout",
  "Shie Hassaikai",
  "Shiketsu",
  "Spy",
  "Student",
  "Survey Corps",
  "Teacher",
  "Team Masho",
  "Team Rokuyokai",
  "Team Toguro",
  "Team Urameshi",
  "Team Uraotogi",
  "Thief",
  "Titan",
  "Vampire",
  "Villain",
  "Vox Machina",
  "Warden",
  "Warrior",
] as const;

// Titan is both a card trait and a character trait.
export const UVS_KEYWORD_LIST = Array.from(
  new Set([...UVS_KEYWORD_ABILITIES, ...UVS_KEYWORD_TRAITS, ...UVS_CHARACTER_TRAITS]),
).sort((a, b) => a.localeCompare(b, "en"));

export type UvsKeyword = (typeof UVS_KEYWORD_LIST)[number];

export function uvsKeywordName(raw: string): string {
  const token = raw.trim();
  if (token.startsWith("Combo (")) return "Combo";
  if (token.endsWith(" Only")) return "Only";
  if (token === "E Rank") return "E-Rank";
  if (token === "Bell's Hells") return "Bells Hells";
  if (token === "Team Rokuyukai") return "Team Rokuyokai";
  // "Deadlock Stun: 2" and "Stun 2" share a filter. "Big 3" is a complete trait.
  const ability = token.match(
    /(?:^| )(Breaker|Deflect|Desperation|Echo|EX|Gauge|Multiple|Powerful|Quest|Reversal|Stun)(?:[:\s]+(?:\d+|X))?$/i
  );
  return ability?.[1] ?? token;
}
