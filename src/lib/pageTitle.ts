const TITLES: [RegExp, string][] = [
  // The last three are old addresses that redirect to the dashboard. Routes ignore case, so titles do too.
  [/^\/(dashboard|debate-entry|topic-selection|queue)\/?$/i, 'Dashboard'],
  [/^\/match\//i, 'Match found'],
  [/^\/debate\//i, 'Debate'],
  [/^\/judgment\//i, 'Judgment'],
  [/^\/custom-game\//i, 'Invite'],
  [/^\/reset-password\/?$/i, 'Password'],
  [/^\/leaderboard\/?$/i, 'Leaderboard'],
  [/^\/history\/?$/i, 'History'],
  [/^\/account\/?$/i, 'Account'],
  [/^\/terms\/?$/i, 'Terms of Service'],
  [/^\/privacy\/?$/i, 'Privacy Policy'],
];

/** The browser tab's title for a path: "Dialectic" on the homepage, "<Screen> · Dialectic" elsewhere. */
export function titleFor(pathname: string): string {
  if (pathname === '/' || pathname === '') return 'Dialectic';
  const hit = TITLES.find(([re]) => re.test(pathname));
  return `${hit ? hit[1] : 'Not found'} · Dialectic`;
}
