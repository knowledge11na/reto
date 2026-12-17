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
export const DERBY_TICK_MS = 250;
export const DERBY_FINISH_PLACES = 3;
export const DERBY_FINISH_DISPLAY_MS = 2000;
export const DERBY_RESULT_MS = 20000;
export const DERBY_TRACK_DISTANCE = 100;
export const DERBY_STYLES = ['逃げ', '追い込み', 'バランス'];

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
    pace: 1 + Math.floor(random() * 5),
    style: DERBY_STYLES[Math.floor(random() * DERBY_STYLES.length)],
  }));
}

export function derbyOdds(horses, type, picks) {
  const weights = horses.map((horse) => Math.exp((horse.speed + horse.stamina + horse.quiz + horse.pace) * 0.1));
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

export function derbyBetNet(payout, bets) {
  return BigInt(payout) - bets.reduce((total, bet) => total + BigInt(bet.amount), 0n);
}

export function advanceDerbyRace(horses, second, random = Math.random, step = 1) {
  const placesLeft = DERBY_FINISH_PLACES - horses.filter((horse) => horse.finishTime !== null).length;
  if (placesLeft <= 0) return [];
  const moving = [];
  for (const horse of horses) {
    if (horse.finishTime !== null) continue;
    if (horse.fallenUntil && second >= horse.fallenUntil) horse.fallenUntil = 0;
    const effectiveStamina = Math.min(5, horse.stamina + horse.staminaBoost / 0.04);
    const fallChance = 0.00008 + (5 - effectiveStamina) * 0.00007;
    if (!horse.fallenUntil && !horse.hasFallen && second <= 110 &&
        random() < 1 - (1 - fallChance) ** step) {
      horse.fallenUntil = second + 3 + Math.floor(random() * 3);
      horse.hasFallen = true;
    }
    if (horse.fallenUntil) continue;
    const fatigueProgress = Math.max(0, (second - 45) / 75);
    const late = Math.max(0, (second - 70) / 50) ** 2;
    const fatigue = Math.max(0, ((6 - horse.stamina) * 0.04 - horse.staminaBoost) * fatigueProgress) +
      (5 - horse.pace) * 0.065 * late;
    const style = horse.style === '逃げ' ? 1.15 - 0.3 * second / 120
      : horse.style === '追い込み' ? 0.85 + 0.3 * second / 120 : 1;
    // Compress gaps near the finish before scaling the field to the shared race clock.
    const speed = Math.max(0.1, (0.62 + horse.speed * 0.07 - fatigue + horse.speedBoost) *
      horse.form * horse.variation[Math.floor((second - step) / 10)] * style) *
      Math.max(0.01, 1 - horse.distance / DERBY_TRACK_DISTANCE);
    moving.push({ horse, speed });
  }
  if (!moving.length) return [];

  const remaining = 120 - second + step;
  const times = moving.map(({ horse, speed }) => (DERBY_TRACK_DISTANCE - horse.distance) / speed)
    .sort((a, b) => a - b);
  const scale = times[Math.min(placesLeft, times.length) - 1] / remaining;
  const candidates = [];
  for (const { horse, speed } of moving) {
    const distance = speed * scale * step;
    const toFinish = DERBY_TRACK_DISTANCE - horse.distance;
    horse.distance = Math.min(DERBY_TRACK_DISTANCE, horse.distance + distance);
    if (horse.distance >= DERBY_TRACK_DISTANCE - 1e-9) {
      candidates.push({ horse, time: second - step + step * Math.min(1, toFinish / distance) });
    }
  }
  candidates.sort((a, b) => a.time - b.time || a.horse.id - b.horse.id);
  for (const [index, candidate] of candidates.entries()) {
    if (index < placesLeft) {
      candidate.horse.distance = DERBY_TRACK_DISTANCE;
      candidate.horse.finishTime = candidate.time;
    } else candidate.horse.distance = DERBY_TRACK_DISTANCE - 1e-6;
  }
  return candidates.slice(0, placesLeft).map((candidate) => candidate.horse);
}

export function answerDerbyHorse(horse, correct) {
  const diminishing = 1 / Math.sqrt(1 + horse.attempts);
  horse.attempts += 1;
  if (correct) {
    horse.speedBoost += (0.020 + horse.quiz * 0.007) * diminishing;
    horse.staminaBoost += (0.007 + horse.quiz * 0.004) * diminishing;
    horse.correct += 1;
  }
}
