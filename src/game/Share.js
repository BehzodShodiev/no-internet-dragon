// Inviting colleagues: the challenge link a player copies after a Wild Run, and last week's results, which the owner
// copies for the team chat. Nothing is sent from here: the game only puts words on the clipboard.
//
// This file is the rules and the words only (no page), so tools/weektest.mjs can check them in Node.
import { readWeek, giantOf } from './Week.js';

/** Where the shared build lives. tools/scan-artifact.mjs allows this one address, as text to copy. */
export const GAME_LINK = 'https://claude.ai/artifact/38LU4dJei24uvhwcSq25td';

const n = (v) => Math.floor(v).toLocaleString('en-US');
const nice = (name) => name.replace(/\b\w+/g, (w) => w[0] + w.slice(1).toLowerCase());

/** The score a link ending in #beat-12340 asks you to beat, or 0. (claude.ai passes only plain #names to the page.) */
export function challengeIn(hash) {
  const m = /^#beat-(\d{1,6})$/.exec(hash || '');
  return m ? Number(m[1]) : 0;
}

export const challengeText = (score) => `I scored ${n(score)} in No Internet Dragon. Beat it: ${GAME_LINK}#beat-${Math.floor(score)}`;

/**
 * How last week ended: { players, top: [{ id, score }], name (of the Colossus), share, hunters }, or null if nobody played.
 * weeks: Map of id to the stored week object; stored: Map of id to the stored `wk` value (week * 1e6 + score), which still
 * has last week's score of everyone who hasn't played this week.
 */
export function lastWeek(weeks, stored, week) {
  const scores = [];
  let damage = 0, hp = 0, hunters = 0;
  for (const id of new Set([...weeks.keys(), ...stored.keys()])) {
    const r = readWeek(weeks.get(id), week), wk = Number(stored.get(id)) || 0;
    const score = Math.max(r.ps, Math.floor(wk / 1e6) === week - 1 ? wk % 1e6 : 0);
    if (score) scores.push({ id, score });
    damage += r.pd;
    hp = Math.max(hp, r.ph);
    if (r.pd) hunters++;
  }
  if (!scores.length && !damage) return null;
  scores.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return { players: scores.length, top: scores.slice(0, 3), name: giantOf(week - 1).name, share: hp ? Math.min(1, damage / hp) : 0, hunters };
}

/** Last week's results as a message for the team chat. name: id to a colleague's name. */
export function resultsText(last, name, week) {
  const lines = ["No Internet Dragon, last week's results"];
  last.top.forEach((r, i) => lines.push(`${i + 1}. ${name(r.id)}: ${n(r.score)}`));
  const giant = nice(last.name);
  if (last.share >= 1) lines.push(`The ${giant} fell. ${last.hunters > 1 ? `${last.hunters} of us brought it down together.` : 'One of us brought it down alone.'}`);
  else if (last.hunters) lines.push(`The ${giant} got away with ${Math.max(1, Math.ceil(100 * (1 - last.share)))}% of its health left.`);
  lines.push(`This week: the ${nice(giantOf(week).name)}, and an empty board.`, `Play: ${GAME_LINK}`);
  return lines.join('\n');
}
