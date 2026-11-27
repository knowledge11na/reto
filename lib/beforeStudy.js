export function selectQuestions(items, min, max, count, random = true, rng = Math.random) {
  const selected = items
    .map((item, id) => ({ ...item, id }))
    .filter((item) => item.yearsAgo >= min && item.yearsAgo <= max);

  if (random) {
    for (let i = selected.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [selected[i], selected[j]] = [selected[j], selected[i]];
    }
  }

  return selected.slice(0, count);
}

export function isCorrectAnswer(input, yearsAgo) {
  const text = input.trim();
  return text !== '' && Number.isFinite(Number(text)) && Number(text) === yearsAgo;
}

export function gradeSorting(cards, placements) {
  return cards.map((card) => ({
    ...card,
    correct: placements[card.id] === String(card.yearsAgo),
  }));
}
