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
