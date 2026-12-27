export const WORLD_TRIGGER_QUESTION_TYPES = ['single', 'multi', 'order', 'text'];

export const WORLD_TRIGGER_PARAMETERS = [
  ['trion', 'トリオン'],
  ['attack', '攻撃'],
  ['defense', '防御・援護'],
  ['mobility', '機動'],
  ['technique', '技術'],
  ['range', '射程'],
  ['command', '指揮'],
  ['specialTactics', '特殊戦術'],
];

export const WORLD_TRIGGER_OPERATOR_PARAMETERS = [
  ['trion', 'トリオン'],
  ['deviceOperation', '機器操作'],
  ['informationAnalysis', '情報分析'],
  ['parallelProcessing', '並列処理'],
  ['tactics', '戦術'],
  ['command', '指揮'],
];

export const WORLD_TRIGGER_ALL_PARAMETERS = [
  ...WORLD_TRIGGER_PARAMETERS,
  ...WORLD_TRIGGER_OPERATOR_PARAMETERS.filter(([key]) =>
    !WORLD_TRIGGER_PARAMETERS.some(([parameterKey]) => parameterKey === key)),
];

export function worldTriggerParameters(parameterType) {
  return parameterType === 'operator' ? WORLD_TRIGGER_OPERATOR_PARAMETERS : WORLD_TRIGGER_PARAMETERS;
}

export function worldTriggerConstellation(birthday) {
  const match = /^(?:\d{4}-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2}))$/.exec(String(birthday || '').trim());
  if (!match) return '';
  const month = Number(match[1] || match[3]);
  const day = Number(match[2] || match[4]);
  if (month < 1 || month > 12 || day < 1 || day > new Date(2000, month, 0).getDate()) return '';
  const value = month * 100 + day;
  if (value >= 321 && value <= 419) return 'はやぶさ座';
  if (value >= 420 && value <= 520) return 'ねこ座';
  if (value >= 521 && value <= 621) return 'うさぎ座';
  if (value >= 622 && value <= 722) return 'つるぎ座';
  if (value >= 723 && value <= 822) return 'ぺんぎん座';
  if (value >= 823 && value <= 922) return 'おおかみ座';
  if (value >= 923 && value <= 1023) return 'みかづき座';
  if (value >= 1024 && value <= 1122) return 'とけい座';
  if (value >= 1123 && value <= 1221) return 'くじら座';
  if (value >= 1222 || value <= 119) return 'かぎ座';
  if (value >= 120 && value <= 218) return 'かえる座';
  if (value >= 219 && value <= 320) return 'みつばち座';
  return '';
}

export function checkWorldTriggerAnswer(question, answer) {
  if (question.type === 'multi' || question.type === 'order') {
    if (!Array.isArray(answer)) return false;
    const expected = Array.isArray(question.correct) ? question.correct.map(String) : [];
    const actual = answer.map(String);
    if (expected.length !== actual.length || !expected.length) return false;
    if (question.type === 'order') return expected.every((value, index) => value === actual[index]);
    return new Set(expected).size === new Set(actual).size &&
      [...new Set(expected)].every((value) => actual.includes(value));
  }
  return typeof answer === 'string' && answer.trim() !== '' &&
    String(question.correct ?? '').trim() === answer.trim();
}

export function toggleWorldTriggerAnswer(current, option, type) {
  const selected = Array.isArray(current) ? current : [];
  if (type === 'order') {
    return selected.includes(option)
      ? selected.filter((item) => item !== option)
      : [...selected, option];
  }
  return selected.includes(option)
    ? selected.filter((item) => item !== option)
    : [...selected, option];
}

export function sortWorldTriggerCharacters(characters, sort) {
  const [kind, field, direction] = sort.split(':');
  if (kind === 'name') return [...characters].sort((a, b) => a.name.localeCompare(b.name, 'ja'));

  const key = kind === 'parameter' ? field : kind;
  const order = kind === 'parameter' ? direction : field;
  const valueFor = (character) => {
    const data = character.data || {};
    const value = kind === 'parameter' ? data.parameters?.[key] : data[key];
    const match = String(value ?? '').replace(/,/g, '').match(/-?\d+(?:\.\d+)?/);
    return match ? Number(match[0]) : null;
  };

  return [...characters].sort((a, b) => {
    const left = valueFor(a);
    const right = valueFor(b);
    if (left === null && right === null) return a.name.localeCompare(b.name, 'ja');
    if (left === null) return 1;
    if (right === null) return -1;
    const difference = left - right;
    if (difference === 0) return a.name.localeCompare(b.name, 'ja');
    return order === 'desc' ? -difference : difference;
  });
}
