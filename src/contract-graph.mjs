// A small map of who buys what from whom, built from public contract awards.
//
// It grows by itself: every day the engine asks for contracts, and the awards
// it sees are kept here. The questions are simple: what did this company win,
// who does this buyer use, and who else wins this kind of work.
import { companyKey } from './tender-engine.mjs';

export const GRAPH_LIMIT = 5000;

/** Add awards. The newest stay when the map is full. Returns how many were new. */
export function addAwards(graph, awards) {
  let added = 0;
  for (const award of awards) { if (Object.hasOwn(graph.awards, award.number)) continue; graph.awards[award.number] = award; added += 1; }
  const all = Object.values(graph.awards);
  if (all.length > GRAPH_LIMIT) graph.awards = Object.fromEntries(all.sort((a, b) => b.day.localeCompare(a.day) || b.number.localeCompare(a.number)).slice(0, GRAPH_LIMIT).map(award => [award.number, award]));
  return added;
}
const count = values => { const seen = new Map(); for (const value of values) seen.set(value, (seen.get(value) ?? 0) + 1); return [...seen].map(([name, times]) => ({ name, times })).sort((a, b) => b.times - a.times || a.name.localeCompare(b.name)); };
/** Names that differ only in capitals, accents or dots are the same name. */
const countNames = names => { const first = new Map(); for (const name of names) if (!first.has(companyKey(name))) first.set(companyKey(name), name); return count(names.map(name => first.get(companyKey(name)))); };

/** One company or buyer, by its whole name. Null when it is not on the map. */
export function profile(graph, name) {
  const key = companyKey(name); if (!key) return null;
  const awards = Object.values(graph.awards); const won = awards.filter(award => award.winners.some(winner => companyKey(winner) === key)); const bought = awards.filter(award => companyKey(award.buyer) === key);
  if (!won.length && !bought.length) return null;
  const types = new Set(won.map(award => `${award.type} ${award.country}`));
  return {
    name: won.length ? won[0].winners.find(winner => companyKey(winner) === key) : bought[0].buyer, won: won.length, bought: bought.length,
    buyers: countNames(won.map(award => award.buyer)).slice(0, 10), suppliers: countNames(bought.flatMap(award => award.winners)).slice(0, 10),
    rivals: countNames(awards.filter(award => types.has(`${award.type} ${award.country}`)).flatMap(award => award.winners).filter(winner => companyKey(winner) !== key)).slice(0, 10),
    ending: [...won, ...bought].filter(award => award.ends).sort((a, b) => a.ends.localeCompare(b.ends)).slice(-10).map(award => ({ number: award.number, title: award.title, ends: award.ends })),
    alone: won.filter(award => award.bids === 1).length
  };
}

/** Names that contain all the words. Whole-name matches first, then the busiest. */
export function searchNames(graph, words, limit = 20) {
  const wanted = companyKey(words).split(' ').filter(Boolean); if (!wanted.length) return [];
  const names = countNames(Object.values(graph.awards).flatMap(award => [...award.winners, award.buyer]).filter(Boolean));
  return names.filter(item => { const key = companyKey(item.name); return wanted.every(word => key.includes(word)); }).sort((a, b) => Number(companyKey(b.name) === wanted.join(' ')) - Number(companyKey(a.name) === wanted.join(' '))).slice(0, limit);
}
/** The busiest companies, buyers, and how often only one company bid. */
export function graphSummary(graph) {
  const awards = Object.values(graph.awards); const known = awards.filter(award => award.bids);
  return { awards: awards.length, companies: countNames(awards.flatMap(award => award.winners)).length, buyers: countNames(awards.map(award => award.buyer)).length,
    oneBid: known.length >= 20 ? Math.round(known.filter(award => award.bids === 1).length / known.length * 100) : null };
}
