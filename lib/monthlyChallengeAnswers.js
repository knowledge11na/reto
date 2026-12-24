function answerArray(value) {
  if (Array.isArray(value)) return value.map(String);
  if (typeof value !== 'string') return [];
  if (value.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(value);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch (error) {
      console.error('monthly challenge invalid answer array', error);
    }
  }
  return value ? [value] : [];
}

export function shuffleMonthlyOptions(options, seedKey) {
  const shuffled = Array.isArray(options) ? [...options] : [];
  let seed = 2166136261;
  for (const character of String(seedKey)) {
    seed = Math.imul(seed ^ character.charCodeAt(0), 16777619) >>> 0;
  }
  const random = () => {
    seed = (seed + 0x6D2B79F5) >>> 0;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
  for (let index = shuffled.length - 1; index > 0; index--) {
    const target = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[target]] = [shuffled[target], shuffled[index]];
  }
  return shuffled;
}

export function toggleMonthlySelection(current, option) {
  const selected = Array.isArray(current) ? current : [];
  return selected.includes(option)
    ? selected.filter((item) => item !== option)
    : [...selected, option];
}

export function judgeMonthlyAnswer(question, answer) {
  if (question.type === 'multi' || question.type === 'order') {
    if (!Array.isArray(answer) || answer.length === 0) return false;
    let expected = answerArray(question.correct);
    let actual = answer.map(String);
    if (question.type === 'multi') {
      expected = [...new Set(expected)].sort();
      actual = [...new Set(actual)].sort();
    }
    return expected.length > 0 && expected.length === actual.length &&
      expected.every((value, index) => value === actual[index]);
  }
  if (typeof answer !== 'string' || !answer.trim()) return false;
  const normalize = question.type === 'text'
    ? (value) => String(value ?? '').replace(/\s+/g, '').toLowerCase()
    : (value) => String(value ?? '');
  const actual = normalize(answer);
  return [question.correct, ...(question.altAnswers || [])]
    .some((value) => normalize(value) === actual);
}
