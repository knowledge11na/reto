export function distributePunkText(template, text) {
  const chars = Array.from(text);
  const values = Array(template.length).fill('');
  let position = 0;
  for (let index = 0; index < template.length; index++) {
    if (template[index] !== null) {
      if (chars[position] === template[index]) position++;
    } else if (position < chars.length) {
      const char = chars[position++];
      values[index] = char === '\u3000' ? '' : char;
    }
  }
  return { values, overflow: position < chars.length };
}

export function punkDraftToText(template, values) {
  let last = -1;
  for (let index = 0; index < template.length; index++) {
    if (template[index] === null && values[index]) last = index;
  }
  if (last < 0) return '';
  return template.slice(0, last + 1).map((fixed, index) =>
    fixed === null ? Array.from(values[index] || '')[0] || '\u3000' : fixed
  ).join('');
}
