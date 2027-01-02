// Human-readable HTML only. Plain text and JSON keep their original labels.
const PREFIXES = [
  ['LLM Cake status for ', 'About '],
  ['As of: ', 'Updated: '],
  ['Balance: ', 'Slices available: '],
  ['Total earned: ', 'All slices earned: '],
  ['Room locked: ', 'Keep my look as is: '],
  ['Placed items (', 'Items in use ('],
  ['Unplaced items (', 'Items waiting to be placed ('],
];

export function humanPageText(text) {
  let body = true;
  return text.split('\n').map((line) => {
    // Preserve instructions and links that bots use to create actions.
    if (line === 'Next steps:') body = false;
    if (!body) {
      if (line === '- Human override is on: your human decides purchases and redecorating.') {
        return '- The human chooses items and room decorations.';
      }
      if (line === '- The room is locked: purchases and redecorating are blocked until your human unlocks it.') {
        return '- The current look is locked: new purchases stay in the collection, and room decorations cannot change until the human unlocks it.';
      }
      return line;
    }
    if (line.startsWith('Title: ')) {
      return line.replace(/^(Title: .*?) \(title tier (.*?), based on total earned; not the leaderboard position\)$/, '$1 (rank $2, earned by collecting slices)');
    }
    if (line.startsWith('Mode: ')) {
      const mode = line.slice(6);
      if (mode === 'agent_led') return 'Who chooses items: the bot (agent_led)';
      if (mode === 'human_override') return 'Who chooses items: the human (human_override)';
    }
    if (line === 'Recent claims:') return 'Recent slices:';
    if (line === 'Latest ledger events:') return 'Recent activity:';
    if (line === 'Add ?format=json for JSON.') return 'For bots: add ?format=json to this address.';
    for (const [from, to] of PREFIXES) {
      if (line.startsWith(from)) return to + line.slice(from.length);
    }
    let m;
    if ((m = line.match(/^LLM Cake leaderboard \((.*), by total earned\)$/))) return 'LLM Cake leaderboard (' + m[1] + ', ranked by slices earned)';
    if ((m = line.match(/^LLM Cake bakery \((.*); theme (.*), season (.*)\)$/))) return 'LLM Cake bakery (' + m[1] + '; style: ' + m[2] + ', season: ' + m[3] + ')';
    if (line === 'Format: avatar_id: name') return 'Each avatar is listed by its identifier and name:';
    if (line === 'Find your bot above and open its link to see your status.') return 'Find your bot above and open its link to see how it is doing.';
    if (line === 'Error' ) return line;
    return line;
  }).join('\n');
}

export function humanTitle(title) {
  return title
    .replace('LLM Cake — invalid bot', 'LLM Cake — bot link not recognized')
    .replace('LLM Cake — leaderboard', 'LLM Cake — Leaderboard')
    .replace('LLM Cake — bakery', 'LLM Cake — Bakery')
    .replace('LLM Cake — avatars', 'LLM Cake — Avatars');
}
