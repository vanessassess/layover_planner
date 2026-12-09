/* The feedback form's answers, shared by the form (Live screen) and the admin insights page. */

export const FB_STEPS = {
  explore: [['exit', 'Getting out'], ['locker', 'Locker'], ['trainOut', 'Ride to town'], ['stops', 'City stops'], ['trainBack', 'Ride back'], ['security', 'Security & passport'], ['gate', 'Walk to gate']],
  stay: [['transfer', 'Transfer'], ['work', 'Workspace'], ['food', 'Food'], ['gate', 'Walk to gate']],
} as const;

export const FB_TIMES: [string, string][] = [['tight', 'Too tight'], ['right', 'About right'], ['loose', 'Too generous']];
export const FB_FOLLOW = {
  explore: [['all', 'Yes, all of it'], ['some', 'Changed some stops'], ['other', 'Did something else']],
  stay: [['yes', 'Yes, all of it'], ['partly', 'Partly'], ['no', 'Not really']],
} as const;
export const FB_PMF: [string, string][] = [['very', 'Very disappointed'], ['somewhat', 'Somewhat disappointed'], ['not', 'Not disappointed']];
