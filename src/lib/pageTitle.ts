const TITLES: [RegExp, string][] = [
  [/^\/dashboard\/?$/, 'Dashboard'],
  [/^\/match\//, 'Match found'],
  [/^\/debate\//, 'Debate'],
  [/^\/judgment\//, 'Judgment'],
  [/^\/custom-game\//, 'Invite'],
  [/^\/reset-password\/?$/, 'Password'],
  [/^\/leaderboard\/?$/, 'Leaderboard'],
  [/^\/history\/?$/, 'History'],
  [/^\/account\/?$/, 'Account'],
  [/^\/terms\/?$/, 'Terms of Service'],
  [/^\/privacy\/?$/, 'Privacy Policy'],
];

/** The browser tab's title for a path: "Dialectic" on the homepage, "<Screen> · Dialectic" elsewhere. */
export function titleFor(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'Dialectic';
  const hit = TITLES.find(([re]) => re.test(pathname));
  return `${hit ? hit[1] : 'Not found'} · Dialectic`;
}
