export const normalizeSearch = value => String(value).normalize('NFKC').toLowerCase()
  .replace(/[_\-–—]+/g, ' ').replace(/\s+/g, ' ').trim();

export function searchQuery(query) {
  const phrase = normalizeSearch(query).slice(0, 200);
  const number = /^(?:#\s*)?\d+$/.test(phrase) ? Number(phrase.replace('#', '').trim()) : null;
  return { phrase, number, terms: phrase ? [...new Set(phrase.split(' '))] : [] };
}

export function matchesSearch({ number, terms }, entryNumber, normalizedText) {
  return number === null ? terms.every(term => normalizedText.includes(term)) : number === entryNumber;
}

// Match every term, across both languages. Titles outrank descriptions and tags.
export function searchSite(entries, query, type = 'all') {
  const parsed = searchQuery(query);
  const { phrase, terms } = parsed;
  if (!phrase) return [];
  const priority = { problem: 0, editorial: 1, lab: 2, concept: 3, set: 4, topic: 5 };
  return entries.flatMap((entry, order) => {
    if (type !== 'all' && entry.type !== type) return [];
    const titles = Object.values(entry.title).map(normalizeSearch);
    const keywords = normalizeSearch(entry.keywords);
    const description = normalizeSearch(Object.values(entry.description).join(' '));
    const all = [...titles, keywords, description].join(' ');
    if (!matchesSearch(parsed, entry.number, all)) return [];
    const score = entry.identifier && normalizeSearch(entry.identifier) === phrase ? 300
      : titles.some(title => title === phrase) ? 200 :
      titles.some(title => title.includes(phrase)) ? 100 : 0;
    const relevance = terms.reduce((sum, term) => sum + (titles.some(title => title.includes(term)) ? 20 : keywords.includes(term) ? 8 : 1), score);
    return [{ entry, relevance, order }];
  }).sort((a, b) => b.relevance - a.relevance || priority[a.entry.type] - priority[b.entry.type] || a.order - b.order)
    .map(result => result.entry);
}
