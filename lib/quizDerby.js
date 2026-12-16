export const DERBY_NAMES = [
  'サニーブレイズ', 'ブルーウェーブ', 'グランドスター', 'ムーンセイル',
  'スカイウィンド', 'ゴールドスプリント', 'ホープランナー', 'オーシャンハート',
];

export const DERBY_TAGS = [
  '東の海', '偉大なる航路突入', 'アラバスタ', '空島', 'DBF', 'W7、エニエス・ロビー',
  'スリラーバーク', 'シャボンディ諸島', '女ヶ島', 'インペルダウン', '頂上戦争',
  '3D2Y', '魚人島', 'パンクハザード', 'ドレスローザ', 'ゾウ', 'WCI', '世界会議',
  'ワノ国', 'エッグヘッド', 'エルバフ',
];

export const DERBY_RACES = 5;
export const DERBY_QUIZ_MS = 180000;
export const DERBY_BET_MS = 120000;
export const DERBY_REVEAL_MS = 30000;
export const DERBY_RACE_MS = 120000;
export const DERBY_RESULT_MS = 20000;

export function shuffleDerby(items, random = Math.random) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createDerbyHorses(tags, random = Math.random) {
  if (!tags.length) throw new Error('応援クイズに使えるタグがありません。');
  const tagOrder = shuffleDerby(tags, random);
  return DERBY_NAMES.map((name, id) => ({
    id, name, tag: tagOrder[id % tagOrder.length],
    speed: 1 + Math.floor(random() * 5),
    stamina: 1 + Math.floor(random() * 5),
    quiz: 1 + Math.floor(random() * 5),
  }));
}

export function derbyOdds(horses, type, picks) {
  const weights = horses.map((horse) => Math.exp((horse.speed + horse.stamina + horse.quiz) * 0.1));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let probability = 0;
  if (type === 'win') {
    probability = weights[picks[0]] / total;
  } else if (type === 'place') {
    const target = picks[0];
    for (let first = 0; first < weights.length; first++) {
      for (let second = 0; second < weights.length; second++) {
        if (second === first) continue;
        for (let third = 0; third < weights.length; third++) {
          if (third === first || third === second) continue;
          if (first === target || second === target || third === target) {
            probability += weights[first] / total *
              weights[second] / (total - weights[first]) *
              weights[third] / (total - weights[first] - weights[second]);
          }
        }
      }
    }
  } else if (type === 'trio') {
    const [first, second, third] = picks;
    probability = weights[first] / total *
      weights[second] / (total - weights[first]) *
      weights[third] / (total - weights[first] - weights[second]);
  } else {
    throw new Error('賭け方が不正です。');
  }
  return Math.max(11, Math.floor(8 / probability));
}

export function derbyBetWins(bet, result) {
  if (bet.type === 'win') return result[0] === bet.picks[0];
  if (bet.type === 'place') return result.slice(0, 3).includes(bet.picks[0]);
  return bet.type === 'trio' && bet.picks.every((horse, index) => result[index] === horse);
}

export function advanceDerbyHorse(horse, second) {
  const fatigue = Math.max(0, (second - 45) / 75) *
    Math.max(0, (6 - horse.stamina) * 0.045 - horse.staminaBoost);
  const speed = (0.62 + horse.speed * 0.07 - fatigue + horse.speedBoost) *
    horse.form * horse.variation[Math.floor((second - 1) / 10)];
  horse.distance += Math.max(0.1, speed);
}

export function answerDerbyHorse(horse, correct) {
  const diminishing = 1 / Math.sqrt(1 + horse.attempts);
  horse.attempts += 1;
  if (correct) {
    horse.speedBoost += (0.012 + horse.quiz * 0.004) * diminishing;
    horse.staminaBoost += (0.004 + horse.quiz * 0.002) * diminishing;
    horse.correct += 1;
  }
}
