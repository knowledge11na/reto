// file: app/free/saikoro/page.js
'use client';

import {useEffect,useMemo,useRef,useState,}from'react';
import io from 'socket.io-client';
import FreeRematchButtons from '../../../components/FreeRematchButtons.js';

import {
  loadSaikoroVivreProfiles,
  createVivreCardState,
  VIVRE_INFO_LABELS,
  VIVRE_INFO_COSTS,
  isCorrectVivreAnswer,
} from './vivreCard';

const RESOURCE_NAMES = {
  berry: 'ベリー',
  verse: 'ヴァース',
  eternal: '永久指針',
};

const RESOURCE_ICONS = {
  berry: '/saikoro/berry.png',
  verse: '/saikoro/vasu.png',
  eternal: '/saikoro/pors.png',
};

const EXTRA_SYMBOL_REGEX =
  /[\s「」『』（）()［］【】〈〉《》〔〕、。・，．！？!?：:；;／/\\＼〜～—−―…‥“”"']/;

function isExtraSymbol(char) {
  return EXTRA_SYMBOL_REGEX.test(char);
}

function createExtraCharacterBoard(description) {
  return Array.from(
    String(description || '')
  ).map((char, index) => ({
    index,
    char,
    revealed: false,
  }));
}

const INITIAL_RESOURCES = [
  {
    berry: 3,
    verse: 0,
    eternal: 0,
  },
  {
    berry: 2,
    verse: 0,
    eternal: 0,
  },
  {
    berry: 1,
    verse: 0,
    eternal: 0,
  },
  {
    berry: 0,
    verse: 0,
    eternal: 0,
  },
];

const INITIAL_DICE_A = [
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'verse', value: 1 },
];

const INITIAL_DICE_B = [
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'berry', value: 1 },
  { type: 'eternal', value: 1 },
];

const VIVRE_INFO_FALLBACK = {
  nameLength: {
    label: '名前の文字数',
    cost: {
      berry: 8,
    },
  },

  favoriteFood: {
    label: '好物',
    cost: {
      verse: 3,
    },
  },

  height: {
    label: '身長',
    cost: {
      eternal: 2,
    },
  },

  age: {
    label: '年齢',
    cost: {
      eternal: 2,
    },
  },

  blood: {
    label: '血液型',
    cost: {
      eternal: 2,
    },
  },

  origin: {
    label: '出身',
    cost: {
      verse: 2,
      eternal: 2,
    },
  },

  gender: {
    label: '性別',
    cost: {
      verse: 1,
    },
  },

  family: {
    label: '家族',
    cost: {
      eternal: 2,
    },
  },
};

const INFO_ORDER = [
  'nameLength',
  'favoriteFood',
  'height',
  'age',
  'blood',
  'origin',
  'gender',
  'family',
];

function getInfoLabel(type) {
  return (
    VIVRE_INFO_LABELS?.[type] ||
    VIVRE_INFO_FALLBACK[type]?.label ||
    type
  );
}

function getInfoCost(type) {
  return (
    VIVRE_INFO_COSTS?.[type] ||
    VIVRE_INFO_FALLBACK[type]?.cost ||
    {}
  );
}

function formatCost(cost) {
  const result = [];

  if (cost?.berry) {
    result.push(`ベリー${cost.berry}`);
  }

  if (cost?.verse) {
    result.push(`ヴァース${cost.verse}`);
  }

  if (cost?.eternal) {
    result.push(`永久指針${cost.eternal}`);
  }

  return result.join(' / ');
}

function createPlayer(index) {
  return {
    seat: index,
    id: `player-${index}`,
    name: index === 0 ? 'あなた' : `プレイヤー${index + 1}`,

    resources: {
      ...INITIAL_RESOURCES[index],
    },

    maxResources: {
      berry: 12,
      verse: 6,
      eternal: 6,
    },

    diceA: INITIAL_DICE_A.map(
      (face) => ({ ...face })
    ),

    diceB: INITIAL_DICE_B.map(
      (face) => ({ ...face })
    ),

    diceResult: null,
    cards: [],
    extraCharacterInfo: [],
    extraCharacterRevealedIndexes: [],
    vivreCardInfo: {},
    extraCharacterCount: 0,
    extraSpecifiedCount: 0,
    extraRandomCount: 0,
    vivreCardCount: 0,
  };
}

function clonePlayers() {
  return [
    createPlayer(0),
    createPlayer(1),
    createPlayer(2),
    createPlayer(3),
  ];
}
function randomChoice(array) {
  if (!Array.isArray(array) || array.length === 0) {
    return null;
  }

  return array[
    Math.floor(
      Math.random() * array.length
    )
  ];
}

function rollDice(dice) {
  if (!Array.isArray(dice) || dice.length === 0) {
    return null;
  }

  const index =
    Math.floor(
      Math.random() * dice.length
    );

  return {
    ...dice[index],
    index,
  };
}

function normalizeOnlineDiceResults(results) {
  return Object.fromEntries(
    Object.entries(results || {}).map(([seat, result]) => [
      seat,
      result
        ? {
            ...result,
            a: result.a?.face
              ? { ...result.a.face, index: result.a.index }
              : result.a,
            b: result.b?.face
              ? { ...result.b.face, index: result.b.index }
              : result.b,
          }
        : result,
    ])
  );
}

function addResource(player, type, value) {
  if (!player || !type || !value) {
    return player;
  }

  const current =
    Number(
      player.resources?.[type] || 0
    );

  const max =
    Number(
      player.maxResources?.[type] || 999
    );

  return {
    ...player,
    resources: {
      ...player.resources,
      [type]: Math.min(
        max,
        current + value
      ),
    },
  };
}

function spendResources(
  player,
  cost
) {
  if (!player) {
    return false;
  }

  for (
    const type of [
      'berry',
      'verse',
      'eternal',
    ]
  ) {
    const required =
      Number(cost?.[type] || 0);

    const current =
      Number(
        player.resources?.[type] || 0
      );

    if (current < required) {
      return false;
    }
  }

  return true;
}

function applyCost(
  player,
  cost
) {
  const next = {
    ...player,
    resources: {
      ...player.resources,
    },
  };

  for (
    const type of [
      'berry',
      'verse',
      'eternal',
    ]
  ) {
    const required =
      Number(cost?.[type] || 0);

    next.resources[type] =
      Math.max(
        0,
        Number(
          next.resources[type] || 0
        ) - required
      );
  }

  return next;
}

function getCardProfile(card) {
  if (!card) {
    return null;
  }

  return (
    card.profile ||
    card.character ||
    card.data ||
    card
  );
}

function normalizeAnswerText(value) {
  return String(
    value ?? ''
  )
    .normalize('NFKC')
    .replace(/[（(].*?[）)]/g, '')
    .replace(/[・･]/g, '')
    .replace(
      /[\s　]/g,
      ''
    )
    .toLowerCase()
    .trim();
}

function getNameAliases(name) {
  const raw =
    String(name ?? '');

  const normalized =
    normalizeAnswerText(raw);

  const parts =
    raw
      .split(
        /[-‐-‒–—―ー・･\s　]+/
      )
      .map(
        (item) =>
          normalizeAnswerText(item)
      )
      .filter(Boolean);

  const aliases = [
    normalized,
    ...parts,
  ];

  return Array.from(
    new Set(
      aliases.filter(Boolean)
    )
  );
}

function isSimpleAnswerCorrect(
  card,
  answer
) {
  const profile =
    getCardProfile(card);

  if (!profile) {
    return false;
  }

  const input =
    normalizeAnswerText(answer);

  if (!input) {
    return false;
  }

  const official =
    String(
      profile.name ?? ''
    );

  const aliases =
    getNameAliases(
      official
    );

  return aliases.some(
    (alias) =>
      alias === input ||
      input === alias ||
      alias.endsWith(input)
  );
}

function getFavoriteFoodCharacters(
  food
) {
  return Array.from(
    String(food ?? '')
  );
}

function getDigitItems(value) {
  return Array.from(
    String(value ?? '')
  ).map(
    (char, index) => ({
      char,
      index,
    })
  );
}

function getFamilyItems(profile) {
  if (
    !Array.isArray(
      profile?.family
    )
  ) {
    return [];
  }

  return profile.family
    .filter(
      (item) =>
        String(
          item ?? ''
        ).trim()
    )
    .map(
      (item, index) => ({
        value: String(item),
        index,
      })
    );
}

function createInitialInfoState() {
  return {
    nameLength: null,

    favoriteFood: [],

    height: [],
    heightLength: null,

    age: [],
    ageLength: null,

    blood: null,
    origin: null,
    gender: null,

    family: [],
  };
}

function getInfoDisplay(
  card,
  info
) {
  const profile =
    getCardProfile(
      card
    );

  if (
    !profile
  ) {
    return '---';
  }

  const revealedInfo =
    card?.revealedInfo ||
    {};

  // ====================================================
  // 名前の文字数
  // ====================================================

  if (
    info ===
    'nameLength'
  ) {
    const value =
      revealedInfo.nameLength;

    if (
      value === null ||
      value === undefined
    ) {
      return '？？？';
    }

    return `${value}文字`;
  }

  // ====================================================
  // 好物
  // ====================================================

  if (
    info ===
    'favoriteFood'
  ) {
    const known =
      Array.isArray(
        revealedInfo.favoriteFood
      )
        ? revealedInfo.favoriteFood
        : [];

    if (
      known.length === 0
    ) {
      return '？？？';
    }

    const chars =
      getFavoriteFoodCharacters(
        profile?.favoriteFood
      );

    return known
      .map(
        (item) => {
          // 新しい形式
          if (
            typeof item ===
              'object' &&
            item !== null
          ) {
            return String(
              item.value ||
                ''
            );
          }

          // 現在の形式
          // 「位置番号」から実際の文字へ変換
          if (
            Number.isInteger(
              item
            )
          ) {
            return String(
              chars[item] ||
                ''
            );
          }

          return String(
            item
          );
        }
      )
      .filter(
        Boolean
      )
      .join(
        ' / '
      );
  }

  // ====================================================
  // 身長
  // ====================================================

  if (
    info ===
    'height'
  ) {
    const chars =
      getDigitItems(
        profile?.height
      );

    const indexes =
      Array.isArray(
        revealedInfo.height
      )
        ? revealedInfo.height
        : [];

    const lengthKnown =
      revealedInfo.heightLength !==
        null &&
      revealedInfo.heightLength !==
        undefined;

    // 購入前
    if (
      !lengthKnown &&
      indexes.length === 0
    ) {
      return '？？';
    }

    if (
      !chars.length
    ) {
      return '---';
    }

    // 購入後
    // 例：192 → ？9？
    return chars
      .map(
        (item) =>
          indexes.includes(
            item.index
          )
            ? item.char
            : '？'
      )
      .join('');
  }

  // ====================================================
  // 年齢
  // ====================================================

  if (
    info ===
    'age'
  ) {
    const chars =
      getDigitItems(
        profile?.age
      );

    const indexes =
      Array.isArray(
        revealedInfo.age
      )
        ? revealedInfo.age
        : [];

    const lengthKnown =
      revealedInfo.ageLength !==
        null &&
      revealedInfo.ageLength !==
        undefined;

    // 購入前
    if (
      !lengthKnown &&
      indexes.length === 0
    ) {
      return '？？';
    }

    if (
      !chars.length
    ) {
      return '---';
    }

    // 購入後
    // 例：39 → 3？
    return chars
      .map(
        (item) =>
          indexes.includes(
            item.index
          )
            ? item.char
            : '？'
      )
      .join('');
  }

  // ====================================================
  // 血液型
  // ====================================================

  if (
    info ===
    'blood'
  ) {
    return (
      revealedInfo.blood ||
      '？？？'
    );
  }

  // ====================================================
  // 出身
  // ====================================================

  if (
    info ===
    'origin'
  ) {
    return (
      revealedInfo.origin ||
      '？？？'
    );
  }

  // ====================================================
  // 性別
  // ====================================================

  if (
    info ===
    'gender'
  ) {
    return (
      revealedInfo.gender ||
      '？？？'
    );
  }

  // ====================================================
  // 家族
  // ====================================================

  if (
    info ===
    'family'
  ) {
    const values =
      Array.isArray(
        revealedInfo.family
      )
        ? revealedInfo.family
        : [];

    if (
      values.length === 0
    ) {
      return '？？？';
    }

    return values
      .map(
        (item) => {
          if (
            typeof item ===
              'object' &&
            item !== null
          ) {
            return String(
              item.value ||
                ''
            );
          }

          return String(
            item
          );
        }
      )
      .filter(
        Boolean
      )
      .join(
        ' / '
      );
  }

  return '？？？';
}

function getCardPublicSummary(
  card,
  playerInfo
) {
  if (!card) {
    return [];
  }

  const info = {
    ...(card.revealedInfo || {}),
    ...(playerInfo || {}),
  };

  const playerCard = {
    ...card,

    revealedInfo: {
      ...createInitialInfoState(),

      nameLength:
        info.nameLength ??
        null,

      favoriteFood:
        Array.isArray(
          info.favoriteFood
        )
          ? [
              ...info.favoriteFood,
            ]
          : [],

      height:
        Array.isArray(
          info.height
        )
          ? [
              ...info.height,
            ]
          : [],

      heightLength:
        info.heightLength ??
        null,

      age:
        Array.isArray(
          info.age
        )
          ? [
              ...info.age,
            ]
          : [],

      ageLength:
        info.ageLength ??
        null,

      blood:
        info.blood ??
        null,

      origin:
        info.origin ??
        null,

      gender:
        info.gender ??
        null,

      family:
        Array.isArray(
          info.family
        )
          ? [
              ...info.family,
            ]
          : [],
    },
  };

  return INFO_ORDER.map(
    (type) => ({
      type,

      label:
        getInfoLabel(
          type
        ),

      value:
        getInfoDisplay(
          playerCard,
          type
        ),
    })
  );
}

function ForgeFaceDisplay({
  face,
  faces,
  choices,
}) {
  const renderResource = (
    item,
    key
  ) => {
    if (!item) {
      return null;
    }

    if (
      item.type === 'random'
    ) {
      return (
        <div
          key={key}
          style={{
            width: 58,
            height: 58,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 12,
            background:
              'linear-gradient(145deg, #514936, #282219)',
            border:
              '2px dashed rgba(255,210,120,0.7)',
            color: '#ffe29b',
            fontSize: 30,
            fontWeight: 1000,
          }}
        >
          ?
        </div>
      );
    }

    return (
      <div
        key={key}
        style={{
          width: 62,
          height: 68,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 2,
          flexShrink: 0,
        }}
      >
        <img
          src={
            RESOURCE_ICONS[
              item.type
            ]
          }
          alt={
            RESOURCE_NAMES[
              item.type
            ] ||
            item.type
          }
          style={{
            width: 44,
            height: 44,
            objectFit: 'contain',
            display: 'block',
            background:
              'transparent',
            mixBlendMode: 'multiply',
          }}
        />

        <strong
          style={{
            fontSize: 14,
            fontWeight: 1000,
            color: '#172033',
            lineHeight: 1,
          }}
        >
          ×{item.value}
        </strong>
      </div>
    );
  };

  /*
   * ============================================================
   * 2択 OR
   *
   * 5ベリー
   * ベリー3 OR ヴァース2
   *
   * ベリー3 OR 永久指針2
   * ============================================================
   */

  const renderTwoChoice = (
    choiceFaces
  ) => {
    if (
      !Array.isArray(
        choiceFaces
      ) ||
      choiceFaces.length !== 2
    ) {
      return null;
    }

    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            'center',
          gap: 4,
        }}
      >
        {renderResource(
          choiceFaces[0],
          'two-choice-0'
        )}

        <strong
          style={{
            fontSize: 14,
            fontWeight: 1000,
            color: '#172033',
            margin:
              '0 2px',
          }}
        >
          OR
        </strong>

        {renderResource(
          choiceFaces[1],
          'two-choice-1'
        )}
      </div>
    );
  };

  /*
   * ============================================================
   * 3択 OR
   *
   * 4ベリー
   * ベリー2 OR 永久指針1 OR ヴァース1
   * ============================================================
   */

  const renderThreeChoice = (
    choiceFaces
  ) => {
    if (
      !Array.isArray(
        choiceFaces
      ) ||
      choiceFaces.length !== 3
    ) {
      return null;
    }

    return (
      <div
        style={{
          display: 'flex',
          flexDirection:
            'column',
          alignItems:
            'center',
          justifyContent:
            'center',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems:
              'center',
            justifyContent:
              'center',
          }}
        >
          {renderResource(
            choiceFaces[0],
            'three-choice-top'
          )}
        </div>

        <strong
          style={{
            fontSize: 13,
            fontWeight: 1000,
            color: '#172033',
            lineHeight: 1,
            margin:
              '-2px 0 0',
          }}
        >
          OR
        </strong>

        <div
          style={{
            display: 'flex',
            alignItems:
              'center',
            justifyContent:
              'center',
          }}
        >
          {renderResource(
            choiceFaces[1],
            'three-choice-left'
          )}

          <strong
            style={{
              fontSize: 13,
              fontWeight: 1000,
              color: '#172033',
              margin:
                '0 1px',
            }}
          >
            OR
          </strong>

          {renderResource(
            choiceFaces[2],
            'three-choice-right'
          )}
        </div>
      </div>
    );
  };

  /*
   * ============================================================
   * choices 配列
   * ============================================================
   */

  if (
    Array.isArray(
      choices
    ) &&
    choices.length > 0
  ) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            'center',
          gap: 6,
        }}
      >
        {choices.map(
          (
            choice,
            index
          ) => (
            <div
              key={`choice-${index}`}
              style={{
                display: 'flex',
                alignItems:
                  'center',
              }}
            >
              {index > 0 && (
                <strong
                  style={{
                    fontSize: 15,
                    fontWeight: 1000,
                    color:
                      '#172033',
                    margin:
                      '0 5px',
                  }}
                >
                  OR
                </strong>
              )}

              {Array.isArray(
                choice
              ) &&
              choice.length ===
                2
                ? renderTwoChoice(
                    choice
                  )
                : renderCombo(
                    choice,
                    `choice-${index}`
                  )}
            </div>
          )
        )}
      </div>
    );
  }

  /*
   * ============================================================
   * choice: true
   * 2択 / 3択を自動判定
   * ============================================================
   */

  if (
    face?.type ===
      'choice' &&
    Array.isArray(
      face.faces
    )
  ) {
    if (
      face.faces.length ===
      2
    ) {
      return renderTwoChoice(
        face.faces
      );
    }

    if (
      face.faces.length ===
      3
    ) {
      return renderThreeChoice(
        face.faces
      );
    }
  }

  /*
   * ============================================================
   * combo
   * ============================================================
   */

  const renderCombo = (
    comboFaces,
    keyPrefix
  ) => {
    if (
      !Array.isArray(
        comboFaces
      ) ||
      comboFaces.length === 0
    ) {
      return null;
    }

    return (
      <div
        key={keyPrefix}
        style={{
          display: 'flex',
          alignItems:
            'center',
          justifyContent:
            'center',
          flexWrap: 'nowrap',
        }}
      >
        {comboFaces.map(
          (item, index) => (
            <div
              key={`${keyPrefix}-${index}`}
              style={{
                display: 'flex',
                alignItems:
                  'center',
                justifyContent:
                  'center',
              }}
            >
              {index > 0 && (
                <strong
                  style={{
                    fontSize: 18,
                    fontWeight: 1000,
                    color:
                      '#172033',
                    margin:
                      '0 1px',
                  }}
                >
                  +
                </strong>
              )}

              {item?.type ===
                'combo' ? (
                renderCombo(
                  item.faces,
                  `${keyPrefix}-nested-${index}`
                )
              ) : (
                renderResource(
                  item,
                  `${keyPrefix}-resource-${index}`
                )
              )}
            </div>
          )
        )}
      </div>
    );
  };

  /*
   * ============================================================
   * face が combo
   * ============================================================
   */

  if (
    face?.type ===
      'combo' &&
    Array.isArray(
      face.faces
    )
  ) {
    return renderCombo(
      face.faces,
      'face-combo'
    );
  }

  /*
   * ============================================================
   * faces 配列
   * ============================================================
   */

  if (
    Array.isArray(faces) &&
    faces.length > 0
  ) {
    if (
      faces.length === 1 &&
      faces[0]?.type ===
        'combo'
    ) {
      return renderCombo(
        faces[0].faces,
        'faces-combo'
      );
    }

    /*
     * choice情報が直接渡されていない場合でも、
     * 2個なら OR として表示する。
     *
     * ただし通常の複数資源は
     * 「＋」として扱うため、
     * ここでは choice 用にしない。
     */

    return renderCombo(
      faces,
      'faces'
    );
  }

  /*
   * ============================================================
   * マネマネマス
   * ============================================================
   */

  if (
    face?.type ===
    'manemane'
  ) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          width: '100%',
          height: '100%',
        }}
      >
        <img
          src="/saikoro/manedice.png"
          alt="マネマネマス"
          style={{
            width: 64,
            height: 64,
            objectFit: 'contain',
            display: 'block',
          }}
        />
      </div>
    );
  }

  /*
   * ============================================================
   * 魔法の天候棒マス
   * ============================================================
   */

    if (face.type === 'tact') {
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: '100%',
            minWidth: 0,
            lineHeight: 1,
          }}
        >
          <img
            src="/saikoro/tactdice.png"
            alt="魔法の天候棒"
            style={{
              width: 34,
              height: 34,
              objectFit: 'contain',
              display: 'block',
              flexShrink: 0,
            }}
          />
        </div>
      );
    }

  /*
   * ============================================================
   * 単一資源
   * ============================================================
   */

  if (
    face?.type &&
    face?.value !==
      undefined
  ) {
    return (
      <div
        style={{
          display: 'flex',
          alignItems:
            'center',
          justifyContent:
            'center',
        }}
      >
        {renderResource(
          face,
          'single'
        )}
      </div>
    );
  }

  return null;
} 

function getResourceNameForFace(
  type
) {
  return (
    RESOURCE_NAMES[type] ||
    type
  );
}


function ForgeOfferCard({
  offer,
  stock,
  selected,
  disabled,
  onSelect,
}) {
  if (!offer) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={() =>
        onSelect(offer)
      }
      disabled={disabled}
      style={{
        ...styles.diceTempleCard,
        ...(selected
          ? styles.diceTempleCardSelected
          : {}),
        ...(disabled
          ? styles.diceTempleCardDisabled
          : {}),
      }}
    >
      <div
        style={
          styles.diceTempleCardTop
        }
      >
        <span
          style={
            styles.diceTempleStockLarge
          }
        >
          残り {stock}
        </span>

        {selected && (
          <span
            style={
              styles.diceTempleSelectedBadge
            }
          >
            選択中
          </span>
        )}
      </div>

      <div
        style={
          styles.diceTempleFaceArea
        }
      >
        {Array.isArray(
          offer.choices
        ) &&
        offer.choices.length > 0 ? (
          <ForgeFaceDisplay
            choices={
              offer.choices
            }
          />
        ) : offer.choice ? (
          <ForgeFaceDisplay
            face={{
              type: 'choice',
              faces:
                Array.isArray(
                  offer.faces
                )
                  ? offer.faces
                  : [],
            }}
          />
        ) : (
          <ForgeFaceDisplay
            faces={
              offer.faces
            }
          />
        )}
      </div>

      <div
        style={
          styles.diceTempleTouchGuide
        }
      >
        {disabled
          ? stock <= 0
            ? '在庫切れ'
            : 'ベリー不足'
          : selected
            ? 'この面を選択中'
            : 'タップして選択'}
      </div>
    </button>
  );
}

export default function SaikoroPage() {
  const [mobileBoardScale, setMobileBoardScale] =
    useState(1);

  useEffect(() => {
    const updateMobileBoardScale = () => {
      const viewportWidth =
        document.documentElement.clientWidth;

      if (viewportWidth <= 640) {
        const availableWidth =
          Math.max(
            320,
            viewportWidth - 32
          );

        const scale =
          availableWidth / 1140;

        setMobileBoardScale(
          Math.min(1, scale)
        );
      } else {
        setMobileBoardScale(1);
      }
    };

    updateMobileBoardScale();

    window.addEventListener(
      'resize',
      updateMobileBoardScale
    );

    return () => {
      window.removeEventListener(
        'resize',
        updateMobileBoardScale
      );
    };
  }, []);

  const [players, setPlayers] =
    useState(
      () => clonePlayers()
    );

const [socketConnected, setSocketConnected] =
  useState(false);

const [onlineState, setOnlineState] =
  useState(null);

const [mySeat, setMySeat] =
  useState(null);

const syncedVivreProfileKeyRef = useRef('');
const syncedExtraCharacterKeyRef = useRef('');

const [onlineError, setOnlineError] =
  useState('');

const socketRef = useRef(null);
const playerStateSyncKeyRef = useRef('');


const autoRollKeyRef = useRef('');


const [extraCharacter, setExtraCharacter] =
  useState(null);

const [extraCharacterBoard, setExtraCharacterBoard] =
  useState([]);

  const [showExtraCharacterShop, setShowExtraCharacterShop] =
    useState(false);

  const [extraCharacterPurchaseMode, setExtraCharacterPurchaseMode] =
    useState(null);

  const [extraCharacterSelecting, setExtraCharacterSelecting] =
    useState(false);

  const [extraCharacters, setExtraCharacters] =
    useState([]);

  const [profiles, setProfiles] =
    useState([]);

  const [currentVivreCard, setCurrentVivreCard] =
    useState(null);

  const [usedVivreIds, setUsedVivreIds] =
    useState([]);

  const [loading, setLoading] =
    useState(true);

  const [loadError, setLoadError] =
    useState('');

  const [round, setRound] =
    useState(1);

  const [turnPlayer, setTurnPlayer] =
    useState(0);

const [actionHistory, setActionHistory] =
  useState([]);

  const [phase, setPhase] =
    useState('loading');

  const [victoryTarget, setVictoryTarget] =
    useState(3);

  const [startingPlayerMode, setStartingPlayerMode] =
    useState('random');

  const [specifiedStartingPlayer, setSpecifiedStartingPlayer] =
    useState(0);

  const [gameWinner, setGameWinner] =
    useState(null);

  const gameFinishedRef = useRef(false);

const barabaraWasActionVisibleRef = useRef(false);

  const [message, setMessage] =
    useState(
      'ゲームを準備しています……'
    );

const [revealResult, setRevealResult] =
  useState(null);

  const [answer, setAnswer] =
    useState('');

const [answerMode, setAnswerMode] = useState(null);

  const [selectedInfo, setSelectedInfo] =
    useState(null);

  const [showInfoShop, setShowInfoShop] =
    useState(false);

  const [showPlayerInfo, setShowPlayerInfo] =
    useState(false);

  const [selectedPlayer, setSelectedPlayer] =
    useState(null);

  const [diceResult, setDiceResult] =
    useState(null);

  const [diceRolling, setDiceRolling] =
    useState(false);

  const [dice3DRotation, setDice3DRotation] =
    useState({
      a: {
        x: -18,
        y: 28,
        z: 0,
      },
      b: {
        x: -18,
        y: -28,
        z: 0,
      },
    });

  const diceRollTimerRef =
    useRef(null);

  const diceRollIntervalRef =
    useRef(null);

  const diceAnimationKeyRef =
    useRef(null);

  const [showDiceResults, setShowDiceResults] =
    useState(false);

  const [allDiceResults, setAllDiceResults] =
    useState({});

  const [actionUsed, setActionUsed] =
    useState(false);

  const [selectedForgeOffer, setSelectedForgeOffer] =
    useState(null);

  const [selectedForgeDice, setSelectedForgeDice] =
    useState(null);

  const [showForgeConfirm, setShowForgeConfirm] =
    useState(false);

  const [forgeSubmitting, setForgeSubmitting] =
    useState(false);

const [forgeUsedThisTurn, setForgeUsedThisTurn] =
  useState(false);

const [cardPurchasedThisTurn, setCardPurchasedThisTurn] =
  useState(false);

  const [forgeStocks, setForgeStocks] =
    useState({
      berry2_a: 4,
      berry2_b: 4,

      berry3_a: 4,
      berry3_b: 4,

      berry4_a: 1,
      berry4_b: 1,
      berry4_c: 1,
      berry4_d: 1,

      berry5_a: 2,
      berry5_b: 2,

      berry6_a: 4,
      berry8_a: 4,

      berry12_a: 2,
      berry12_b: 2,
    });


const FORGE_OFFERS = [
  {
    id: 'berry2_a',
    cost: {
      berry: 2,
    },
    faces: [
      {
        type: 'berry',
        value: 3,
      },
    ],
  },

  {
    id: 'berry2_b',
    cost: {
      berry: 2,
    },
    faces: [
      {
        type: 'eternal',
        value: 1,
      },
    ],
  },

  {
    id: 'berry3_a',
    cost: {
      berry: 3,
    },
    faces: [
      {
        type: 'berry',
        value: 4,
      },
    ],
  },

  {
    id: 'berry3_b',
    cost: {
      berry: 3,
    },
    faces: [
      {
        type: 'verse',
        value: 1,
      },
    ],
  },

  {
    id: 'berry4_a',
    cost: {
      berry: 4,
    },
    faces: [
      {
        type: 'berry',
        value: 6,
      },
    ],
  },

  {
    id: 'berry4_b',
    cost: {
      berry: 4,
    },
    faces: [
      {
        type: 'berry',
        value: 2,
      },
      {
        type: 'eternal',
        value: 1,
      },
    ],
  },

  {
    id: 'berry4_c',
    cost: {
      berry: 4,
    },
    faces: [
      {
        type: 'verse',
        value: 1,
      },
      {
        type: 'eternal',
        value: 1,
      },
    ],
  },
  {
    id: 'berry4_d',
    cost: {
      berry: 4,
    },
    faces: [
      {
        type: 'berry',
        value: 2,
      },
      {
        type: 'verse',
        value: 1,
      },
    ],
  },

  {
    id: 'berry5_a',
    cost: {
      berry: 5,
    },
    faces: [
      {
        type: 'berry',
        value: 4,
      },
      {
        type: 'verse',
        value: 1,
      },
    ],
  },

  {
    id: 'berry5_b',
    cost: {
      berry: 5,
    },
    faces: [
      {
        type: 'berry',
        value: 4,
      },
      {
        type: 'eternal',
        value: 1,
      },
    ],
  },

  {
    id: 'berry6_a',
    cost: {
      berry: 6,
    },
    faces: [
      {
        type: 'eternal',
        value: 2,
      },
    ],
  },

  {
    id: 'berry8_a',
    cost: {
      berry: 8,
    },
    faces: [
      {
        type: 'verse',
        value: 2,
      },
    ],
  },

  {
    id: 'berry12_a',
    cost: {
      berry: 12,
    },
    faces: [
      {
        type: 'verse',
        value: 2,
      },
      {
        type: 'eternal',
        value: 2,
      },
    ],
  },

  {
    id: 'berry12_b',
    cost: {
      berry: 12,
    },
    faces: [
      {
        type: 'eternal',
        value: 1,
      },
      {
        type: 'verse',
        value: 1,
      },
      {
        type: 'berry',
        value: 1,
      },
    ],
  },
];

const CARD_OFFERS = [
  {
    id: 'dorudoru',
    name: 'ドルドルの実',
    image: '/saikoro/dorudoru.png',
    cost: { verse: 1 },
    description:
      '所持数の上限を増やす。ベリー＋4枠、ヴァース＋3枠、永久指針＋3枠。',
  },
  {
    id: 'yomiyomi',
    name: 'ヨミヨミの実',
    image: '/saikoro/yomiyomi.png',
    cost: { verse: 2 },
    description:
      '自分のターン開始時、指定した片方のダイスをもう一度振ることができる。マネマネ、天候棒は発動しない',
  },
  {
    id: 'jikijiki',
    name: 'ジキジキの実',
    image: '/saikoro/jikijiki.png',
    cost: { verse: 3 },
    description:
      'プレイヤーを1人指定し、そのプレイヤーが持っている1枚ビブカまたはエクストラの情報を入手する。※1度きり',
  },
  {
    id: 'manemane',
    name: 'マネマネの実',
    image: '/saikoro/manemane.png',
    cost: { verse: 4 },
    description:
      'ダイスの出目を2つマネマネマスに変える。マネマネマスは他人が出したダイスの出目を好きなダイスから1つ指定し、その出目にする。',
  },
  {
    id: 'bakubaku',
    name: 'バクバクの実',
    image: '/saikoro/bakubaku.png',
    cost: { verse: 5 },
    description:
      '毎ターン、回答回数が1回増える。',
  },
  {
    id: 'barabara',
    name: 'バラバラの実',
    image: '/saikoro/barabara.png',
    cost: { verse: 6 },
    description:
      '自分のターン開始時、まだ自分が見えていないエクストラキャラのマスがランダムで3つ見える。',
  },
  {
    id: 'daiaru',
    name: '衝撃貝',
    image: '/saikoro/daiaru.png',
    cost: { eternal: 1 },
    description:
      '毎ターン、ダイスの振り直しを1度だけできる。2枚持ちで2度',
  },
  {
    id: 'takara',
    name: '食糧宝船',
    image: '/saikoro/takara.png',
    cost: { eternal: 2 },
    description:
      '自分のターン、ミニダイスが1個追加で振られる。ミニダイスはベリー3が1面、ベリー2が1面、ベリー1が3面。',
  },
  {
    id: 'smile',
    name: 'SMILE',
    image: '/saikoro/smile.png',
    cost: { eternal: 3 },
    description:
      '毎ターン10％の確率で、出た目の3倍の資源をもらえることがある。2枚持ちで20％',
  },
  {
    id: 'news',
    name: 'ニュース・クー',
    image: '/saikoro/news.png',
    cost: { eternal: 4 },
    description:
      '自分のターン開始時、好きな資源を1つもらう。',
  },
  {
    id: 'tact',
    name: '魔法の天候棒',
    image: '/saikoro/tact.png',
    cost: { eternal: 5 },
    description:
      'ダイスの出目を2つ天候棒マスに変える。天候棒マスは好きな資源を3つ獲得できる。',
  },
  {
    id: 'kuroden',
    name: '黒電伝虫',
    image: '/saikoro/kuroden.png',
    cost: { eternal: 6 },
    description:
      '他人が1枚ビブカの情報を買った時、30％の確率で自分も同じ情報を得られる。2枚持ちで60％',
  },
];

const [cardStocks, setCardStocks] =
  useState(() => {
    const stocks = {};

    CARD_OFFERS.forEach((card) => {
      stocks[card.id] = 2;
    });

    return stocks;
  });

const [selectedCard, setSelectedCard] =
  useState(null);

const [showCardConfirm, setShowCardConfirm] =
  useState(false);

const [cardEffectUsed, setCardEffectUsed] =
  useState({
    yomiyomi: 0,
    daiaru: false,
    jikijiki: false,
  });

const [impactDialPrompt, setImpactDialPrompt] =
  useState(false);

const [impactDialChoosingDie, setImpactDialChoosingDie] =
  useState(false);

const [impactDialRemaining, setImpactDialRemaining] =
  useState(0);

const [impactDialResults, setImpactDialResults] =
  useState({});

const [impactDialRolling, setImpactDialRolling] =
  useState(false);

const [impactDialRollingType, setImpactDialRollingType] =
  useState(null);

const [impactDialDiceRotation, setImpactDialDiceRotation] =
  useState({
    a: { x: 0, y: 0, z: 0 },
    b: { x: 0, y: 0, z: 0 },
  });

const impactDialAnimationIntervalRef = useRef(null);
const impactDialAnimationTimerRef = useRef(null);

const [manemaneSelecting, setManemaneSelecting] =
  useState(false);

const [manemaneSelectedDice, setManemaneSelectedDice] =
  useState([]);

const [manemaneConfirming, setManemaneConfirming] =
  useState(false);

const [manemanePendingFaces, setManemanePendingFaces] =
  useState([]);

const [manemaneChoiceQueue, setManemaneChoiceQueue] =
  useState([]);

const [manemaneChoiceIndex, setManemaneChoiceIndex] =
  useState(0);

const [manemaneCopyOptions, setManemaneCopyOptions] =
  useState([]);

const [manemaneCopySelecting, setManemaneCopySelecting] =
  useState(false);

const [tactSelecting, setTactSelecting] =
  useState(false);

const [tactSelectedDice, setTactSelectedDice] =
  useState([]);

const [tactConfirming, setTactConfirming] =
  useState(false);

const [tactPendingFaces, setTactPendingFaces] =
  useState([]);

const [tactResourceSelecting, setTactResourceSelecting] =
  useState(false);

const [pendingDiceResults, setPendingDiceResults] = useState(null);
const [pendingOnlineDiceEffects, setPendingOnlineDiceEffects] = useState(null);
const [pendingResourceDiceResults, setPendingResourceDiceResults] = useState(null);
const resourceResultsHandledRef = useRef('');
const effectsFinishedKeyRef = useRef('');
const smileNoticeKeyRef = useRef('');

const [tactResourceRemaining, setTactResourceRemaining] =
  useState(0);

const [jikijikiMode, setJikijikiMode] =
  useState(null);

const [jikijikiTargetSeat, setJikijikiTargetSeat] =
  useState(null);

const [jikijikiTargetType, setJikijikiTargetType] =
  useState(null);

const [cardEffectMessage, setCardEffectMessage] =
  useState('');

const [showCardEffectPanel, setShowCardEffectPanel] =
  useState(false);

const [cardEffectTarget, setCardEffectTarget] =
  useState(null);

const [cardEffectSelecting, setCardEffectSelecting] =
  useState(null);

  const getForgeOffer =
    (id) =>
      FORGE_OFFERS.find(
        (offer) =>
          offer.id === id
      ) || null;

  const getForgeFaceText =
    (face) => {
      if (!face) {
        return '';
      }

      if (face.type === 'random') {
        return '?';
      }

      return `×${face.value}`;
    };

  const getForgeResourceName =
    (type) => {
      return (
        RESOURCE_NAMES[type] ||
        type
      );
    };

  const getForgeResourceIcon =
    (type) => {
      if (type === 'random') {
        return null;
      }

      return (
        RESOURCE_ICONS[type] ||
        null
      );
    };

const canSelectForgeOffer =
  (offer) => {
    if (
      !isMyTurn ||
      phase !== 'action' ||
      forgeUsedThisTurn ||
      !offer
    ) {
      return false;
    }

    const stock =
      Number(
        forgeStocks?.[offer.id] || 0
      );

    if (stock <= 0) {
      return false;
    }

    return spendResources(
      myPlayer,
      offer.cost
    );
  };

const handleForgeOfferSelect = (offer) => {
  if (
    !isMyTurn ||
    phase !== 'action' ||
    forgeUsedThisTurn ||
    !canSelectForgeOffer(offer)
  ) {
    return;
  }

      setSelectedForgeOffer(
        offer
      );

      setSelectedForgeDice(
        null
      );

      setShowForgeConfirm(
        false
      );
    };

const handleForgeDiceSelect = (dieType, index) => {
  if (
    !isMyTurn ||
    phase !== 'action' ||
    forgeUsedThisTurn ||
    !selectedForgeOffer
  ) {
    return;
  }

      setSelectedForgeDice({
        dieType,
        index,
      });

      setShowForgeConfirm(
        true
      );
    };

  const handleForgeCancel =
    () => {
      setShowForgeConfirm(
        false
      );

      setSelectedForgeDice(
        null
      );
    };

  const handleForgeClose =
    () => {
      setSelectedForgeOffer(
        null
      );

      setSelectedForgeDice(
        null
      );

      setShowForgeConfirm(
        false
      );
    };

const handleForgeExchange =
  () => {
      if (
        !isMyTurn ||
        phase !== 'action' ||
        forgeUsedThisTurn ||
        forgeSubmitting ||
        !selectedForgeOffer ||
        !selectedForgeDice
      ) {
        return;
      }

      if (
        socketRef.current?.connected &&
        onlineState?.roomId
      ) {
        setForgeSubmitting(true);
        socketRef.current.emit('saikoro:forge-face', {
          roomId: String(onlineState.roomId),
          offerId: selectedForgeOffer.id,
          die: selectedForgeDice.dieType,
          faceIndex: selectedForgeDice.index,
        });
        setMessage('鍛造を処理しています……');
        return;
      }

      const stock =
        Number(
          forgeStocks?.[
            selectedForgeOffer.id
          ] || 0
        );

      if (stock <= 0) {
        handleForgeClose();
        return;
      }

      if (
        !spendResources(
          myPlayer,
          selectedForgeOffer.cost
        )
      ) {
        handleForgeClose();
        return;
      }

      const {
        dieType,
        index,
      } = selectedForgeDice;

      const diceKey =
        dieType === 'A'
          ? 'diceA'
          : 'diceB';

      setPlayers(
        (prev) => {
          const next =
            prev.map(
              (player) => ({
                ...player,

                resources: {
                  ...player.resources,
                },

                diceA:
                  player.diceA.map(
                    (face) => ({
                      ...face,
                    })
                  ),

                diceB:
                  player.diceB.map(
                    (face) => ({
                      ...face,
                    })
                  ),
              })
            );

          const player =
            next[mySeatIndex];

          if (
            !Array.isArray(
              player[diceKey]
            )
          ) {
            return prev;
          }

          if (
            index < 0 ||
            index >=
              player[diceKey].length
          ) {
            return prev;
          }

          const updatedPlayer =
            applyCost(
              player,
              selectedForgeOffer.cost
            );

          let newFace;

if (
  selectedForgeOffer.choice
) {
  newFace = {
    type: 'choice',
    faces: Array.isArray(
      selectedForgeOffer.faces
    )
      ? selectedForgeOffer.faces.map(
          (face) => ({
            ...face,
          })
        )
      : [],
    choices: Array.isArray(
      selectedForgeOffer.choices
    )
      ? selectedForgeOffer.choices.map(
          (choice) =>
            choice.map(
              (face) => ({
                ...face,
              })
            )
        )
      : [],
  };
} else if (
  selectedForgeOffer.faces.length === 1
) {
  newFace = {
    ...selectedForgeOffer.faces[0],
  };
} else {
  newFace = {
    type: 'combo',

    faces:
      selectedForgeOffer.faces.map(
        (face) => ({
          ...face,
        })
      ),
  };
}

          updatedPlayer[diceKey][
            index
          ] = newFace;

          next[mySeatIndex] =
            updatedPlayer;

          return next;
        }
      );

      setForgeStocks(
        (prev) => ({
          ...prev,

          [selectedForgeOffer.id]:
            Math.max(
              0,
              Number(
                prev[
                  selectedForgeOffer.id
                ] || 0
              ) - 1
            ),
        })
      );

setForgeUsedThisTurn(true);

      if (!socketRef.current?.connected) {
        addActionHistory(
          `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}が鍛造で${selectedForgeOffer.id}をサイコロ${dieType}の${index + 1}面に適用`
        );
      }

      setSelectedForgeOffer(
        null
      );

      setSelectedForgeDice(
        null
      );

      setShowForgeConfirm(
        false
      );
    };

  const [answerUsed, setAnswerUsed] =
    useState(false);

const [answerAttempts, setAnswerAttempts] =
  useState(0);

function addActionHistory(
  text
) {
  if (!text) {
    return;
  }

  if (
    socketRef.current?.connected &&
    onlineState?.roomId
  ) {
    socketRef.current.emit('saikoro:history', {
      roomId: String(onlineState.roomId),
      text,
    });
    return;
  }

  setActionHistory(
    (history) => [
      ...history.slice(-99),
      {
        id:
          `${Date.now()}-${Math.random()}`,
        text,
      },
    ]
  );
}



const [takaraRolling, setTakaraRolling] = useState(false);
const [takaraUsedCount, setTakaraUsedCount] = useState(0);
const [takaraResult, setTakaraResult] = useState(null);
const [takaraRotation, setTakaraRotation] = useState({
  x: 0,
  y: 0,
});

const [newsSelecting, setNewsSelecting] = useState(false);

const [newsUsedCount, setNewsUsedCount] = useState(0);

  const [yomiyomiSelecting, setYomiyomiSelecting] =
    useState(false);

const [yomiyomiUsed, setYomiyomiUsed] =
  useState(0);

const [yomiyomiDiceRotation, setYomiyomiDiceRotation] =
  useState({
    a: {
      x: 0,
      y: 0,
      z: 0,
    },
    b: {
      x: 0,
      y: 0,
      z: 0,
    },
  });

  const [yomiyomiRolling, setYomiyomiRolling] =
    useState(false);

  const [yomiyomiRollingType, setYomiyomiRollingType] =
    useState(null);

  const [yomiyomiRollResult, setYomiyomiRollResult] =
    useState(null);

useEffect(() => {
  setYomiyomiUsed(0);
  setYomiyomiSelecting(false);
}, [turnPlayer]);
  
function completeCardPurchaseUi(card) {
  if (!card) return;

  setCardPurchasedThisTurn(true);
  setMessage(`${card.name}を入手しました！`);
  setSelectedCard(null);
  setShowCardConfirm(false);

  if (!socketRef.current?.connected) {
    addActionHistory(
      `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}が「${card.name}」を購入`
    );
  }

  if (card.id === 'jikijiki') {
    setCardEffectUsed((prev) => ({ ...prev, jikijiki: true }));
    setJikijikiTargetSeat(null);
    setJikijikiTargetType(null);
    setJikijikiMode('target');
    setMessage('ジキジキの実：情報を入手するプレイヤーを選択してください。');
  }

  if (card.id === 'manemane') {
    setManemaneSelectedDice([]);
    setManemanePendingFaces([]);
    setManemaneConfirming(false);
    setManemaneSelecting(true);
    setMessage('マネマネの実：マネマネマスにする自分のダイス面を2つ選択してください。');
  }

  if (card.id === 'tact') {
    setTactSelectedDice([]);
    setTactPendingFaces([]);
    setTactConfirming(false);
    setTactSelecting(true);
    setMessage('魔法の天候棒：天候棒マスにする自分のダイス面を2つ選んでください。');
  }
}

const handleCardPurchase =
  () => {
    if (
      !isMyTurn ||
      phase !== 'action' ||
      cardPurchasedThisTurn ||
      !selectedCard
    ) {
      return;
    }

    const stock =
      Number(
        cardStocks?.[
          selectedCard.id
        ] || 0
      );

    if (stock <= 0) {
      window.alert(
        'このカードは売り切れです。'
      );

      setSelectedCard(null);
      setShowCardConfirm(false);

      return;
    }

  
    if (
      !spendResources(
        myPlayer,
        selectedCard.cost
      )
    ) {
      const costNames = {
        berry: 'ベリー',
        verse: 'ヴァース',
        eternal: '永久指針',
      };

      const missingResources =
        Object.entries(
          selectedCard.cost || {}
        )
          .filter(
            ([type, amount]) =>
              Number(
                myPlayer?.resources?.[type] || 0
              ) < Number(amount || 0)
          )
          .map(
            ([type]) =>
              costNames[type] || type
          );

      window.alert(
        missingResources.length > 0
          ? `${missingResources.join('・')}が足りません。`
          : 'カード購入に必要な資源が足りません。'
      );

      return;
    }

    if (
      socketRef.current?.connected &&
      onlineState?.roomId
    ) {
      socketRef.current.emit('saikoro:buy-card', {
        roomId: String(onlineState.roomId),
        cardId: selectedCard.id,
      });
      setMessage(`${selectedCard.name}の購入を処理しています……`);
      return;
    }


    setPlayers((prev) => {
      const next =
        prev.map((player) => ({
          ...player,

          resources: {
            ...player.resources,
          },

          maxResources: {
            ...player.maxResources,
          },

          cards: Array.isArray(
            player.cards
          )
            ? [
                ...player.cards,
              ]
            : [],

          vivreCardInfo: {
            ...(player.vivreCardInfo || {}),
          },

          extraCharacterRevealedIndexes:
            Array.isArray(
              player.extraCharacterRevealedIndexes
            )
              ? [
                  ...player.extraCharacterRevealedIndexes,
                ]
              : [],
        }));

      const player =
        next[mySeatIndex];

      const updatedPlayer =
        applyCost(
          player,
          selectedCard.cost
        );

      updatedPlayer.cards.push({
        id:
          selectedCard.id,

        name:
          selectedCard.name,

        image:
          selectedCard.image,

        description:
          selectedCard.description,
      });

      if (
        selectedCard.id ===
        'dorudoru'
      ) {
        updatedPlayer.maxResources = {
          ...updatedPlayer.maxResources,

          berry:
            Number(
              updatedPlayer.maxResources?.berry ||
                0
            ) + 4,

          verse:
            Number(
              updatedPlayer.maxResources?.verse ||
                0
            ) + 3,

          eternal:
            Number(
              updatedPlayer.maxResources?.eternal ||
                0
            ) + 3,
        };
      }

      next[mySeatIndex] =
        updatedPlayer;

      return next;
    });

    setCardStocks(
      (prev) => ({
        ...prev,

        [selectedCard.id]:
          Math.max(
            0,
            Number(
              prev[
                selectedCard.id
              ] || 0
            ) - 1
          ),
      })
    );

    completeCardPurchaseUi(selectedCard);
  };




function handleManemaneDiceSelect(
  dieType,
  index
) {
  if (
    !manemaneSelecting
  ) {
    return;
  }

  if (
    dieType !== 'A' &&
    dieType !== 'B'
  ) {
    return;
  }

  if (
    !Number.isInteger(index) ||
    index < 0 ||
    index >= 6
  ) {
    return;
  }

  const key =
    `${dieType}-${index}`;

  setManemaneSelectedDice(
    (prev) => {
      const exists =
        prev.some(
          (item) =>
            item.key === key
        );

      if (exists) {
        return prev.filter(
          (item) =>
            item.key !== key
        );
      }

      if (
        prev.length >= 2
      ) {
        return prev;
      }

      return [
        ...prev,
        {
          key,
          dieType,
          index,
        },
      ];
    }
  );
}


function handleManemaneDiceConfirm() {
  if (
    !manemaneSelecting ||
    manemaneSelectedDice.length !== 2 ||
    !myPlayer
  ) {
    return;
  }

  const nextFaces =
    manemaneSelectedDice.map(
      (selected) => ({
        dieType:
          selected.dieType,

        index:
          selected.index,

        face:
          selected.dieType === 'A'
            ? myPlayer.diceA[
                selected.index
              ]
            : myPlayer.diceB[
                selected.index
              ],
      })
    );

  setManemanePendingFaces(
    nextFaces
  );

  setManemaneConfirming(
    true
  );
}



function handleManemaneCancel() {
 setManemaneConfirming(false);
  setManemaneSelectedDice([]);
  setManemanePendingFaces([]);
  setManemaneSelecting(true);
}


function handleManemaneExchange() {
  if (
    manemanePendingFaces.length !== 2 ||
    !myPlayer
  ) {
    return;
  }

  setPlayers(
    (prev) =>
      prev.map(
        (player, playerIndex) => {
          if (
            playerIndex !== mySeatIndex
          ) {
            return player;
          }

          const nextDiceA =
            Array.isArray(
              player.diceA
            )
              ? [
                  ...player.diceA,
                ]
              : [];

          const nextDiceB =
            Array.isArray(
              player.diceB
            )
              ? [
                  ...player.diceB,
                ]
              : [];

          manemanePendingFaces.forEach(
            (selected) => {
              const manemaneFace = {
                type:
                  'manemane',
              };

              if (
                selected.dieType ===
                'A'
              ) {
                nextDiceA[
                  selected.index
                ] =
                  manemaneFace;
              } else {
                nextDiceB[
                  selected.index
                ] =
                  manemaneFace;
              }
            }
          );

          return {
            ...player,
            diceA:
              nextDiceA,
            diceB:
              nextDiceB,
          };
        }
      )
  );

  setManemaneSelecting(
    false
  );

  setManemaneSelectedDice(
    []
  );

  setManemaneConfirming(
    false
  );

  setManemanePendingFaces(
    []
  );

  setMessage(
    'マネマネの実：2つのダイス面をマネマネマスにしました。'
  );
}

function handleTactDiceSelect(dieType, index) {
  if (!tactSelecting) return;
  if (dieType !== 'A' && dieType !== 'B') return;
  if (!Number.isInteger(index) || index < 0 || index >= 6) return;

  const key = `${dieType}-${index}`;

  setTactSelectedDice((prev) => {
    const exists = prev.some((item) => item.key === key);

    if (exists) {
      return prev.filter((item) => item.key !== key);
    }

    if (prev.length >= 2) {
      return prev;
    }

    return [...prev, { key, dieType, index }];
  });
}

function handleTactDiceConfirm() {
  if (
    !tactSelecting ||
    tactSelectedDice.length !== 2 ||
    !myPlayer
  ) {
    return;
  }

  const nextFaces = tactSelectedDice.map((selected) => ({
    dieType: selected.dieType,
    index: selected.index,
    face:
      selected.dieType === 'A'
        ? myPlayer.diceA[selected.index]
        : myPlayer.diceB[selected.index],
  }));

  setTactPendingFaces(nextFaces);
  setTactConfirming(true);
}


function handleTactCancel() {
  setTactConfirming(false);
  setTactSelectedDice([]);
  setTactPendingFaces([]);
  setTactSelecting(true);
}

function handleTactExchange() {
  if (tactPendingFaces.length !== 2 || !myPlayer) {
    return;
  }

  setPlayers((prev) =>
    prev.map((player, playerIndex) => {
      if (playerIndex !== mySeatIndex) {
        return player;
      }

      const nextDiceA = Array.isArray(player.diceA)
        ? [...player.diceA]
        : [];

      const nextDiceB = Array.isArray(player.diceB)
        ? [...player.diceB]
        : [];

      tactPendingFaces.forEach((selected) => {
        const tactFace = { type: 'tact' };

        if (selected.dieType === 'A') {
          nextDiceA[selected.index] = tactFace;
        } else {
          nextDiceB[selected.index] = tactFace;
        }
      });

      return {
        ...player,
        diceA: nextDiceA,
        diceB: nextDiceB,
      };
    })
  );

  setTactSelecting(false);
  setTactSelectedDice([]);
  setTactConfirming(false);
  setTactPendingFaces([]);

  setMessage('魔法の天候棒：2つのダイス面を天候棒マスに変更しました。');
}

function handleManemaneCopySelect(option) {
  if (
    !manemaneCopySelecting ||
    !option?.result
  ) {
    return;
  }

  const result = option.result;

  if (result.type === 'manemane') {
    return;
  }

  if (
    socketRef.current?.connected &&
    onlineState?.roomId
  ) {
    socketRef.current.emit('saikoro:manemane-copy', {
      roomId: String(onlineState.roomId),
      targetSeat: option.seat,
      die: option.dieType,
    });
  } else {
    setPlayers((prev) =>
      prev.map((player, index) => {
        if (index !== mySeatIndex) {
          return player;
        }

        return addResource(
          player,
          result.type,
          result.value
        );
      })
    );

    addActionHistory(
      `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がマネマネでプレイヤー${option.seat + 1}のダイス${option.dieType}をコピー`
    );
  }

  const nextChoiceIndex =
    manemaneChoiceIndex + 1;

  const totalChoices =
    manemaneChoiceQueue.length;

  if (nextChoiceIndex < totalChoices) {
    setManemaneChoiceIndex(nextChoiceIndex);

    setMessage(
      `マネマネマス：${nextChoiceIndex + 1}回目の面を選択してください。`
    );

    return;
  }

  setManemaneCopySelecting(false);
  setManemaneCopyOptions([]);
  setManemaneChoiceQueue([]);
  setManemaneChoiceIndex(0);

  setMessage(
    'マネマネマスの効果で資源を獲得しました。'
  );

  finishDicePhase(allDiceResults);
}
function handleJikijikiTargetSelect(
  targetSeat
) {
  if (
    !isMyTurn ||
    phase !== 'action' ||
    jikijikiMode !== 'target'
  ) {
    return;
  }

  const seat =
    Number(
      targetSeat
    );

  if (
    !Number.isInteger(
      seat
    ) ||
    seat < 0 ||
    seat >= players.length ||
    seat === mySeatIndex
  ) {
    return;
  }

  const targetPlayer =
    players.find(
      (player) => Number(player?.seat) === seat
    );

  if (
    !targetPlayer
  ) {
    return;
  }

  setJikijikiTargetSeat(
    seat
  );

  setJikijikiTargetType(
    null
  );

  setJikijikiMode(
    'type'
  );

  setMessage(
    `${targetPlayer.name}から取得する情報の種類を選択してください。`
  );
}


function handleJikijikiTypeSelect(
  type
) {
  if (
    !isMyTurn ||
    phase !== 'action' ||
    jikijikiMode !== 'type'
  ) {
    return;
  }

  const seat =
    Number(
      jikijikiTargetSeat
    );

  const targetPlayer =
    players.find(
      (player) => Number(player?.seat) === seat
    );

  if (
    !targetPlayer
  ) {
    return;
  }

  if (
    type !== 'vivre' &&
    type !== 'extra'
  ) {
    return;
  }

  if (
    type === 'vivre'
  ) {
    const info =
      targetPlayer.vivreCardInfo ||
      {};

    const hasInfo =
      Object.keys(
        info
      ).some(
        (key) => {
          const value =
            info[key];

          if (
            Array.isArray(
              value
            )
          ) {
            return (
              value.length >
              0
            );
          }

          return (
            value !==
              undefined &&
            value !== null &&
            value !== ''
          );
        }
      );

    if (
      !hasInfo
    ) {
      setMessage(
        `${targetPlayer.name}は、まだ1枚ビブカの情報を持っていません。`
      );

      return;
    }
  }


  if (
    type === 'extra'
  ) {
    const sourceIndexes = [
      ...new Set(
        (
          Array.isArray(
            targetPlayer.extraCharacterRevealedIndexes
          )
            ? targetPlayer.extraCharacterRevealedIndexes
            : []
        ).map(Number)
          .filter(Number.isInteger)
      ),
    ];

    setPlayers((prev) => {
      const next = [...prev];
      const me = next[mySeatIndex];

      if (!me) {
        return prev;
      }

      const myIndexes =
        Array.isArray(
          me.extraCharacterRevealedIndexes
        )
          ? me.extraCharacterRevealedIndexes.map(Number)
          : [];

      next[mySeatIndex] = {
        ...me,
        extraCharacterRevealedIndexes: [
          ...new Set([
            ...myIndexes,
            ...sourceIndexes,
          ]),
        ].sort((a, b) => a - b),
      };

      return next;
    });

    setMessage(
      sourceIndexes.length > 0
        ? `${targetPlayer.name}の公開済みエクストラ情報を${sourceIndexes.length}文字コピーしました。`
        : `${targetPlayer.name}にはコピーできる公開済み文字がありません。`
    );

    if (sourceIndexes.length > 0) {
      addActionHistory(
        `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がジキジキの実で${targetPlayer.name}のエクストラ情報をコピー`
      );
    }
  }

  if (
    type === 'vivre'
  ) {
    setPlayers((prev) => {
      const next = [...prev];

      if (!next[mySeatIndex]) {
        return prev;
      }

      next[mySeatIndex] = {
        ...next[mySeatIndex],
        vivreCardInfo: {
          ...(targetPlayer.vivreCardInfo || {}),
        },
      };

      return next;
    });

    setMessage(
      `${targetPlayer.name}の1枚ビブカ情報をコピーしました。`
    );

    addActionHistory(
      `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がジキジキの実で${targetPlayer.name}のビブカ情報をコピー`
    );
  }


  setJikijikiMode(
    null
  );

  setJikijikiTargetSeat(
    null
  );

  setJikijikiTargetType(
    null
  );
}


function cancelJikijiki() {
  setJikijikiMode(
    null
  );

  setJikijikiTargetSeat(
    null
  );

  setJikijikiTargetType(
    null
  );

  setMessage(
    'ジキジキの実の使用を終了しました。'
  );
}

function handleTakaraUse() {
  if (
    !isMyTurn ||
    phase !== 'action' ||
    takaraRolling
  ) {
    return;
  }

  const takaraCount =
    (myPlayer?.cards || []).filter(
      (card) => card?.id === 'takara'
    ).length;

  if (
    takaraCount <= 0 ||
    takaraUsedCount >= takaraCount
  ) {
    return;
  }

  // 先に使用済みにして連打を防ぐ
  setTakaraUsedCount((prev) => prev + 1);

  const roll = Math.floor(Math.random() * 5);
  const gold =
    roll === 0 ? 3 :
    roll === 1 ? 2 :
    1;

  setTakaraRolling(true);
  setTakaraResult(null);

  setMessage('食糧宝船のミニダイスを振っています……');

  setTimeout(() => {
    setPlayers((prev) => {
      return prev.map((player, index) => {
        if (index !== mySeatIndex) {
          return player;
        }

        const currentBerry =
          Number(player.resources?.berry || 0);

        const maxBerry =
          Number(player.maxResources?.berry || 0);

        const actualGain =
          Math.max(
            0,
            Math.min(gold, maxBerry - currentBerry)
          );

        return {
          ...player,
          resources: {
            ...player.resources,
            berry: currentBerry + actualGain,
          },
        };
      });
    });

    setTakaraResult(gold);
    setTakaraRolling(false);

    setMessage(
      `食糧宝船のミニダイス！ベリーを${gold}個獲得しました。`
    );
    addActionHistory(
      `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}が食糧宝船でベリーを${gold}個獲得`
    );
  }, 1500);
}

function handleYomiyomiUse() {
  if (
    !myPlayer ||
    !Array.isArray(
      myPlayer.cards
    )
  ) {
    return;
  }

  const yomiyomiCount =
    myPlayer.cards.filter(
      (card) =>
        card?.id ===
        'yomiyomi'
    ).length;

  if (
    yomiyomiCount <= 0 ||
    yomiyomiUsed >=
      yomiyomiCount ||
    phase !== 'action' ||
    !isMyTurn
  ) {
    return;
  }

  setYomiyomiSelecting(
    true
  );

  setMessage(
    `ヨミヨミの実：振り直すダイスを選択してください。（残り${
      yomiyomiCount -
      yomiyomiUsed
    }回）`
  );
}




function handleNewsUse(resource) {
  if (
    !isMyTurn ||
    phase !== 'action' ||
    newsSelecting === false
  ) {
    return;
  }

  const newsCount =
    (myPlayer?.cards || []).filter(
      (card) => card?.id === 'news'
    ).length;

  if (
    newsCount <= 0 ||
    newsUsedCount >= newsCount
  ) {
    return;
  }

  const allowedResources = [
    'berry',
    'verse',
    'eternal',
  ];

  if (!allowedResources.includes(resource)) {
    return;
  }

  const current =
    Number(myPlayer?.resources?.[resource] || 0);

  const max =
    Number(myPlayer?.maxResources?.[resource] || 0);

  if (current >= max) {
    setMessage('この資源は所持上限に達しています。');
    return;
  }

  setNewsUsedCount((prev) => prev + 1);

  setPlayers((prev) =>
    prev.map((player, index) => {
      if (index !== mySeatIndex) {
        return player;
      }

      const playerCurrent =
        Number(player.resources?.[resource] || 0);

      const playerMax =
        Number(player.maxResources?.[resource] || 0);

      return {
        ...player,
        resources: {
          ...player.resources,
          [resource]: Math.min(
            playerMax,
            playerCurrent + 1
          ),
        },
      };
    })
  );

  const resourceNames = {
    berry: 'ベリー',
    verse: 'ヴァース',
    eternal: '永久指針',
  };

  setNewsSelecting(false);

  setMessage(
    `ニュース・クーで${resourceNames[resource]}を1個獲得しました！`
  );
  addActionHistory(
    `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がニュース・クーで${resourceNames[resource]}を1個獲得`
  );
}


function handleTactResourceUse(resource) {
  if (
    !['dice', 'action'].includes(phase) ||
    !tactResourceSelecting ||
    tactResourceRemaining <= 0
  ) {
    return;
  }

  const allowedResources = [
    'berry',
    'verse',
    'eternal',
  ];

  if (!allowedResources.includes(resource)) {
    return;
  }

  const current = Number(
    myPlayer?.resources?.[resource] || 0
  );

  const max = Number(
    myPlayer?.maxResources?.[resource] || 0
  );

  if (current >= max) {
    setMessage('その資源は所持上限に達しています。');
    return;
  }

  const gained = Math.min(3, max - current);

  setPlayers((prev) =>
    prev.map((player, index) => {
      if (index !== mySeatIndex) {
        return player;
      }

      const playerCurrent = Number(
        player.resources?.[resource] || 0
      );

      const playerMax = Number(
        player.maxResources?.[resource] || 0
      );

      return {
        ...player,
        resources: {
          ...player.resources,
          [resource]: Math.min(
            playerMax,
            playerCurrent + gained
          ),
        },
      };
    })
  );

  const resourceNames = {
    berry: 'ベリー',
    verse: 'ヴァース',
    eternal: '永久指針',
  };

  const remaining = tactResourceRemaining - 1;

  addActionHistory(
    `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}が魔法の天候棒で${resourceNames[resource]}を${gained}個獲得`
  );

  setTactResourceRemaining(remaining);

  if (remaining <= 0) {
    setTactResourceSelecting(false);

    setMessage(
      `魔法の天候棒で${resourceNames[resource]}を${gained}個獲得しました。資源選択が完了しました。`
    );

    const results = pendingDiceResults;

    setPendingDiceResults(null);

    if (results) {
      setTimeout(() => {
        finishDiceRollAfterTact(results);
      }, 300);
    }
  } else {
    setMessage(
      `魔法の天候棒で${resourceNames[resource]}を${gained}個獲得しました。残り${remaining}回、資源を選んでください。`
    );
  }
}




function handleYomiyomiReroll(
  diceType
) {
const yomiyomiCount =
  Array.isArray(
    myPlayer?.cards
  )
    ? myPlayer.cards.filter(
        (card) =>
          card?.id ===
          'yomiyomi'
      ).length
    : 0;

if (
  yomiyomiUsed >=
    yomiyomiCount ||
  !yomiyomiSelecting ||
  yomiyomiRolling ||
  !myPlayer ||
  !isMyTurn
) {
  return;
}

  const dice =
    diceType === 'a'
      ? myPlayer.diceA
      : myPlayer.diceB;

  if (
    !Array.isArray(dice) ||
    dice.length !== 6
  ) {
    return;
  }

  // 実際の出目はここで1回だけ決める
  const result =
    rollDice(dice);

  if (!result) {
    return;
  }

  // どちらのダイスを振るか記録
  setYomiyomiRollingType(
    diceType
  );

  setYomiyomiSelecting(
    false
  );

  setYomiyomiRollResult(
    result
  );

  setYomiyomiRolling(
    true
  );

  setMessage(
    `ヨミヨミの実でダイス${
      diceType === 'a'
        ? 'A'
        : 'B'
    }を振り直しています……`
  );

  let tick = 0;

  /*
   * 通常のダイスと同じように
   * 90msごとに回転させる
   */
  const interval =
    setInterval(() => {
      tick += 1;

      setYomiyomiDiceRotation(
        (prev) => ({
          ...prev,

          [diceType]: {
            x:
              tick * 55 +
              Math.random() * 40,

            y:
              tick * 65 +
              Math.random() * 40,

            z:
              Math.random() * 40 -
              20,
          },
        })
      );
    }, 90);

  /*
   * 通常のダイスロールと同じように
   * 少し回したあと停止
   */
  setTimeout(() => {
    clearInterval(
      interval
    );

    /*
     * 選択したダイスだけ
     * 回転を0に戻す。
     *
     * Dice3D側では rolling=false
     * ＋ result.index によって
     * 実際に出た面を正面にする。
     */
    setYomiyomiDiceRotation(
      (prev) => ({
        ...prev,

        [diceType]: {
          x: 0,
          y: 0,
          z: 0,
        },
      })
    );

    /*
     * 実際のゲーム結果を反映
     */
    if (
      socketRef.current?.connected &&
      onlineState?.roomId
    ) {
      socketRef.current.emit('saikoro:yomiyomi-reroll', {
        roomId: String(onlineState.roomId),
        die: diceType,
        result,
      });
    } else {
      setPlayers(
        (prev) =>
          prev.map(
            (player, index) => {
              if (index !== mySeatIndex) {
                return player;
              }

              let next = {
                ...player,
                diceResult: {
                  ...(player.diceResult || {}),
                  [diceType]: result,
                },
              };

              next = addResource(
                next,
                result.type,
                result.value
              );

              return next;
            }
          )
      );
    }

    setYomiyomiRolling(
      false
    );

    setYomiyomiRollingType(
      null
    );

setYomiyomiUsed(
  (prev) =>
    prev + 1
);

    setMessage(
      `ヨミヨミの実でダイス${
        diceType === 'a'
          ? 'A'
          : 'B'
      }を振り直しました。`
    );

    if (!socketRef.current?.connected) {
      addActionHistory(
        `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がヨミヨミの実でダイス${diceType.toUpperCase()}を振り直しました（${RESOURCE_NAMES[result.type] || result.type} ${result.value ?? ''}）`
      );
    }
  }, 1800);
}

  const [winner, setWinner] =
    useState(null);

  const [lastAnswer, setLastAnswer] =
    useState(null);

  const mySeatIndex =
    mySeat == null || !Number.isInteger(Number(mySeat))
      ? 0
      : Number(mySeat);

  const myPlayer =
    players.find(
      (player) => Number(player.seat) === mySeatIndex
    ) || players[0];

  const diceDisplayPlayer =
    players.find(
      (player) =>
        Number(player.seat) === Number(mySeat)
    ) || myPlayer;

  const currentPlayer =
    players[turnPlayer];

const isMyTurn =
(
socketRef.current?.connected &&
onlineState?.roomId
? Number(turnPlayer) === Number(mySeat)
: Number(turnPlayer) === 0
) &&
(
phase === 'action' ||
phase === 'answer'
);

useEffect(() => {
  if (
    !socketConnected ||
    !onlineState?.started ||
    !onlineState?.roomId ||
    !myPlayer
  ) {
    return;
  }

  const playerState = {
    resources: myPlayer.resources,
    maxResources: myPlayer.maxResources,
    diceA: myPlayer.diceA,
    diceB: myPlayer.diceB,
    cards: myPlayer.cards,
    extraCharacterInfo: myPlayer.extraCharacterInfo,
    extraCharacterRevealedIndexes: myPlayer.extraCharacterRevealedIndexes,
    extraSpecifiedCount: myPlayer.extraSpecifiedCount,
    extraRandomCount: myPlayer.extraRandomCount,
    extraCharacterCount: myPlayer.extraCharacterCount,
    vivreCardInfo: myPlayer.vivreCardInfo,
    vivreCardCount: myPlayer.vivreCardCount,
  };
  const syncKey = `${onlineState.roomId}:${JSON.stringify(playerState)}`;

  if (playerStateSyncKeyRef.current === syncKey) {
    return;
  }

  playerStateSyncKeyRef.current = syncKey;
  socketRef.current?.emit('saikoro:player-state', {
    roomId: String(onlineState.roomId),
    playerState,
  });
}, [
  myPlayer,
  onlineState?.roomId,
  onlineState?.started,
  socketConnected,
]);


  const currentCardProfile =
    getCardProfile(
      currentVivreCard
    );

useEffect(() => {
  const isActionButtonVisible =
    phase === 'action' &&
    isMyTurn;

  if (!isActionButtonVisible) {
    barabaraWasActionVisibleRef.current = false;
    return;
  }

  // ボタンが表示されたままの再描画では発動しない
  if (barabaraWasActionVisibleRef.current) {
    return;
  }

  // 今回の手番でボタンが表示されたことを記録
  barabaraWasActionVisibleRef.current = true;

  const barabaraCount =
    Array.isArray(myPlayer?.cards)
      ? myPlayer.cards.filter(
          (card) => card?.id === 'barabara'
        ).length
      : 0;

  if (barabaraCount === 0) {
    return;
  }

  const hiddenIndexes =
    getExtraCharacterHiddenIndexes(0);

  const revealCount = Math.min(
    barabaraCount * 3,
    hiddenIndexes.length
  );

  if (revealCount === 0) {
    setMessage(
      'バラバラの実：公開できるマスがありません。'
    );
    return;
  }

  const shuffledIndexes = [
    ...hiddenIndexes,
  ];

  for (
    let i = shuffledIndexes.length - 1;
    i > 0;
    i--
  ) {
    const j = Math.floor(
      Math.random() * (i + 1)
    );

    const temp = shuffledIndexes[i];

    shuffledIndexes[i] = shuffledIndexes[j];
    shuffledIndexes[j] = temp;
  }

  const selectedIndexes =
    shuffledIndexes.slice(0, revealCount);

  setPlayers((prev) => {
    const next = prev.map((player) => ({
      ...player,
      extraCharacterRevealedIndexes:
        Array.isArray(
          player.extraCharacterRevealedIndexes
        )
          ? [...player.extraCharacterRevealedIndexes]
          : [],
    }));

    if (!next[mySeatIndex]) {
      return prev;
    }

    const revealedSet = new Set(
      next[mySeatIndex].extraCharacterRevealedIndexes
    );
    const newIndexes = selectedIndexes.filter(
      (index) => !revealedSet.has(index)
    );

    next[mySeatIndex].extraCharacterRevealedIndexes = [
      ...next[mySeatIndex].extraCharacterRevealedIndexes,
      ...newIndexes,
    ];

    return next;
  });

  setExtraCharacterBoard((prev) =>
    prev.map((item) =>
      selectedIndexes.includes(item.index)
        ? {
            ...item,
            revealed: true,
          }
        : item
    )
  );

  setMessage(
    `バラバラの実を${barabaraCount}個所持！エクストラキャラのマスを${revealCount}つ公開しました。`
  );
}, [
  phase,
  isMyTurn,
  myPlayer?.cards,
]);

const myExtraCharacterRevealedIndexes =
  new Set(
    Array.isArray(
      myPlayer?.extraCharacterRevealedIndexes
    )
      ? myPlayer.extraCharacterRevealedIndexes
      : []
  );

const infoSummary =
  useMemo(
    () =>
      getCardPublicSummary(
        currentVivreCard,
        myPlayer?.vivreCardInfo
      ),
    [
      currentVivreCard,
      myPlayer?.vivreCardInfo,
    ]
  );

  const getExtraCharacterHiddenIndexes = (
  seat = 0
) => {
  const player =
    players[seat];

  const revealedIndexes =
    new Set(
      Array.isArray(
        player?.extraCharacterRevealedIndexes
      )
        ? player.extraCharacterRevealedIndexes
        : []
    );

  return extraCharacterBoard
    .filter(
      (item) =>
        !revealedIndexes.has(
          item.index
        )
    )
    .map(
      (item) =>
        item.index
    );
};

  const getExtraCharacterPurchaseCost = (
    purchaseType
  ) => {
    switch (purchaseType) {
      case 'berry3':
        return {
          berry: 3,
          verse: 0,
          eternal: 0,
        };

      case 'berry5Symbols':
        return {
          berry: 5,
          verse: 0,
          eternal: 0,
        };

      case 'berry7':
        return {
          berry: 7,
          verse: 0,
          eternal: 0,
        };

      case 'verse2':
        return {
          berry: 0,
          verse: 2,
          eternal: 0,
        };

      case 'eternal2':
        return {
          berry: 0,
          verse: 0,
          eternal: 2,
        };

      default:
        return null;
    }
  };

  const revealExtraCharacterIndex = (
  index,
  seat = 0
) => {
  if (
    !Number.isInteger(index)
  ) {
    return false;
  }

  const player =
    players[seat];

  if (!player) {
    return false;
  }

  const alreadyRevealed =
    Array.isArray(
      player.extraCharacterRevealedIndexes
    ) &&
    player.extraCharacterRevealedIndexes.includes(
      index
    );

  if (
    alreadyRevealed
  ) {
    return false;
  }

  updatePlayer(
    seat,
    (current) => ({
      ...current,

      extraCharacterRevealedIndexes: [
        ...(Array.isArray(
          current.extraCharacterRevealedIndexes
        )
          ? current.extraCharacterRevealedIndexes
          : []),

        index,
      ],
    })
  );

  return true;
};


  const handleExtraCharacterPurchase = (
    purchaseType
  ) => {
    if (
      !extraCharacter ||
      !Array.isArray(
        extraCharacterBoard
      )
    ) {
      return;
    }

    const hiddenIndexes =
      getExtraCharacterHiddenIndexes();

    if (
      hiddenIndexes.length === 0
    ) {
      window.alert(
        'すべての文字が公開されています。'
      );
      return;
    }

    const cost =
      getExtraCharacterPurchaseCost(
        purchaseType
      );

    if (!cost) {
      return;
    }

    const currentPlayer =
      myPlayer;

    if (!currentPlayer) {
      return;
    }

    if (purchaseType === 'berry5Symbols') {
      const revealedIndexes = new Set(
        Array.isArray(
          currentPlayer.extraCharacterRevealedIndexes
        )
          ? currentPlayer.extraCharacterRevealedIndexes
          : []
      );
      const hiddenSymbolIndexes =
        extraCharacterBoard
          .filter(
            (item) =>
              isExtraSymbol(item.char) &&
              !revealedIndexes.has(item.index)
          )
          .map((item) => item.index);

      if (hiddenSymbolIndexes.length === 0) {
        window.alert(
          '公開できる記号がありません。'
        );
        return;
      }

      if (!spendResources(currentPlayer, cost)) {
        window.alert(
          '必要な資源が足りません。'
        );
        return;
      }

      setPlayers((prev) => {
        const next = prev.map((player) => ({
          ...player,
          resources: {
            ...player.resources,
          },
          extraCharacterRevealedIndexes: Array.isArray(
            player.extraCharacterRevealedIndexes
          )
            ? [...player.extraCharacterRevealedIndexes]
            : [],
        }));
        const player = next[mySeatIndex];

        if (!player) {
          return prev;
        }

        next[mySeatIndex] = {
          ...applyCost(player, cost),
          extraSpecifiedCount:
            Number(player.extraSpecifiedCount || 0) +
            hiddenSymbolIndexes.length,
          extraCharacterRevealedIndexes: [
            ...player.extraCharacterRevealedIndexes,
            ...hiddenSymbolIndexes,
          ],
        };

        return next;
      });

      setExtraCharacterPurchaseMode(null);
      setExtraCharacterSelecting(false);
      setShowExtraCharacterShop(false);
      setMessage(
        `ベリー5を使って、記号を${hiddenSymbolIndexes.length}文字公開しました。`
      );
      addActionHistory(
        `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がエクストラの記号を全公開（ベリー5）`
      );
      return;
    }

    if (
      !spendResources(
        currentPlayer,
        cost
      )
    ) {
      window.alert(
        '必要な資源が足りません。'
      );
      return;
    }

    /*
     * ベリー3：
     * ランダムで1文字公開
     */
    if (
      purchaseType === 'berry3'
    ) {
      const randomIndex =
        randomChoice(
          hiddenIndexes
        );

      if (
        randomIndex == null
      ) {
        return;
      }

      setPlayers(
        (prev) => {
          const next =
            prev.map(
              (player) => ({
                ...player,
                resources: {
                  ...player.resources,
                },
              })
            );

          next[mySeatIndex] =
            applyCost(
              next[mySeatIndex],
              cost
            );


      next[mySeatIndex] = {
        ...next[mySeatIndex],
        extraRandomCount:
          Number(
            next[mySeatIndex].extraRandomCount || 0
          ) + 1,
        extraCharacterRevealedIndexes: [
          ...(
            Array.isArray(
              next[mySeatIndex].extraCharacterRevealedIndexes
            )
              ? next[mySeatIndex].extraCharacterRevealedIndexes
              : []
          ),
          randomIndex,
        ],
      };



          return next;
        }
      );


      setExtraCharacterPurchaseMode(
        null
      );

      setExtraCharacterSelecting(
        false
      );

      setShowExtraCharacterShop(
        false
      );

      setMessage(
        'エクストラキャラをランダムで1文字公開しました。'
      );

      addActionHistory(
        `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がエクストラ情報をランダム購入（ベリー3）`
      );

      return;
    }

    /*
     * ベリー7 / ヴァース2 / 永久指針2：
     * 購入後、公開する位置を選択
     */
    if (
      purchaseType === 'berry7' ||
      purchaseType === 'verse2' ||
      purchaseType === 'eternal2'
    ) {
      setExtraCharacterPurchaseMode(
        purchaseType
      );

      setExtraCharacterSelecting(
        true
      );

      setShowExtraCharacterShop(
        false
      );

      return;
    }
  };

  const handleExtraCharacterSelectPosition = (
    index
  ) => {
    if (
      !extraCharacterPurchaseMode ||
      !extraCharacterSelecting
    ) {
      return;
    }

    const item =
      extraCharacterBoard.find(
        (entry) =>
          entry.index === index
      );

    if (
      !item ||
      item.revealed
    ) {
      return;
    }

    const cost =
      getExtraCharacterPurchaseCost(
        extraCharacterPurchaseMode
      );

    if (!cost) {
      return;
    }

    const currentPlayer =
      myPlayer;

    if (!currentPlayer) {
      return;
    }

    if (
      !spendResources(
        currentPlayer,
        cost
      )
    ) {
      window.alert(
        '必要な資源が足りません。'
      );
      return;
    }

  setPlayers(
  (prev) => {
    const next =
      prev.map(
        (player) => ({
          ...player,
          resources: {
            ...player.resources,
          },
          extraCharacterRevealedIndexes:
            Array.isArray(
              player.extraCharacterRevealedIndexes
            )
              ? [
                  ...player.extraCharacterRevealedIndexes,
                ]
              : [],
        })
      );

    next[mySeatIndex] =
      applyCost(
        next[mySeatIndex],
        cost
      );

    const previousIndexes =
      Array.isArray(
        next[mySeatIndex]
          .extraCharacterRevealedIndexes
      )
        ? next[mySeatIndex]
            .extraCharacterRevealedIndexes
        : [];

    next[mySeatIndex] = {
      ...next[mySeatIndex],

      extraSpecifiedCount:
        Number(
          next[mySeatIndex]
            .extraSpecifiedCount ||
          0
        ) + 1,

      extraCharacterRevealedIndexes:
        previousIndexes.includes(
          index
        )
          ? previousIndexes
          : [
              ...previousIndexes,
              index,
            ],
    };

    return next;
  }
);

    setExtraCharacterBoard(
      (prev) =>
        prev.map(
          (entry) =>
            entry.index === index
              ? {
                  ...entry,
                  revealed: true,
                }
              : entry
        )
    );

    const purchaseName =
      extraCharacterPurchaseMode ===
      'berry7'
        ? 'ベリー7'
        : extraCharacterPurchaseMode ===
          'verse2'
        ? 'ヴァース2'
        : '永久指針2';

    /*
     * 位置選択モードを終了
     */
    setExtraCharacterPurchaseMode(
      null
    );

    setExtraCharacterSelecting(
      false
    );

    /*
     * 「エクストラキャラの情報を購入」
     * 画面を閉じる
     */
    setShowExtraCharacterShop(
      false
    );

    setMessage(
      `${purchaseName}を使って、選択した文字を公開しました。`
    );

    addActionHistory(
      `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がエクストラ情報を指定購入（${purchaseName}、${item.char}）`
    );
  };

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      try {
        setLoading(true);
        setLoadError('');

        const loaded =
          await loadSaikoroVivreProfiles();

        if (
          cancelled
        ) {
          return;
        }

        if (
          !Array.isArray(loaded) ||
          loaded.length === 0
        ) {
          throw new Error(
            'profile2.xlsx のビブカデータがありません。'
          );
        }

        setProfiles(
          loaded
        );

        const first =
          chooseNewVivreCard(
            loaded,
            []
          );

        
setCurrentVivreCard(
  first
);

setPhase('setup');

setMessage(
  'ゲーム設定を選んで、ゲームを開始してください。'
);
      } catch (error) {
        console.error(
          '看板たぬき profile2.xlsx load failed',
          error
        );

        if (
          !cancelled
        ) {
          setLoadError(
            error?.message ||
              'ビブカデータの読み込みに失敗しました。'
          );

          setPhase(
            'error'
          );
        }
      } finally {
        if (
          !cancelled
        ) {
          setLoading(false);
        }
      }
    }

    loadData();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function loadExtraCharacters() {
      try {
        const response =
          await fetch(
            '/api/extra-character',
            {
              cache: 'no-store',
            }
          );

        if (!response.ok) {
          throw new Error(
            `extra-character API error: ${response.status}`
          );
        }

        const data =
          await response.json();

        if (
          !data?.success ||
          !Array.isArray(
            data.characters
          ) ||
          data.characters.length === 0
        ) {
          throw new Error(
            'エクストラキャラデータがありません。'
          );
        }

        if (cancelled) {
          return;
        }

        setExtraCharacters(
          data.characters
        );
      } catch (error) {
        console.error(
          '看板たぬき extra.xlsx load failed',
          error
        );
      }
    }

    loadExtraCharacters();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (
      !Array.isArray(
        extraCharacters
      ) ||
      extraCharacters.length === 0
    ) {
      return;
    }

    const character =
      randomChoice(
        extraCharacters
      );

    if (!character) {
      return;
    }

    setExtraCharacter(
      character
    );

    const description =
      String(
        character?.description ||
          ''
      );

setExtraCharacterBoard(
  createExtraCharacterBoard(
    description
  )
);

setPlayers(
  (prev) =>
    prev.map(
      (player) => ({
        ...player,

        extraCharacterRevealedIndexes: [],
      })
    )
);
  }, [extraCharacters]);

  function chooseNewVivreCard(
    list,
    usedIds
  ) {
    const candidates =
      list.filter(
        (profile) => {
          const id =
            String(
              profile?.id ??
                profile?.number ??
                profile?.name ??
                ''
            );

          return !usedIds.includes(
            id
          );
        }
      );

    const source =
      candidates.length
        ? candidates
        : list;

    const profile =
      randomChoice(
        source
      );

    if (!profile) {
      return null;
    }

    const card =
      createVivreCardState(
        profile
      );

    return {
      ...card,

      revealedInfo: {
        ...createInitialInfoState(),
        ...(card?.revealedInfo || {}),
      },

      cardInstanceId:
        `${String(
          profile?.id ??
            profile?.number ??
            profile?.name ??
            'card'
        )}-${Date.now()}-${Math.random()}`,
    };
  }

  function updatePlayer(
    seat,
    updater
  ) {
    setPlayers(
      (prev) =>
        prev.map(
          (player) =>
            player.seat === seat
              ? updater(player)
              : player
        )
    );
  }

useEffect(() => {
  let cancelled = false;
  let currentSocket = null;

  async function connectSaikoro() {
    const params = new URLSearchParams(
      window.location.search
    );

    const roomId = String(
      params.get('room') || ''
    )
      .replace(/\D/g, '')
      .slice(0, 4);

    if (roomId.length !== 4) {
      setOnlineError(
        '部屋番号を取得できません。フリールームから入り直してください。'
      );
      return;
    }

    try {
      const response = await fetch('/api/me', {
        cache: 'no-store',
      });

      if (!response.ok) {
        throw new Error(
          'ユーザー情報を取得できませんでした。'
        );
      }

      const data = await response.json();

      const user =
        data?.user ??
        data?.me ??
        data ??
        null;

      if (!user) {
        throw new Error(
          'ログイン情報を取得できませんでした。'
        );
      }

      if (cancelled) return;

      const userId = String(
        user.id ??
        user.userId ??
        user.user_id ??
        ''
      );

      const name = String(
        user.display_name ??
        user.username ??
        user.name ??
        ''
      ).trim();

      if (!userId && !name) {
        throw new Error(
          'プレイヤーを識別できませんでした。'
        );
      }

      const url =
        process.env.NEXT_PUBLIC_SOCKET_URL ||
        `${window.location.protocol}//${window.location.hostname}:4000`;

      const socket = io(url, {
        transports: ['websocket'],
      });

      currentSocket = socket;
      socketRef.current = socket;

      socket.on('connect', () => {
        if (cancelled) return;

        setSocketConnected(true);
        setOnlineError('');

const playerSocketId =
  new URLSearchParams(window.location.search).get('playerSocketId') || '';

socket.emit('saikoro:join', {
  roomId,
  userId,
  name,
  playerSocketId,
});
      });

      socket.on('disconnect', () => {
        if (cancelled) return;

        setSocketConnected(false);
        setForgeSubmitting(false);
      });

      socket.on('connect_error', (error) => {
        if (cancelled) return;

        console.error(
          '[saikoro] socket connection error',
          error
        );

        setOnlineError(
          'サーバーに接続できませんでした。'
        );
      });

      socket.on('saikoro:error', (payload) => {
        if (cancelled) return;

        const errorMessage = String(
          payload?.message ||
          '看板たぬきでエラーが発生しました。'
        );

        console.error(
          '[saikoro] server error',
          errorMessage
        );

        setOnlineError(errorMessage);
      });

      socket.on('saikoro:card-purchase-result', (payload) => {
        if (cancelled) return;

        if (!payload?.ok) {
          setMessage(
            String(payload?.message || 'カードを購入できませんでした。')
          );
          return;
        }

        const card = CARD_OFFERS.find(
          (offer) => offer.id === payload.cardId
        );
        completeCardPurchaseUi(card);
      });

      socket.on('saikoro:forge-result', (payload) => {
        if (cancelled) return;

        setForgeSubmitting(false);

        if (!payload?.ok) {
          setMessage(
            String(payload?.message || '鍛造できませんでした。')
          );
          return;
        }

        setForgeUsedThisTurn(true);
        setSelectedForgeOffer(null);
        setSelectedForgeDice(null);
        setShowForgeConfirm(false);
        setMessage('鍛造が完了しました。');
      });

      socket.on('saikoro:history-updated', (payload) => {
        if (Array.isArray(payload?.actionHistory)) {
          setActionHistory(payload.actionHistory);
        }
      });

      socket.on('saikoro:kuroden-triggered', (payload) => {
        if (cancelled) return;

        setMessage(
          String(payload?.message || '黒電伝虫が発動しました。')
        );
      });

      socket.on('saikoro:state', (payload) => {

      // サーバーのゲーム状態を画面に反映

if (typeof payload?.phase === 'string') {
  const nextPhase =
    payload.phase === 'waiting'
      ? 'setup'
      : payload.phase;

  setPhase(nextPhase);

  if (nextPhase === 'result') {
    const winnerSeat = Number(payload.winnerSeat);
    if (Number.isInteger(winnerSeat)) {
      setGameWinner(winnerSeat);
      gameFinishedRef.current = true;
    }
  }

  // 新しいダイスフェーズに入ったら、
  // 前のターンのアニメーション状態をリセットする
  if (payload.phase === 'dice') {
    diceAnimationKeyRef.current = null;
    resourceResultsHandledRef.current = '';
    effectsFinishedKeyRef.current = '';
    setPendingOnlineDiceEffects(null);
    setPendingResourceDiceResults(null);
    setWinner(null);
    setRevealResult(null);
    setLastAnswer(null);
    setAnswerAttempts(0);
    setTakaraUsedCount(0);
    setNewsUsedCount(0);
    setYomiyomiUsed(0);
    setForgeUsedThisTurn(false);
    setCardPurchasedThisTurn(false);
    setDiceRolling(false);
    setShowDiceResults(false);
    setDiceResult(null);
    setAllDiceResults({});
    setImpactDialResults({});

    if (diceRollIntervalRef.current) {
      clearInterval(diceRollIntervalRef.current);
      diceRollIntervalRef.current = null;
    }

    if (diceRollTimerRef.current) {
      clearTimeout(diceRollTimerRef.current);
      diceRollTimerRef.current = null;
    }
  }

  console.log(
    '[saikoro] server phase:',
    payload.phase,
    'client phase:',
    nextPhase,
    'turnPlayer:',
    payload.turnPlayer,
    'mySeat:',
    mySeat
  );
}

      if (Number.isFinite(Number(payload?.round))) {
        setRound(Number(payload.round));
      }

      if (Number.isFinite(Number(payload?.victoryTarget))) {
        setVictoryTarget(Number(payload.victoryTarget));
      }

      if (Number.isFinite(Number(payload?.turnPlayer))) {
        setTurnPlayer(Number(payload.turnPlayer));
      }

      if (typeof payload?.message === 'string') {
        setMessage(payload.message);
      }

      if (Array.isArray(payload?.players)) {
        setPlayers((prev) => {
          const serverPlayers = [
            ...payload.players,
          ].sort(
            (a, b) =>
              Number(a?.seat ?? 0) -
              Number(b?.seat ?? 0)
          );

          return serverPlayers.map(
            (serverPlayer, index) => {
              const localPlayer =
                prev.find(
                  (item) =>
                    Number(item?.seat) ===
                    Number(serverPlayer?.seat)
                ) || prev[index] || {};

              return {
                ...localPlayer,
                ...serverPlayer,

                // サーバー側の座席番号と名前を優先する
                seat: Number.isFinite(
                  Number(serverPlayer?.seat)
                )
                  ? Number(serverPlayer.seat)
                  : index,

                name:
                  serverPlayer?.name ||
                  `プレイヤー${index + 1}`,

                resources: {
                  ...localPlayer.resources,
                  ...(serverPlayer.resources || {}),
                },

                maxResources: {
                  ...localPlayer.maxResources,
                  ...(serverPlayer.maxResources || {}),
                },

                cards: Array.isArray(
                  serverPlayer.cards
                )
                  ? serverPlayer.cards
                  : localPlayer.cards,

                extraCharacterInfo: Array.isArray(
                  serverPlayer.extraCharacterInfo
                )
                  ? serverPlayer.extraCharacterInfo
                  : localPlayer.extraCharacterInfo,

                vivreCardInfo:
                  serverPlayer.vivreCardInfo &&
                  typeof serverPlayer.vivreCardInfo === 'object'
                    ? serverPlayer.vivreCardInfo
                    : localPlayer.vivreCardInfo,
              };
            }
          );
        });
      }


        if (cancelled) return;

        setOnlineState(payload);

        const ownSeat = payload?.players?.find(
          (player) => String(player?.socketId) === String(socket.id)
        )?.seat;
        const smileKey = `${payload?.roomId}:${payload?.round}:${payload?.turnPlayer}`;

        if (
          Array.isArray(payload?.smileActivatedSeats) &&
          payload.smileActivatedSeats.includes(Number(ownSeat)) &&
          smileNoticeKeyRef.current !== smileKey
        ) {
          smileNoticeKeyRef.current = smileKey;
          setCardEffectMessage('SMILEが発動しました。');
          window.setTimeout(() => {
            setCardEffectMessage('');
          }, 1000);
        }

        if (
          payload?.cardStocks &&
          typeof payload.cardStocks === 'object'
        ) {
          setCardStocks(payload.cardStocks);
        }

        if (
          payload?.forgeStocks &&
          typeof payload.forgeStocks === 'object'
        ) {
          setForgeStocks(payload.forgeStocks);
        }

        if (Array.isArray(payload?.actionHistory)) {
          setActionHistory(payload.actionHistory);
        }

        if (
          payload?.resourcesReady === true &&
          payload.diceResults &&
          typeof payload.diceResults === 'object'
        ) {
          const resourceKey = `${payload.roomId}:${payload.round}:${payload.turnPlayer}`;
          if (resourceResultsHandledRef.current !== resourceKey) {
            resourceResultsHandledRef.current = resourceKey;
            setPendingResourceDiceResults(
              normalizeOnlineDiceResults(payload.diceResults)
            );
          }
        }

        if (payload?.lastAnswer) {
          setLastAnswer({
            player: payload.lastAnswer.playerName,
            answer: payload.lastAnswer.answer,
            correct: payload.lastAnswer.correct === true,
          });

          if (payload.lastAnswer.correct === true) {
            setWinner(Number(payload.lastAnswer.seat));
            setRevealResult({
              type: payload.lastAnswer.target,
              name: payload.lastAnswer.targetName,
              player: Number(payload.lastAnswer.seat),
            });
          }
        }

        if (
          payload?.currentVivreProfile &&
          typeof payload.currentVivreProfile === 'object'
        ) {
          const profile = payload.currentVivreProfile;
          const profileKey = String(
            profile.id ?? profile.number ?? profile.name ?? ''
          );

          if (
            profileKey &&
            syncedVivreProfileKeyRef.current !== profileKey
          ) {
            syncedVivreProfileKeyRef.current = profileKey;
            setCurrentVivreCard({
              ...createVivreCardState(profile),
              revealedInfo: createInitialInfoState(),
              cardInstanceId: profileKey,
            });
            setPlayers((prev) =>
              prev.map((player) => ({
                ...player,
                vivreCardInfo: {},
              }))
            );
          }
        }

        if (
          payload?.extraCharacter &&
          typeof payload.extraCharacter === 'object'
        ) {
          const character = payload.extraCharacter;
          const characterKey = String(
            character.id ?? character.number ?? character.name ?? ''
          );

          if (
            characterKey &&
            syncedExtraCharacterKeyRef.current !== characterKey
          ) {
            syncedExtraCharacterKeyRef.current = characterKey;
            setExtraCharacter(character);
            setExtraCharacterBoard(
              createExtraCharacterBoard(character.description)
            );
            setPlayers((prev) =>
              prev.map((player) => ({
                ...player,
                extraCharacterRevealedIndexes: [],
              }))
            );
          }
        }


        if (
          payload?.phase === 'action' &&
          payload.diceResults &&
          typeof payload.diceResults === 'object'
        ) {
          const animationKey = `${payload.roomId}:${payload.round}:${payload.turnPlayer}`;
          const latestResults = normalizeOnlineDiceResults(
            payload.diceResults
          );

          setAllDiceResults(latestResults);
          setImpactDialResults(latestResults);

          if (diceAnimationKeyRef.current !== animationKey) {
            diceAnimationKeyRef.current = animationKey;

            const receivedResults = normalizeOnlineDiceResults(
              payload.diceResults
            );

            if (diceRollIntervalRef.current) {
              clearInterval(diceRollIntervalRef.current);
            }

            if (diceRollTimerRef.current) {
              clearTimeout(diceRollTimerRef.current);
            }

            setDiceRolling(true);
            setShowDiceResults(false);
            setDiceResult(null);
            setAllDiceResults({});

            let tick = 0;
            diceRollIntervalRef.current = setInterval(() => {
              tick += 1;
              setDice3DRotation({
                a: {
                  x: tick * 55 + Math.random() * 40,
                  y: tick * 65 + Math.random() * 40,
                  z: Math.random() * 40 - 20,
                },
                b: {
                  x: tick * 60 + Math.random() * 40,
                  y: -tick * 70 + Math.random() * 40,
                  z: Math.random() * 40 - 20,
                },
              });
            }, 90);

            diceRollTimerRef.current = setTimeout(() => {
              if (diceRollIntervalRef.current) {
                clearInterval(diceRollIntervalRef.current);
                diceRollIntervalRef.current = null;
              }

              diceRollTimerRef.current = null;
              setDice3DRotation({
                a: { x: 0, y: 0, z: 0 },
                b: { x: 0, y: 0, z: 0 },
              });
              setAllDiceResults(receivedResults);
              setImpactDialResults(receivedResults);

              const currentSeat = Number(payload.turnPlayer ?? 0);
              setDiceResult(
                receivedResults[String(currentSeat)] ??
                  receivedResults[currentSeat] ??
                  null
              );
              setDiceRolling(false);
              setShowDiceResults(
                Object.values(receivedResults).some(
                  (result) => result != null
                )
              );
              setPendingOnlineDiceEffects({
                key: animationKey,
                results: receivedResults,
              });
            }, 1200);
          }
        }

        if (
          payload?.phase === 'waiting' &&
          socket.connected
        ) {
          socket.emit('saikoro:ready', {
            roomId: String(payload.roomId || ''),
          });
        }

        const serverPlayers = Array.isArray(
          payload?.players
        )
          ? payload.players
          : [];

        let myPlayer = serverPlayers.find(
          (player) =>
            String(player?.socketId ?? '') ===
            String(socket.id)
        );

        if (!myPlayer && userId) {
          const sameUser = serverPlayers.filter(
            (player) =>
              String(player?.id ?? '') === userId
          );

          if (sameUser.length === 1) {
            myPlayer = sameUser[0];
          }
        }

        if (!myPlayer && name) {
          const sameName = serverPlayers.filter(
            (player) =>
              String(player?.name ?? '').trim() === name
          );

          if (sameName.length === 1) {
            myPlayer = sameName[0];
          }
        }

        if (myPlayer) {
          setMySeat(Number(myPlayer.seat));
        }
      });
    } catch (error) {
      if (cancelled) return;

      console.error(
        '[saikoro] initialization error',
        error
      );

      setOnlineError(
        error?.message ||
        '看板たぬきの接続準備に失敗しました。'
      );
    }
  }

  connectSaikoro();

  return () => {
    cancelled = true;

    if (currentSocket) {
      currentSocket.removeAllListeners();
      currentSocket.disconnect();
    }

    if (socketRef.current === currentSocket) {
      socketRef.current = null;
    }
  };
}, []);


function rollAllDice() {
  // オンライン対戦では、サーバーにダイスを振るよう依頼する
  if (
    socketRef.current?.connected &&
    onlineState?.roomId
  ) {
    if (
      phase !== 'dice' ||
      diceRolling
    ) {
      return;
    }

    // オンラインでもダイス回転アニメーションを開始
    setDiceRolling(true);
    setShowDiceResults(false);
    setDiceResult(null);
    setAllDiceResults({});
    setImpactDialResults({});

    setMessage(
      '🎲 全員のサイコロを振っています……'
    );

    let tick = 0;

    if (diceRollIntervalRef.current) {
      clearInterval(diceRollIntervalRef.current);
    }

    diceRollIntervalRef.current = setInterval(() => {
      tick += 1;

      setDice3DRotation({
        a: {
          x: tick * 55 + Math.random() * 40,
          y: tick * 65 + Math.random() * 40,
          z: Math.random() * 40 - 20,
        },
        b: {
          x: tick * 60 + Math.random() * 40,
          y: -tick * 70 + Math.random() * 40,
          z: Math.random() * 40 - 20,
        },
      });
    }, 90);

    socketRef.current.emit(
      'saikoro:roll',
      {
        roomId: String(onlineState.roomId),
      }
    );

    return;
  }


  setDiceRolling(true);
  setShowDiceResults(false);
  setDiceResult(null);
  setAllDiceResults({});
  setImpactDialPrompt(false);
  setImpactDialChoosingDie(false);
  setImpactDialRemaining(0);
  setImpactDialResults({});

  setMessage(
    '🎲 全員のサイコロを振っています……'
  );

  let tick = 0;

  if (diceRollIntervalRef.current) {
    clearInterval(diceRollIntervalRef.current);
  }

  diceRollIntervalRef.current = setInterval(() => {
    tick += 1;

    setDice3DRotation({
      a: {
        x: tick * 55 + Math.random() * 40,
        y: tick * 65 + Math.random() * 40,
        z: Math.random() * 40 - 20,
      },
      b: {
        x: tick * 60 + Math.random() * 40,
        y: -tick * 70 + Math.random() * 40,
        z: Math.random() * 40 - 20,
      },
    });
  }, 90);

  if (diceRollTimerRef.current) {
    clearTimeout(diceRollTimerRef.current);
  }

  diceRollTimerRef.current = setTimeout(() => {
    if (diceRollIntervalRef.current) {
      clearInterval(diceRollIntervalRef.current);
      diceRollIntervalRef.current = null;
    }

    const results = {};

    players.forEach((player) => {
      results[player.seat] = {
        a: rollDice(player.diceA),
        b: rollDice(player.diceB),
      };
    });

    setImpactDialResults(results);
    setAllDiceResults(results);

    const mySeat = mySeatIndex;
    setDiceResult(results[mySeat] || null);

    setDice3DRotation({
      a: { x: 0, y: 0, z: 0 },
      b: { x: 0, y: 0, z: 0 },
    });

    setDiceRolling(false);
    setMessage('🎲 全員のサイコロ結果が出ました！');

    setTimeout(() => {
      setShowDiceResults(true);
    }, 750);

    setTimeout(() => {
      startImpactDialForSeat(results, 0);
    }, 1200);
  }, 1200);
}


useEffect(() => {
  if (
    !socketRef.current?.connected ||
    !onlineState?.roomId ||
    phase !== 'dice'
  ) {
    return;
  }

  if (Number(turnPlayer) !== Number(mySeat)) {
    return;
  }

  const rollKey = `${onlineState.roomId}:${round}:${turnPlayer}`;

  if (autoRollKeyRef.current === rollKey) {
    return;
  }

  autoRollKeyRef.current = rollKey;
  applyStartTurnCardEffects(mySeatIndex);
  window.setTimeout(rollAllDice, 100);
}, [
  phase,
  turnPlayer,
  mySeat,
  round,
  onlineState?.roomId,
]);

useEffect(() => {
  if (!pendingOnlineDiceEffects) {
    return;
  }

  if (
    socketRef.current?.connected &&
    (
      !onlineState?.roomId ||
      phase !== 'action'
    )
  ) {
    setPendingOnlineDiceEffects(null);
    return;
  }

  startImpactDialForSeat(
    pendingOnlineDiceEffects.results,
    0
  );
  setPendingOnlineDiceEffects(null);
}, [
  pendingOnlineDiceEffects,
  players,
  mySeatIndex,
  onlineState?.roomId,
  phase,
]);

useEffect(() => {
  if (!pendingResourceDiceResults) {
    return;
  }

  finishDiceRoll(pendingResourceDiceResults, true);
  setPendingResourceDiceResults(null);
}, [pendingResourceDiceResults]);



function startImpactDialForSeat(results, seat) {
  if (seat >= players.length) {
    finishDiceRoll(results);
    return;
  }

  const player = players[seat];

  if (!player) {
    startImpactDialForSeat(results, seat + 1);
    return;
  }

  const dialCount = Array.isArray(player.cards)
    ? player.cards.filter(
        (card) => card?.id === 'daiaru'
      ).length
    : 0;

  if (dialCount <= 0) {
    startImpactDialForSeat(results, seat + 1);
    return;
  }

  if (seat !== mySeatIndex) {
    startImpactDialForSeat(results, seat + 1);
    return;
  }

  if (seat === mySeatIndex) {
    setImpactDialResults(results);
    setImpactDialRemaining(dialCount);
    setImpactDialPrompt(true);
    setImpactDialChoosingDie(false);

    setMessage(
      `衝撃貝を使用できます。残り${dialCount}回、ダイスを振り直せます。`
    );

    return;
  }

}

function handleImpactDialUse() {
  setImpactDialChoosingDie(true);

  setMessage(
    '振り直すダイスを選択してください。'
  );
}

function handleImpactDialSkip() {
  const results = impactDialResults;
  setImpactDialPrompt(false);
  setImpactDialChoosingDie(false);
  setImpactDialRemaining(0);
  finishDiceRoll(results);
}

function handleImpactDialReroll(dieType) {
  if (
    !impactDialPrompt ||
    !impactDialChoosingDie ||
    impactDialRemaining <= 0 ||
    impactDialRolling
  ) {
    return;
  }

  const player = myPlayer;

  if (!player) {
    return;
  }

  const currentResult =
    impactDialResults[player.seat];

  if (!currentResult) {
    return;
  }

  // 前回のアニメーションが残っていたら停止
  if (impactDialAnimationIntervalRef.current) {
    clearInterval(impactDialAnimationIntervalRef.current);
    impactDialAnimationIntervalRef.current = null;
  }

  if (impactDialAnimationTimerRef.current) {
    clearTimeout(impactDialAnimationTimerRef.current);
    impactDialAnimationTimerRef.current = null;
  }

  setImpactDialRolling(true);
  setImpactDialRollingType(dieType);
  setImpactDialChoosingDie(false);

  setMessage(
    `衝撃貝でダイス${dieType.toUpperCase()}を振り直しています……`
  );

  let tick = 0;

  // 選んだダイスだけ回転させる
  impactDialAnimationIntervalRef.current =
    setInterval(() => {
      tick += 1;

      setImpactDialDiceRotation((prev) => ({
        ...prev,
        [dieType]: {
          x: tick * 55 + Math.random() * 40,
          y:
            (dieType === 'a' ? 1 : -1) *
            (tick * 65 + Math.random() * 40),
          z: Math.random() * 40 - 20,
        },
      }));
    }, 50);

  // 回転が終わってから、新しい出目を確定する
  impactDialAnimationTimerRef.current =
    setTimeout(() => {
      if (impactDialAnimationIntervalRef.current) {
        clearInterval(impactDialAnimationIntervalRef.current);
        impactDialAnimationIntervalRef.current = null;
      }

      impactDialAnimationTimerRef.current = null;

      const nextResults = {
        ...impactDialResults,
        [player.seat]: {
          ...currentResult,
          [dieType]: rollDice(
            dieType === 'a'
              ? player.diceA
              : player.diceB
          ),
        },
      };

      const nextRemaining =
        impactDialRemaining - 1;

      setImpactDialResults(nextResults);
      setAllDiceResults(nextResults);
      setDiceResult(nextResults[player.seat]);
      setImpactDialRemaining(nextRemaining);

      // アニメーションを終了し、正面に新しい面を表示
      setImpactDialDiceRotation((prev) => ({
        ...prev,
        [dieType]: {
          x: 0,
          y: 0,
          z: 0,
        },
      }));

      setImpactDialRolling(false);
      setImpactDialRollingType(null);

      if (nextRemaining > 0) {
        setImpactDialChoosingDie(false);
        setImpactDialPrompt(true);

        setMessage(
          `振り直しが完了しました。残り${nextRemaining}回です。`
        );

        return;
      }

      setImpactDialPrompt(false);
      setImpactDialChoosingDie(false);
      setMessage(
        '衝撃貝を使い切りました。'
      );

      finishDiceRoll(nextResults);
    }, 1100);
}


function finishDiceRoll(results, resourcesReady = false) {
  if (
    socketRef.current?.connected &&
    onlineState?.roomId &&
    !resourcesReady
  ) {
    const ownResults = results?.[mySeatIndex];
    if (!ownResults) {
      return;
    }

    socketRef.current.emit('saikoro:reroll-finished', {
      roomId: String(onlineState.roomId),
      results: ownResults,
    });
    setMessage('全員の再抽選結果を待っています……');
    return;
  }

  setImpactDialPrompt(false);
  setImpactDialChoosingDie(false);
  setImpactDialRemaining(0);

  setImpactDialResults(results);
  setAllDiceResults(results);

  const mySeat = mySeatIndex;
  const myResult = results[mySeat];

  setDiceResult(myResult || null);
  setShowDiceResults(false);

  // 天候棒の処理を最優先する
  const tactCount = [
    myResult?.a,
    myResult?.b,
  ].filter(
    (result) => result?.type === 'tact'
  ).length;


  setPendingDiceResults(results);

  // 天候棒で獲得できる資源が1つもない場合はスキップ
  const humanPlayer =
    myPlayer;

  const canGainAnyTactResource =
    Number(humanPlayer?.resources?.berry || 0) <
      Number(humanPlayer?.maxResources?.berry ?? 12) ||
    Number(humanPlayer?.resources?.verse || 0) <
      Number(humanPlayer?.maxResources?.verse ?? 6) ||
    Number(humanPlayer?.resources?.eternal || 0) <
      Number(humanPlayer?.maxResources?.eternal ?? 6);

  if (
    tactCount === 0 ||
    !canGainAnyTactResource
  ) {
    setTactResourceRemaining(0);
    setTactResourceSelecting(false);
    setPendingDiceResults(null);

    if (
      tactCount > 0 &&
      !canGainAnyTactResource
    ) {
      setMessage(
        'すべての資源が所持上限のため、魔法の天候棒をスキップします。'
      );
    }

    finishDiceRollAfterTact(results);
    return;
  }

  setTactResourceRemaining(tactCount);
  setTactResourceSelecting(true);

  setMessage(
    tactCount === 2
      ? '魔法の天候棒が2つ出ました。資源を2回選んでください。'
      : '魔法の天候棒が出ました。獲得する資源を選んでください。'
  );
}

function finishDiceRollAfterTact(results) {
  const mySeat = mySeatIndex;
  const myResult = results[mySeat];

console.log('[天候棒チェック]', {
  phase,
  mySeat,
  myResult,
  tactA: myResult?.a?.type,
  tactB: myResult?.b?.type,
});

  const manemaneCount = [
    myResult?.a,
    myResult?.b,
  ].filter(
    (result) => result?.type === 'manemane'
  ).length;

  if (manemaneCount > 0) {
    const copyOptions = [];

    players.forEach((player, playerIndex) => {
      if (playerIndex === mySeatIndex) {
        return;
      }

      const otherResult = results[player.seat];

      if (!otherResult) {
        return;
      }

      if (
        otherResult.a &&
        otherResult.a.type !== 'manemane'
      ) {
        copyOptions.push({
          seat: player.seat,
          dieType: 'A',
          result: otherResult.a,
        });
      }

      if (
        otherResult.b &&
        otherResult.b.type !== 'manemane'
      ) {
        copyOptions.push({
          seat: player.seat,
          dieType: 'B',
          result: otherResult.b,
        });
      }
    });

    if (copyOptions.length > 0) {
      setManemaneCopyOptions(copyOptions);

      setManemaneChoiceQueue(
        Array.from(
          { length: manemaneCount },
          (_, index) => index
        )
      );

      setManemaneChoiceIndex(0);
      setManemaneCopySelecting(true);

      setMessage(
        manemaneCount === 2
          ? 'マネマネマスが2つ出ました。コピーする面を2回選択してください。'
          : 'マネマネマスが出ました。コピーする面を1つ選択してください。'
      );

      return;
    }

    setMessage(
      'マネマネマスが出ましたが、コピーできる通常のダイス面がありません。'
    );
  }

  setTimeout(() => {
    finishDicePhase(results);
  }, 3200);
}

function finishDicePhase(
  results,
  smileChecked = false,
  smileActivatedSeats = []
) {
  const isOnlineGame =
    socketRef.current?.connected &&
    onlineState?.roomId;

  // ========================================
  // SMILE：マネマネの処理が終わってから発動判定
  // ========================================
  if (!smileChecked && !isOnlineGame) {
    const activatedSeats = [];

    players.forEach((player) => {
      if (
        !player ||
        !results[player.seat]
      ) {
        return;
      }

      const smileCount =
        (player.cards || []).filter(
          (card) => card?.id === 'smile'
        ).length;

      if (smileCount <= 0) {
        return;
      }

      const activationChance =
        Math.min(smileCount * 0.1, 1);

      if (Math.random() < activationChance) {
        activatedSeats.push(player.seat);
      }
    });

    if (activatedSeats.length > 0) {
      setCardEffectMessage(
        'SMILEが発動しました。'
      );

      setTimeout(() => {
        setCardEffectMessage('');

        finishDicePhase(
          results,
          true,
          activatedSeats
        );
      }, 1000);

      return;
    }

    finishDicePhase(
      results,
      true,
      []
    );

    return;
  }


  // ========================================
  // ダイスの資源を獲得
  // オンラインではサーバー側で処理済み
  // ========================================

  // オンラインではクライアント側で
  // ラウンドやターンを勝手に変更しない
  if (isOnlineGame) {
    if (
      onlineState.phase !== 'action' ||
      onlineState.resourcesReady !== true
    ) {
      return;
    }

    const effectsKey = `${onlineState.roomId}:${round}:${mySeatIndex}`;
    if (effectsFinishedKeyRef.current === effectsKey) {
      return;
    }

    effectsFinishedKeyRef.current = effectsKey;
    const reportEffectsFinished = (attempt = 0) => {
      const socket = socketRef.current;
      if (!socket?.connected) {
        effectsFinishedKeyRef.current = '';
        return;
      }

      socket.timeout(2500).emit(
        'saikoro:effects-finished',
        { roomId: String(onlineState.roomId) },
        (timeoutError, response) => {
          if (!timeoutError && response?.ok) {
            return;
          }

          if (attempt < 2) {
            reportEffectsFinished(attempt + 1);
          } else {
            effectsFinishedKeyRef.current = '';
            setMessage('ダイス効果完了の同期に失敗しました。再接続してお試しください。');
          }
        }
      );
    };

    reportEffectsFinished();
    setMessage('自分のダイス効果が完了しました。ほかのプレイヤーを待っています……');
    return;
  }
  setPhase('action');
  setActionUsed(false);
  setAnswerUsed(false);
  setAnswerAttempts(0);
  setSelectedInfo(null);

  setMessage(
    `${players[turnPlayer]?.name || 'プレイヤー1'}のターンです。`
  );
}


function hasCard(
  player,
  cardId
) {
  return (
    Array.isArray(
      player?.cards
    ) &&
    player.cards.some(
      (card) =>
        card?.id === cardId
    )
  );
}

const applyStartTurnCardEffects = (
  seat
) => {
  const player =
    players[seat];

  if (!player) {
    return;
  }

  let nextPlayers =
    players.map(
      (item) => ({
        ...item,

        resources: {
          ...item.resources,
        },

        maxResources: {
          ...item.maxResources,
        },

        extraCharacterInfo:
          Array.isArray(
            item.extraCharacterInfo
          )
            ? [
                ...item.extraCharacterInfo,
              ]
            : [],

        vivreCardInfo: {
          ...item.vivreCardInfo,
        },

        cards: Array.isArray(
          item.cards
        )
          ? [...item.cards]
          : [],
      })
    );

  let changed = false;
  const messages = [];

  /*
   * バラバラの実
   *
   * 自分がまだ知らない
   * エクストラキャラのマスを
   * ランダムで3つ公開。
   */
  if (
    hasCard(
      player,
      'barabara'
    ) &&
    extraCharacter &&
    Array.isArray(
      extraCharacterBoard
    )
  ) {
    const knownIndexes =
      new Set(
        Array.isArray(
          nextPlayers[seat]
            .extraCharacterInfo
        )
          ? nextPlayers[seat]
              .extraCharacterInfo
          : []
      );

    const hiddenIndexes =
      extraCharacterBoard
        .filter(
          (item) =>
            !isExtraSymbol(
              item.char
            ) &&
            !knownIndexes.has(
              item.index
            )
        )
        .map(
          (item) =>
            item.index
        );

    const revealCount =
      Math.min(
        3,
        hiddenIndexes.length
      );

    for (
      let i = 0;
      i < revealCount;
      i++
    ) {
      const randomIndex =
        Math.floor(
          Math.random() *
            hiddenIndexes.length
        );

      const index =
        hiddenIndexes.splice(
          randomIndex,
          1
        )[0];

      if (
        !Number.isInteger(
          index
        )
      ) {
        continue;
      }

      nextPlayers[seat]
        .extraCharacterInfo
        .push(index);

      changed = true;
    }

    if (
      revealCount > 0
    ) {
      messages.push(
        `バラバラの実でエクストラキャラの文字を${revealCount}マス公開しました。`
      );
    }
  }

   /*
   * 食糧宝船
   *
   * ミニダイスは
   * ゴールド3 ×1
   * ゴールド2 ×1
   * ゴールド1 ×3
   *
   * 今回は簡易的に1～3を抽選。
   */
  if (
    hasCard(
      player,
      'takara'
    )
  ) {
    const miniRoll =
      Math.random();

    let gold = 1;

    if (
      miniRoll < 1 / 5
    ) {
      gold = 3;
    } else if (
      miniRoll < 2 / 5
    ) {
      gold = 2;
    }

    const currentBerry =
      Number(
        nextPlayers[seat]
          .resources?.berry ||
          0
      );

    const maxBerry =
      Number(
        nextPlayers[seat]
          .maxResources?.berry ||
          0
      );

    nextPlayers[seat]
      .resources
      .berry =
      Math.min(
        maxBerry,
        currentBerry + gold
      );

    changed = true;

    messages.push(
      `食糧宝船のミニダイスでベリーを${gold}個獲得しました。`
    );
  }

  /*
   * SMILE
   */

  if (changed) {
    setPlayers(
      nextPlayers
    );
  }

  if (
    messages.length > 0
  ) {
    setMessage(
      messages.join('\n')
    );
  }

  return nextPlayers;
};



function startNextRound() {
  const isOnlineGame =
    socketRef.current?.connected &&
    onlineState?.roomId;

  // オンラインではクライアント側で
  // ラウンドやターンを勝手に変更しない
  if (isOnlineGame) {
    if (
      Number(turnPlayer) !== mySeatIndex ||
      onlineState.phase !== 'action'
    ) {
      return;
    }

    socketRef.current.emit(
      'saikoro:finish-action',
      {
        roomId: onlineState.roomId,
      }
    );

    return;
  }

  const nextRound =
    round + 1;

  setRound(nextRound);
  setTurnPlayer(0);

  setNewsUsedCount(0);
  setNewsSelecting(false);
  setTakaraUsedCount(0);

  setPhase('dice');
  setActionUsed(false);
  setAnswerUsed(false);
  setAnswer('');
  setLastAnswer(null);

  setMessage(
    `ラウンド${nextRound}開始！全員がダイスを振ります。`
  );

  setDiceResult(null);
  setDiceRolling(false);
  setShowDiceResults(false);
  setAllDiceResults({});

  setCardEffectUsed({
    yomiyomi: 0,
    daiaru: false,
    jikijiki: false,
  });

  setJikijikiMode(null);
  setJikijikiTargetSeat(null);
  setJikijikiTargetType(null);

  setCardEffectMessage('');

  setTimeout(() => {
    applyStartTurnCardEffects(0);
  }, 50);
}


function getDiceFrontRotation(faceIndex) {
  switch (Number(faceIndex)) {
    // 面1：Front
    case 0:
      return {
        x: 0,
        y: 0,
        z: 0,
      };

    // 面2：Back
    case 1:
      return {
        x: 0,
        y: 180,
        z: 0,
      };

    // 面3：Right
    case 2:
      return {
        x: 0,
        y: -90,
        z: 0,
      };

    // 面4：Left
    case 3:
      return {
        x: 0,
        y: 90,
        z: 0,
      };

    // 面5：Top
    case 4:
      return {
        x: -90,
        y: 0,
        z: 0,
      };

    // 面6：Bottom
    case 5:
      return {
        x: 90,
        y: 0,
        z: 0,
      };

    default:
      return {
        x: 0,
        y: 0,
        z: 0,
      };
  }
}

function getDiceFinalRotation(faceIndex) {
  const target =
    getDiceFrontRotation(
      faceIndex
    );

  return {
    x:
      target.x +
      360 * 3,

    y:
      target.y +
      360 * 2,

    z:
      target.z,
  };
}


  function canRevealVivreInfo(card, infoType) {
    const profile = getCardProfile(card);
    const revealed = card?.revealedInfo || {};

    if (infoType === 'nameLength') {
      return revealed.nameLength == null;
    }

    if (infoType === 'favoriteFood') {
      return (revealed.favoriteFood?.length ?? 0) <
        getFavoriteFoodCharacters(profile?.favoriteFood).length;
    }

    if (infoType === 'height' || infoType === 'age') {
      const value = infoType === 'height' ? profile?.height : profile?.age;
      return (revealed[infoType]?.length ?? 0) < getDigitItems(value).length;
    }

    if (infoType === 'family') {
      const family = getFamilyItems(profile);
      return revealed.family == null ||
        (Array.isArray(revealed.family) &&
          revealed.family.length < Math.max(1, family.length));
    }

    if (infoType === 'blood') {
      return !revealed.blood && Boolean(profile?.blood);
    }

    if (infoType === 'origin') {
      return !revealed.origin && Boolean(profile?.bornSea || profile?.bornPlace);
    }

    if (infoType === 'gender') {
      return !revealed.gender && Boolean(profile?.gender);
    }

    return false;
  }

  function canBuyInfo(
    player,
    infoType
  ) {
    if (
      !player ||
      !canRevealVivreInfo(currentVivreCard, infoType)
    ) {
      return false;
    }

    const cost =
      getInfoCost(
        infoType
      );

    return spendResources(
      player,
      cost
    );
  }

function revealFavoriteFood(
  card
) {
  const profile =
    getCardProfile(
      card
    );

  const chars =
    getFavoriteFoodCharacters(
      profile?.favoriteFood
    );

  const already =
    Array.isArray(
      card?.revealedInfo?.favoriteFood
    )
      ? card.revealedInfo.favoriteFood
      : [];

  const remaining =
    chars
      .map(
        (_, index) =>
          index
      )
      .filter(
        (index) =>
          !already.includes(index)
      );

  if (
    remaining.length === 0
  ) {
    return card;
  }

  const picked =
    randomChoice(
      remaining
    );

  return {
    ...card,

    revealedInfo: {
      ...card.revealedInfo,

      favoriteFood: [
        ...already,
        picked,
      ],
    },
  };
}


  function revealDigit(
    card,
    type
  ) {
    const profile =
      getCardProfile(card);

    const value =
      type === 'height'
        ? profile?.height
        : profile?.age;

    const chars =
      getDigitItems(
        value
      );

    const already =
      Array.isArray(
        card?.revealedInfo?.[type]
      )
        ? card.revealedInfo[type]
        : [];

    const remaining =
      chars
        .map(
          (_, index) =>
            index
        )
        .filter(
          (index) =>
            !already.includes(index)
        );

    if (
      remaining.length === 0
    ) {
      return card;
    }

    const picked =
      randomChoice(
        remaining
      );

    return {
      ...card,

      revealedInfo: {
        ...card.revealedInfo,

        [type]: [
          ...already,
          picked,
        ],
      },
    };
  }

  function revealSimpleInfo(
    card,
    type
  ) {
    const profile =
      getCardProfile(card);

    let value = '';

    if (
      type === 'blood'
    ) {
      value =
        profile?.blood ||
        '';
    }

    if (
      type === 'origin'
    ) {
      const sea =
        String(
          profile?.bornSea ||
            ''
        ).trim();

      const place =
        String(
          profile?.bornPlace ||
            ''
        ).trim();

      value =
        [sea, place]
          .filter(Boolean)
          .join(' / ');
    }

    if (
      type === 'gender'
    ) {
      value =
        profile?.gender ||
        '';
    }

    return {
      ...card,

      revealedInfo: {
        ...card.revealedInfo,

        [type]: value,
      },
    };
  }

  function revealFamily(
    card
  ) {
    const profile =
      getCardProfile(card);

    const family =
      getFamilyItems(
        profile
      );

    const already =
      Array.isArray(
        card?.revealedInfo?.family
      )
        ? card.revealedInfo.family
        : [];

    const remaining =
      family.filter(
        (item) =>
          !already.includes(
            item.value
          )
      );

    if (
      remaining.length === 0
    ) {
      return {
        ...card,

        revealedInfo: {
          ...card.revealedInfo,

          family:
            family.length === 0
              ? ['なし']
              : already,
        },
      };
    }

    const picked =
      randomChoice(
        remaining
      );

    return {
      ...card,

      revealedInfo: {
        ...card.revealedInfo,

        family: [
          ...already,
          picked.value,
        ],
      },
    };
  }

  function applyLocalVivreReveal(
    card,
    infoType
  ) {
    if (
      !card
    ) {
      return card;
    }

    if (
      infoType ===
      'nameLength'
    ) {
      const profile =
        getCardProfile(
          card
        );

      return {
        ...card,

        revealedInfo: {
          ...card.revealedInfo,

          nameLength:
            Array.from(
              String(
                profile?.name ||
                  ''
              )
            ).length,
        },
      };
    }

    if (
      infoType ===
      'favoriteFood'
    ) {
      return revealFavoriteFood(
        card
      );
    }

    if (
      infoType === 'height'
    ) {
      return revealDigit(
        card,
        'height'
      );
    }

    if (
      infoType === 'age'
    ) {
      return revealDigit(
        card,
        'age'
      );
    }

    if (
      infoType === 'family'
    ) {
      return revealFamily(
        card
      );
    }

    if (
      infoType === 'blood' ||
      infoType === 'origin' ||
      infoType === 'gender'
    ) {
      return revealSimpleInfo(
        card,
        infoType
      );
    }

    return card;
  }

function handleBuyInfo(
  infoType
) {
if (
  !isMyTurn ||
  phase !== 'action' ||
  !currentVivreCard
) {
  return;
}

  // ====================================================
  // ビブカ情報購入は通常アクションとは別枠
  // 1ターンに何回でも購入可能
  // ====================================================

  if (!canRevealVivreInfo(currentVivreCard, infoType)) {
    setMessage(
      `「${getInfoLabel(infoType)}」は取得できる情報の上限に達しています。`
    );
    return;
  }

  if (
    !canBuyInfo(
      myPlayer,
      infoType
    )
  ) {
    setMessage(
      `${getInfoLabel(
        infoType
      )}を購入するための資源が足りません。`
    );

    return;
  }

  const cost =
    getInfoCost(
      infoType
    );

  // ====================================================
  // 今回購入した情報を反映したカードを作る
  // ====================================================

  const nextCard =
    applyLocalVivreReveal(
      currentVivreCard,
      infoType
    );

  const nextRevealedInfo =
    nextCard?.revealedInfo ||
    {};

  // ====================================================
  // 情報がすでに完全に開示されている場合
  // ====================================================

  if (
    nextCard ===
    currentVivreCard
  ) {
    setMessage(
      `「${getInfoLabel(
        infoType
      )}」はこれ以上情報を取得できません。`
    );

    return;
  }

  // ====================================================
  // 自分のプレイヤー情報に保存
  // ====================================================

  updatePlayer(
    mySeatIndex,
    (player) => {
      const previousInfo =
        player?.vivreCardInfo ||
        {};

      const nextInfo = {
        ...previousInfo,
      };

      // ==================================================
      // 名前の文字数
      // ==================================================

      if (
        infoType ===
        'nameLength'
      ) {
        nextInfo.nameLength =
          nextRevealedInfo.nameLength;
      }

      // ==================================================
      // 好物
      // ==================================================

      else if (
        infoType ===
        'favoriteFood'
      ) {
        nextInfo.favoriteFood =
          Array.isArray(
            nextRevealedInfo.favoriteFood
          )
            ? [
                ...nextRevealedInfo.favoriteFood,
              ]
            : [];
      }

      // ==================================================
      // 身長
      // ==================================================

      else if (
        infoType ===
        'height'
      ) {
        nextInfo.height =
          Array.isArray(
            nextRevealedInfo.height
          )
            ? [
                ...nextRevealedInfo.height,
              ]
            : [];

        const profile =
          getCardProfile(
            currentVivreCard
          );

        nextInfo.heightLength =
          String(
            profile?.height ??
              ''
          ).length;
      }

      // ==================================================
      // 年齢
      // ==================================================

      else if (
        infoType ===
        'age'
      ) {
        nextInfo.age =
          Array.isArray(
            nextRevealedInfo.age
          )
            ? [
                ...nextRevealedInfo.age,
              ]
            : [];

        const profile =
          getCardProfile(
            currentVivreCard
          );

        nextInfo.ageLength =
          String(
            profile?.age ??
              ''
          ).length;
      }

      // ==================================================
      // 血液型
      // ==================================================

      else if (
        infoType ===
        'blood'
      ) {
        nextInfo.blood =
          nextRevealedInfo.blood;
      }

      // ==================================================
      // 出身
      // ==================================================

      else if (
        infoType ===
        'origin'
      ) {
        nextInfo.origin =
          nextRevealedInfo.origin;
      }

      // ==================================================
      // 性別
      // ==================================================

      else if (
        infoType ===
        'gender'
      ) {
        nextInfo.gender =
          nextRevealedInfo.gender;
      }

      // ==================================================
      // 家族
      // ==================================================

      else if (
        infoType ===
        'family'
      ) {
        nextInfo.family =
          Array.isArray(
            nextRevealedInfo.family
          )
            ? [
                ...nextRevealedInfo.family,
              ]
            : [];
      }

      return {
        ...applyCost(
          player,
          cost
        ),

        vivreCardInfo:
          nextInfo,
      };
    }
  );

  // ====================================================
  // 中央の自分用ビブカ表示も更新
  // ====================================================

  setCurrentVivreCard(
    nextCard
  );

  addActionHistory(
    `${myPlayer?.name || `プレイヤー${mySeatIndex + 1}`}がビブカ情報「${getInfoLabel(infoType)}」を取得`
  );


  if (!socketRef.current?.connected) {
    applyKuroDenDenMushi(
      mySeatIndex,
      infoType,
      nextRevealedInfo,
      nextCard
    );
  }



  // ====================================================
  // ここでは actionUsed を true にしない
  // ビブカ情報購入は何回でも可能
  // ====================================================

  setShowInfoShop(
    false
  );

  setMessage(
    `あなたが「${getInfoLabel(
      infoType
    )}」の情報を購入しました。`
  );
}


  function getKnownInfoForPlayer(
    player,
    type
  ) {
    if (!player) {
      return false;
    }

    const info =
      player.vivreCardInfo ||
      {};

    if (
      type ===
      'favoriteFood' ||
      type === 'height' ||
      type === 'age' ||
      type === 'family'
    ) {
      return (
        Array.isArray(
          info[type]
        ) &&
        info[type].length > 0
      );
    }

    return (
      info[type] !==
      undefined &&
      info[type] !== null
    );
  }


function applyKuroDenDenMushi(
buyerSeat,
infoType,
revealedInfo,
sourceCard
) {
setPlayers((prev) => {
return prev.map((player, index) => {
// 購入者本人には発動しない
if (index === buyerSeat) {
return player;
}


  const kurodenCount =
    (player.cards || []).filter(
      (card) => card?.id === 'kuroden'
    ).length;

  if (kurodenCount === 0) {
    return player;
  }

  // 黒電伝虫1枚につき30%、最大60%
  const chance =
    Math.min(kurodenCount * 0.3, 0.6);

  if (Math.random() >= chance) {
    return player;
  }

  const previousInfo =
    player.vivreCardInfo || {};

  // すでに取得済みの情報は上書きしない
  if (
    previousInfo[infoType] !== undefined &&
    previousInfo[infoType] !== null
  ) {
    return player;
  }

  let copiedValue =
    revealedInfo?.[infoType];

  if (copiedValue === undefined || copiedValue === null) {
    return player;
  }

  if (Array.isArray(copiedValue)) {
    copiedValue = [...copiedValue];
  }

  const nextInfo = {
    ...previousInfo,
    [infoType]: copiedValue,
  };

  // 身長・年齢の桁数も保存
  const profile =
    getCardProfile(sourceCard);

  if (infoType === 'height') {
    nextInfo.heightLength =
      String(profile?.height ?? '').length;
  }

  if (infoType === 'age') {
    nextInfo.ageLength =
      String(profile?.age ?? '').length;
  }

  return {
    ...player,
    vivreCardInfo: nextInfo,
  };
});

});
}


  function savePlayerInfo(
    seat,
    card,
    infoType
  ) {
    const value =
      card?.revealedInfo?.[
        infoType
      ];

    updatePlayer(
      seat,
      (player) => ({
        ...player,

        vivreCardInfo: {
          ...(player.vivreCardInfo || {}),

          [infoType]:
            Array.isArray(value)
              ? [...value]
              : value,
        },
      })
    );
  }


function finishAction() {
  if (!isMyTurn) {
    return;
  }

  if (!actionUsed) {
    setMessage(
      '先に1つアクションを選んでください。'
    );
    return;
  }

  // オンライン対戦ではサーバーに回答フェーズへの移行を依頼
  if (
    socketRef.current?.connected &&
    onlineState?.roomId
  ) {
    socketRef.current.emit(
      'saikoro:finish-action',
      {
        roomId: String(onlineState.roomId),
      }
    );
    return;
  }

  // ローカル対戦は従来どおり
  setPhase('answer');
  setAnswer('');
  setAnswerUsed(false);

  setMessage(
    '回答フェーズです。1枚ビブカのキャラクター名を入力してください。'
  );
}


function handleAnswerSubmit(event) {
  event.preventDefault();

  const answeringSeat = Number(mySeat ?? 0);

  console.log('[ANSWER DEBUG]', {
    phase,
    turnPlayer,
    answerMode,
    answer,
    currentVivreCard,
    extraCharacter,
  });

  if (
    phase !== 'answer' ||
    Number(turnPlayer) !== answeringSeat ||
    !answerMode
  ) {
    return;
  }

  const input = answer.trim();

  if (!input) {
    return;
  }

  // バクバクの実の所持枚数に応じて回答回数を決定
  const bakubakuCount =
    (players[answeringSeat]?.cards || []).filter(
      (card) => card.id === 'bakubaku'
    ).length;

  const maxAttempts = 1 + bakubakuCount;
  const nextAttempts = answerAttempts + 1;
  const hasMoreAttempts =
    nextAttempts < maxAttempts;

  setAnswerAttempts(nextAttempts);

  // 回答権が残っている場合の共通処理
  const continueAnswering = () => {
    setAnswer('');
    setAnswerMode(null);
    setPhase('answer');
    setMessage(
      `回答権が残っています（残り${maxAttempts - nextAttempts}回）。次の回答先を選んでください。`
    );
  };

  // 回答権を使い切った場合の共通処理
  const finishAnswering = (message) => {
    setAnswer('');
    setAnswerMode(null);
    setMessage(message);

    setTimeout(() => {
      startNextPlayerTurn();
    }, 900);
  };

  // =====================================================
  // 1枚ビブカへの回答
  // =====================================================
  if (answerMode === 'vivre') {
    if (!currentVivreCard) {
      return;
    }

    const correct = isCorrectVivreAnswer
      ? isCorrectVivreAnswer(currentVivreCard, input)
      : isSimpleAnswerCorrect(currentVivreCard, input);

    socketRef.current?.emit('saikoro:answer-result', {
      roomId: String(onlineState?.roomId || ''),
      target: 'vivre',
      answer: input,
      correct,
    });

    setLastAnswer({
      player: players[answeringSeat]?.name || 'プレイヤー',
      answer: input,
      correct,
    });

    setAnswerUsed(true);

    if (correct) {
      handleVivreWin(answeringSeat, input, {
        continueAnswering: hasMoreAttempts,
        finishTurn: true,
      });

      return;
    }

    if (hasMoreAttempts) {
      continueAnswering();
      setLastAnswer({
        player: 'あなた',
        answer: input,
        correct: false,
      });
      return;
    }

    finishAnswering(
      `あなたの回答「${input}」は不正解。回答権を使い切りました。`
    );

    return;
  }

  // =====================================================
  // エクストラキャラへの回答
  // =====================================================
  if (answerMode === 'extra') {
    if (!extraCharacter) {
      setMessage('エクストラキャラが設定されていません。');
      return;
    }

    const normalizeExtraAnswer = (value) =>
      String(value || '')
        .normalize('NFKC')
        .replace(/\s+/g, '')
        .replace(/（.*?）|\(.*?\)/g, '')
        .replace(/・/g, '')
        .toLowerCase();

    const extraName = String(
      extraCharacter.name || ''
    );

    const normalizedInput =
      normalizeExtraAnswer(input);

    const normalizedExtraName =
      normalizeExtraAnswer(extraName);

    const correct = Boolean(
      normalizedInput &&
      normalizedExtraName &&
      normalizedInput === normalizedExtraName
    );

    socketRef.current?.emit('saikoro:answer-result', {
      roomId: String(onlineState?.roomId || ''),
      target: 'extra',
      answer: input,
      correct,
    });

    setLastAnswer({
      player: players[answeringSeat]?.name || 'プレイヤー',
      answer: input,
      correct,
    });

    setAnswerUsed(true);

    if (correct) {
      const character = extraCharacter;

      updatePlayer(answeringSeat, (player) => ({
        ...player,

        extraCharacterCount:
          Number(player.extraCharacterCount || 0) + 1,

        cards: [
          ...(player.cards || []),
          {
            id: `extra-${character.id || character.number || character.name}`,
            type: 'extra',
            name: character.name || '不明',
            description: character.description || '',
            character,
          },
        ],
      }));

      setWinner(answeringSeat);

      if (
        finishGameIfWon(
          answeringSeat,
          Number(players[answeringSeat]?.extraCharacterCount || 0) + 1,
          Number(players[answeringSeat]?.vivreCardCount || 0)
        )
      ) {
        return;
      }

      setRevealResult({
        type: 'extra',
        name: character.name || '不明',
        player: answeringSeat,
      });

      setMessage(
        `正解！あなたが「${character.name || '不明'}」を獲得しました。`
      );

      setAnswer('');
      setAnswerMode(null);

      const nextExtraCharacter =
        randomChoice(extraCharacters);

      syncSaikoroTargets({
        extraCharacter: nextExtraCharacter,
      });

      setExtraCharacter(nextExtraCharacter);

      const nextDescription =
        String(nextExtraCharacter?.description || '');

      setExtraCharacterBoard(
        createExtraCharacterBoard(nextDescription)
      );

      setPlayers((prev) =>
        prev.map((player) => ({
          ...player,
          extraCharacterRevealedIndexes: [],
          extraSpecifiedCount: 0,
          extraRandomCount: 0,
        }))
      );

      setPhase('reveal');

      setTimeout(() => {
        if (hasMoreAttempts) {
          setWinner(null);
          setRevealResult(null);
          setLastAnswer(null);
          setPhase('answer');
          setAnswer('');
          setAnswerMode(null);

          setMessage(
            `エクストラキャラ獲得！回答権が残っています（残り${maxAttempts - nextAttempts}回）。次の回答先を選んでください。`
          );
        } else {
          startNextPlayerTurn();
        }
      }, 1800);

      return;
    }

    if (hasMoreAttempts) {
      continueAnswering();

      setLastAnswer({
        player: 'あなた',
        answer: input,
        correct: false,
      });

      return;
    }

    finishAnswering(
      `あなたの回答「${input}」は不正解。回答権を使い切りました。`
    );

    return;
  }
}

function addActionHistory(
  text
) {
  if (!text) {
    return;
  }

  if (
    socketRef.current?.connected &&
    onlineState?.roomId
  ) {
    socketRef.current.emit('saikoro:history', {
      roomId: String(onlineState.roomId),
      text,
    });
    return;
  }

  setActionHistory(
    (history) => [
      ...history.slice(-99),
      {
        id:
          `${Date.now()}-${Math.random()}`,
        text,
      },
    ]
  );
}

function syncSaikoroTargets(targets = {}) {
  if (
    !socketRef.current?.connected ||
    !onlineState?.roomId
  ) {
    return;
  }

  socketRef.current.emit('saikoro:targets-updated', {
    roomId: String(onlineState.roomId),
    currentVivreProfile:
      targets.currentVivreProfile ?? getCardProfile(currentVivreCard),
    extraCharacter:
      targets.extraCharacter ?? extraCharacter,
  });
}

function startNextPlayerTurn(targets = {}) {
  // オンライン対戦では、回答終了をサーバーに通知する
  if (
    socketRef.current?.connected &&
    onlineState?.roomId
  ) {
    socketRef.current.emit(
      'saikoro:answer',
      {
        roomId: String(onlineState.roomId),
        target: 'extra',
        answer: '',
        currentVivreProfile:
          targets.currentVivreProfile ?? getCardProfile(currentVivreCard),
        extraCharacter:
          targets.extraCharacter ?? extraCharacter,
      }
    );

    return;
  }

  const nextPlayer =
    (turnPlayer + 1) % 4;

  setTurnPlayer(
    nextPlayer
  );

setTakaraUsedCount(0);

setForgeUsedThisTurn(false);
setCardPurchasedThisTurn(false);

  setPhase(
    'dice'
  );

  setActionUsed(
    false
  );

  setAnswerUsed(
    false
  );

  setAnswer('');

  setAnswerMode(
    null
  );

  setLastAnswer(
    null
  );

  setWinner(
    null
  );

setRevealResult(
  null
);

  setDiceResult(
    null
  );

  setDiceRolling(
    false
  );

  setShowDiceResults(
    false
  );

  setAllDiceResults(
    {}
  );

  setSelectedInfo(
    null
  );

  setMessage(
    `${players[nextPlayer]?.name || `${nextPlayer + 1}P`}のターンです。`
  );

addActionHistory(
  `${players[nextPlayer]?.name || `${nextPlayer + 1}P`}のターン開始`
);

  setTimeout(() => {
    applyStartTurnCardEffects(
      nextPlayer
    );
  }, 50);
}

function handleVivreWin(seat, submittedAnswer, options = {}) {
const profile =
getCardProfile(
currentVivreCard
);

if (!profile) {
return;
}

const name =
String(
profile.name ||
submittedAnswer ||
'不明'
);

updatePlayer(
seat,
(player) => ({
...player,


  vivreCardCount:
    Number(
      player.vivreCardCount ||
        0
    ) + 1,

  vivreCardInfo: {},

  cards: [
    ...(player.cards || []),
    {
      id:
        `vivre-${profile.id || profile.number || name}`,
      type: 'vivre',
      name,
      profile,
    },
  ],
})


);

if (
  finishGameIfWon(
    seat,
    Number(players[seat]?.extraCharacterCount || 0),
    Number(players[seat]?.vivreCardCount || 0) + 1
  )
) {
  return;
}

// 全プレイヤーの1枚ビブカ調査情報をリセット
setPlayers((prev) =>
prev.map((player) => ({
...player,
vivreCardInfo: {},
}))
);

setWinner(
seat
);

setRevealResult({
type: 'vivre',
name,
player: seat,
});

setPhase(
'reveal'
);

setMessage(
`正解！${players[seat]?.name || `${seat + 1}P`}が「${name}」を獲得しました。`
);

setTimeout(
() => {
replaceVivreCard(options);
},
1800
);
}


function replaceVivreCard(options = {}) {
  const profile = getCardProfile(currentVivreCard);

  const oldId = String(
    profile?.id ??
    profile?.number ??
    profile?.name ??
    ''
  );

  const nextUsed = oldId
    ? [...usedVivreIds, oldId]
    : usedVivreIds;

  const nextCard = chooseNewVivreCard(
    profiles,
    nextUsed
  );

  syncSaikoroTargets({
    currentVivreProfile: getCardProfile(nextCard),
  });

  setUsedVivreIds(nextUsed);
  setCurrentVivreCard(nextCard);

  setAnswer('');
  setAnswerMode(null);
  setLastAnswer(null);
  setWinner(null);
  setRevealResult(null);

  if (options.finishTurn) {
    if (options.continueAnswering) {
      setTurnPlayer(0);
      setPhase('answer');

      setMessage(
        '新しい1枚ビブカが補充されました。残りの回答権を使えます。回答先を選んでください。'
      );
    } else {
      startNextPlayerTurn({
        currentVivreProfile: getCardProfile(nextCard),
      });
    }

    return;
  }

  // 既存の通常処理は維持
  setActionUsed(false);
  setAnswerUsed(false);
  setAnswerAttempts(0);
  setTurnPlayer(0);
  setPhase('action');

  setMessage(
    '新しい1枚ビブカが補充されました。あなたのターンです。'
  );
}


function handleEndMyTurn() {
  if (!isMyTurn) {
    return;
  }

  if (
    socketRef.current?.connected &&
    onlineState?.effectsReady !== true
  ) {
    setMessage('全員のダイス効果処理が終わるまでお待ちください。');
    return;
  }

  if (
    tactResourceSelecting ||
    tactResourceRemaining > 0
  ) {
    setMessage(
      '魔法の天候棒の資源選択を終えてください。'
    );
    return;
  }

  // オンライン対戦：サーバーに購入終了を通知する
  if (
    socketRef.current?.connected &&
    onlineState?.roomId
  ) {
    socketRef.current.emit(
      'saikoro:finish-action',
      {
        roomId: String(onlineState.roomId),
      }
    );

    return;
  }

  // ローカル対戦：従来どおり画面を切り替える
  setPhase('answer');
  setAnswer('');
  setAnswerMode(null);
  setAnswerUsed(false);
  setLastAnswer(null);

  setMessage(
    '回答する項目を選んでください。'
  );
}
  function handlePlayerClick(
    player
  ) {
    setSelectedPlayer(
      player
    );

    setShowPlayerInfo(
      true
    );
  }

  function finishGameIfWon(seat, extraCount, vivreCount) {
    if (gameFinishedRef.current) {
      return true;
    }

    const extra = Number(extraCount || 0);
    const vivre = Number(vivreCount || 0);
    const total = extra + vivre;

    if (
      extra < 1 ||
      vivre < 1 ||
      total < victoryTarget
    ) {
      return false;
    }

    gameFinishedRef.current = true;
    setGameWinner(seat);
    setPhase('result');
    setMessage(
      `${players[seat]?.name || `${seat + 1}P`}が勝利しました！`
    );

    return true;
  }

  function handleStartGame() {
    if (
      socketRef.current?.connected &&
      onlineState?.roomId
    ) {
      const startingPlayer =
        startingPlayerMode === 'random'
          ? Math.floor(Math.random() * 4)
          : Number(specifiedStartingPlayer);

      socketRef.current.emit('saikoro:start-request', {
        roomId: String(onlineState.roomId),
        currentVivreProfile: getCardProfile(currentVivreCard),
        extraCharacter,
        victoryTarget,
        startingPlayer,
      });

      setMessage('全員の準備完了を待っています。');
      return;
    }
    gameFinishedRef.current = false;
    setGameWinner(null);

    setRound(1);

    const firstPlayer =
      startingPlayerMode === 'random'
        ? Math.floor(Math.random() * 4)
        : Number(specifiedStartingPlayer);

    setPlayers(
      clonePlayers().map((player) => {
        const order =
          (player.seat - firstPlayer + 4) % 4;

        return {
          ...player,
          resources: {
            ...INITIAL_RESOURCES[order],
          },
        };
      })
    );

    setTurnPlayer(firstPlayer);
    setAnswer('');
    setAnswerMode(null);
    setLastAnswer(null);
    setRevealResult(null);
    setWinner(null);
    setDiceResult(null);
    setDiceRolling(false);
    setShowDiceResults(false);
    setAllDiceResults({});
    setActionUsed(false);
    setAnswerUsed(false);
    setAnswerAttempts(0);
    setActionHistory([]);
    setSelectedInfo(null);
    setUsedVivreIds([]);

    if (profiles.length > 0) {
      setCurrentVivreCard(
        chooseNewVivreCard(profiles, [])
      );
    }

    setPhase('dice');
    setMessage('ゲーム開始！全員がダイスを振ります。');
  }


  function resetGame() {
    setPlayers(
      clonePlayers()
    );

    setRound(
      1
    );

    setTurnPlayer(
      0
    );

    setPhase(
      'dice'
    );

    setAnswer('');

    setMessage(
      'ゲームをリセットしました。ダイスを振ってください。'
    );

    setDiceResult(
      null
    );

    setActionUsed(
      false
    );

    setAnswerUsed(
      false
    );

    setWinner(
      null
    );

    setLastAnswer(
      null
    );

    setSelectedInfo(
      null
    );

    setUsedVivreIds(
      []
    );

    if (
      profiles.length
    ) {
      setCurrentVivreCard(
        chooseNewVivreCard(
          profiles,
          []
        )
      );
    }
  }

  if (
    loading
  ) {
    return (
      <main
        style={styles.page}
      >
        <div
          style={styles.loading}
        >
          <div
            style={styles.loadingTitle}
          >
            看板たぬき
          </div>

          <div>
            1枚ビブカを読み込んでいます……
          </div>

          <div
            style={styles.loadingSub}
          >
            profile2.xlsx
          </div>
        </div>
      </main>
    );
  }

  if (
    phase === 'error'
  ) {
    return (
      <main
        style={styles.page}
      >
        <div
          style={styles.errorBox}
        >
          <h1>
            看板たぬき
          </h1>

          <p>
            {loadError}
          </p>

          <button
            onClick={() =>
              window.location.reload()
            }
            style={{
  ...styles.primaryButton,
  width: '100%',
  minHeight: 64,
  fontSize: 22,
  fontWeight: 900,
}}
          >
            再読み込み
          </button>
        </div>
      </main>
    );
  }

  if (phase === 'setup') {
    return (
      <main style={styles.page}>
        <div
          style={{
            ...styles.gameShell,
            maxWidth: 760,
            margin: '40px auto',
            padding: 28,
          }}
        >
          <h1 style={styles.title}>
            看板たぬき
          </h1>

          <h2>勝利目標</h2>

          <p>
            エクストラキャラとビブカの合計獲得数を選んでね。
          </p>

          <div style={{ display: 'flex', gap: 12 }}>
            {[3, 5].map((target) => (
              <button
                key={target}
                type="button"
                onClick={() => setVictoryTarget(target)}
                style={{
                  ...styles.primaryButton,
                  flex: 1,
                  opacity: victoryTarget === target ? 1 : 0.55,
                  border:
                    victoryTarget === target
                      ? '3px solid #fbbf24'
                      : '1px solid #888',
                }}
              >
                {target}点で勝利
              </button>
            ))}
          </div>

          <h2 style={{ marginTop: 28 }}>
            先攻プレイヤー
          </h2>

          <div
            style={{
              display: 'flex',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <button
              type="button"
              onClick={() => setStartingPlayerMode('random')}
              style={{
                ...styles.primaryButton,
                opacity:
                  startingPlayerMode === 'random' ? 1 : 0.55,
              }}
            >
              ランダム
            </button>

            <button
              type="button"
              onClick={() => setStartingPlayerMode('specified')}
              style={{
                ...styles.primaryButton,
                opacity:
                  startingPlayerMode === 'specified' ? 1 : 0.55,
              }}
            >
              プレイヤーを指定
            </button>
          </div>

          {startingPlayerMode === 'specified' && (
            <div
              style={{
                display: 'flex',
                gap: 8,
                flexWrap: 'wrap',
                marginTop: 16,
              }}
            >
              {[0, 1, 2, 3].map((seat) => (
                <button
                  key={seat}
                  type="button"
                  onClick={() => setSpecifiedStartingPlayer(seat)}
                  style={{
                    ...styles.primaryButton,
                    opacity:
                      specifiedStartingPlayer === seat ? 1 : 0.55,
                  }}
                >
                  {seat + 1}P
                </button>
              ))}
            </div>
          )}

          <p style={{ marginTop: 24, lineHeight: 1.8 }}>
            勝利するには、エクストラキャラとビブカをそれぞれ1枚以上獲得する必要があります。
            合計獲得数が設定した目標点に到達するとゲーム終了です。
          </p>

          <button
            type="button"
            onClick={handleStartGame}
            style={{
              ...styles.primaryButton,
              width: '100%',
              minHeight: 64,
              marginTop: 16,
              fontSize: 24,
            }}
          >
            ゲーム開始
          </button>
        </div>
      </main>
    );
  }


  if (phase === 'result') {
    const rankedPlayers = [...players].sort((a, b) => {
      const scoreA =
        Number(a.extraCharacterCount || 0) +
        Number(a.vivreCardCount || 0);

      const scoreB =
        Number(b.extraCharacterCount || 0) +
        Number(b.vivreCardCount || 0);

      return scoreB - scoreA;
    });

    const winnerPlayer = players.find(
      (player) => player.seat === gameWinner
    );

    return (
      <main style={styles.page}>
        <div
          style={{
            ...styles.gameShell,
            maxWidth: 800,
            margin: '40px auto',
            padding: 28,
          }}
        >
          <h1 style={styles.title}>
            ゲーム終了！
          </h1>

          <h2
            style={{
              textAlign: 'center',
              marginTop: 24,
            }}
          >
            🏆 {winnerPlayer?.name || `${Number(gameWinner) + 1}P`} の勝利！
          </h2>

          <p style={{ textAlign: 'center' }}>
            勝利目標：{victoryTarget}点
          </p>

          <h2 style={{ marginTop: 28 }}>
            最終ランキング
          </h2>

          {rankedPlayers.map((player, index) => {
            const extra =
              Number(player.extraCharacterCount || 0);

            const vivre =
              Number(player.vivreCardCount || 0);

            const total = extra + vivre;

            return (
              <div
                key={player.seat}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '16px 12px',
                  marginTop: 10,
                  borderRadius: 12,
                  border:
                    player.seat === gameWinner
                      ? '3px solid #fbbf24'
                      : '1px solid #888',
                  background:
                    player.seat === gameWinner
                      ? 'rgba(251, 191, 36, 0.12)'
                      : 'transparent',
                  flexWrap: 'wrap',
                }}
              >
                <strong>
                  {index + 1}位　{player.name}
                  {player.seat === gameWinner ? ' 🏆' : ''}
                </strong>

                <span>エクストラ {extra}枚</span>

                <span>ビブカ {vivre}枚</span>

                <strong>合計 {total}点</strong>
              </div>
            );
          })}

          <button
            type="button"
            onClick={resetGame}
            style={{
              ...styles.primaryButton,
              width: '100%',
              minHeight: 60,
              marginTop: 28,
              fontSize: 22,
            }}
          >
            設定に戻ってもう一度遊ぶ
          </button>

          <FreeRematchButtons roomId={onlineState?.roomId} />
        </div>
      </main>
    );
  }

return (
  <main
    className="saikoro-mobile-page"
    style={styles.page}
  >

    <style jsx global>{`
      @media (max-width: 640px) {
        .saikoro-mobile-page {
          min-width: 0 !important;
          width: 100vw !important;
          max-width: 100vw !important;
          overflow-x: hidden !important;
        }

        .saikoro-mobile-page input,
        .saikoro-mobile-page textarea,
        .saikoro-mobile-page select {
          -webkit-text-size-adjust: 100% !important;
        }
      }
    `}</style>

    <div
      style={{
        ...styles.gameShell,
        zoom: mobileBoardScale,
      }}
    >
      <header
        style={styles.header}
      >
        <div>
          <div
            style={styles.eyebrow}
          >
            SAikORO KNOWLEDGE GAME
          </div>

          <h1
            style={styles.title}
          >
            看板たぬき
          </h1>
        </div>

        <div
          style={styles.headerRight}
        >
          <div
            style={styles.roundBadge}
          >
            ラウンド {round}
          </div>

          <div
            style={styles.phaseText}
          >
            {phase === 'dice'
              ? '全員ダイス'
              : phase === 'action'
                ? `${currentPlayer?.name || ''} のアクション`
                : phase === 'answer'
                  ? '回答フェーズ'                  
                     : phase === 'reveal'
                      ? '正解！'
                      : ''}
          </div>
        </div>
      </header>

      {/* =====================================================
          4人のプレイヤー
      ====================================================== */}
      <section
        style={styles.playerStrip}
      >
        {players.map(
          (player) => {
            const isMe =
              player.seat === mySeatIndex;

            const isTurn =
              player.seat ===
              turnPlayer;

            const isWinner =
              winner ===
              player.seat;

            return (
              <button
                key={
                  player.seat
                }
                type="button"
                onClick={() =>
                  handlePlayerClick(
                    player
                  )
                }
                style={{
                  ...styles.playerCard,

                  ...(isTurn
                    ? styles.playerTurn
                    : {}),

                  ...(isMe
                    ? styles.playerMe
                    : {}),

                  ...(isWinner
                    ? styles.playerWinner
                    : {}),
                }}
              >
                <div
                  style={
                    styles.playerTop
                  }
                >
                  <div
                    style={
                      styles.playerName
                    }
                  >
                    <span
                      style={
                        styles.playerAvatar
                      }
                    >
                      {player.seat ===
                      0
                        ? '👑'
                        : player.seat ===
                            1
                          ? '🏴‍☠️'
                          : player.seat ===
                              2
                            ? '☠️'
                            : '🏝️'}
                    </span>

                    <span>
                      {player.name}
                    </span>
                  </div>

                  {isTurn && (
                    <span
                      style={
                        styles.turnBadge
                      }
                    >
                      手番
                    </span>
                  )}
                </div>

                <div
                  style={
                    styles.resourceRow
                  }
                >
<ResourceBox
  type="berry"
  value={
    player
      ?.resources
      ?.berry ?? 0
  }
  max={
    player
      ?.maxResources
      ?.berry ?? 12
  }
/>

<ResourceBox
  type="verse"
  value={
    player
      ?.resources
      ?.verse ?? 0
  }
  max={
    player
      ?.maxResources
      ?.verse ?? 6
  }
/>

<ResourceBox
  type="eternal"
  value={
    player
      ?.resources
      ?.eternal ?? 0
  }
  max={
    player
      ?.maxResources
      ?.eternal ?? 6
  }
/>
                </div>

                <div
                  style={
                    styles.playerBottom
                  }
                >
                  <div>
                    カード
                    <strong>
                      {
                        player.cards
                          ?.length ??
                        0
                      }
                    </strong>
                  </div>

                  <div>
                    ビブカ
                    <strong>
                      {
                        player
                          .vivreCardCount ??
                        0
                      }
                    </strong>
                  </div>
                  <div>
                    エクストラ
                    <strong>
                      {
                        player
                          .extraCharacterCount ??
                        0
                      }
                    </strong>
                  </div>
                </div>
              </button>
            );
          }
        )}
      </section>

      {/* =====================================================
          あなたのサイコロ
          プレイヤー4人のすぐ下
      ====================================================== */}
 <section
  style={
    styles.diceWorkshop
  }
>
  <div
    style={
      styles.diceWorkshopHeader
    }
  >
    <div>
      <div
        style={
          styles.diceWorkshopEyebrow
        }
      >
        YOUR DICE WORKSHOP
      </div>

      <div
        style={
          styles.diceWorkshopTitle
        }
      >
        あなたのサイコロ
      </div>
    </div>

    <div
      style={
        styles.diceWorkshopResource
      }
    >
      手持ちの資源

      <div
        style={
          styles.diceWorkshopResourceRow
        }
      >
<ResourceBox
  type="berry"
  value={
    myPlayer
      ?.resources
      ?.berry ?? 0
  }
  max={
    myPlayer
      ?.maxResources
      ?.berry ?? 12
  }
/>

<ResourceBox
  type="verse"
  value={
    myPlayer
      ?.resources
      ?.verse ?? 0
  }
  max={
    myPlayer
      ?.maxResources
      ?.verse ?? 6
  }
/>

<ResourceBox
  type="eternal"
  value={
    myPlayer
      ?.resources
      ?.eternal ?? 0
  }
  max={
    myPlayer
      ?.maxResources
      ?.eternal ?? 6
  }
/>
      </div>
    </div>
  </div>

  <div
    style={
      styles.diceWorkshopBody
    }
  >
    {/* ==============================
        サイコロA
    ============================== */}
    <div
      style={
        styles.diceWorkshopSide
      }
    >
      <div
        style={
          styles.diceWorkshopSideTitle
        }
      >
        サイコロA
      </div>

      <DiceFaceList
        title=""
        dice={
          myPlayer?.diceA ||
          INITIAL_DICE_A
        }
      />
    </div>

    {/* ==============================
        3DサイコロA
    ============================== */}
<Dice3D
  label="サイコロA"
  dice={
    diceDisplayPlayer?.diceA ||
    INITIAL_DICE_A
  }
rotation={
  impactDialRolling &&
  impactDialRollingType === 'a'
    ? impactDialDiceRotation.a
    : yomiyomiRolling &&
      yomiyomiRollingType === 'a'
      ? yomiyomiDiceRotation.a
      : dice3DRotation.a
}
  result={
    yomiyomiRolling &&
    yomiyomiRollingType === 'a'
      ? yomiyomiRollResult
      : allDiceResults?.[diceDisplayPlayer?.seat]?.a
  }
rolling={
  diceRolling ||
  (
    impactDialRolling &&
    impactDialRollingType === 'a'
  ) ||
  (
    yomiyomiRolling &&
    yomiyomiRollingType === 'a'
  )
}
/>

    {/* ==============================
        3DサイコロB
    ============================== */}
<Dice3D
  label="サイコロB"
  dice={
    diceDisplayPlayer?.diceB ||
    INITIAL_DICE_B
  }
 rotation={
  impactDialRolling &&
  impactDialRollingType === 'b'
    ? impactDialDiceRotation.b
    : yomiyomiRolling &&
      yomiyomiRollingType === 'b'
      ? yomiyomiDiceRotation.b
      : dice3DRotation.b
}
  result={
    yomiyomiRolling &&
    yomiyomiRollingType === 'b'
      ? yomiyomiRollResult
      : allDiceResults?.[diceDisplayPlayer?.seat]?.b
  }
  rolling={
  diceRolling ||
  (
    impactDialRolling &&
    impactDialRollingType === 'b'
  ) ||
  (
    yomiyomiRolling &&
    yomiyomiRollingType === 'b'
  )
}
/>

    {/* ==============================
        サイコロB
    ============================== */}
    <div
      style={
        styles.diceWorkshopSide
      }
    >
      <div
        style={
          styles.diceWorkshopSideTitle
        }
      >
        サイコロB
      </div>

      <DiceFaceList
        title=""
        dice={
          diceDisplayPlayer?.diceB ||
          INITIAL_DICE_B
        }
      />
    </div>


{/* ==============================
    全員のダイス結果
    常時表示
============================== */}
<div
  style={{
    background: 'rgba(255,253,242,0.72)',
    border: '2px solid rgba(128,99,63,0.35)',
    borderRadius: '10px',
    padding: '8px 10px',
    minHeight: '150px',
    boxSizing: 'border-box',
  }}
>
  <div
    style={{
      fontSize: '14px',
      fontWeight: '900',
      color: '#3d2c1b',
      marginBottom: '7px',
      textAlign: 'center',
    }}
  >
    🎲 全員のダイス結果
  </div>

  <div
    style={{
      display: 'grid',
      gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
      gap: '6px',
    }}
  >
    {players.map((player) => {
      const result = allDiceResults?.[player.seat];

      // 資源1個分のアイコンを表示
      const renderSingleResultIcon = (face) => {
        if (!face) {
          return null;
        }

        if (face.type === 'manemane') {
          return (
            <img
              src="/saikoro/manedice.png"
              alt="マネマネマス"
              style={{
                width: '18px',
                height: '18px',
                objectFit: 'contain',
                flexShrink: 0,
              }}
            />
          );
        }

        if (face.type === 'tact') {
          return (
            <img
              src="/saikoro/tactdice.png"
              alt="魔法の天候棒"
              style={{
                width: '18px',
                height: '18px',
                objectFit: 'contain',
                flexShrink: 0,
              }}
            />
          );
        }

        const icon = RESOURCE_ICONS[face.type];

        if (!icon) {
          return (
            <span
              style={{
                fontSize: '10px',
                color: '#8c7a62',
              }}
            >
              {RESOURCE_NAMES[face.type] || face.type}
            </span>
          );
        }

        return (
          <img
            src={icon}
            alt={RESOURCE_NAMES[face.type] || face.type}
            style={{
              width: '18px',
              height: '18px',
              objectFit: 'contain',
              flexShrink: 0,
            }}
          />
        );
      };

      // ダイス面のアイコンを表示
      const renderResultIcon = (resultFace) => {
        if (!resultFace) {
          return (
            <span
              style={{
                fontSize: '18px',
                color: '#8c7a62',
              }}
            >
              ？
            </span>
          );
        }

        if (
          (resultFace.type === 'combo' ||
            resultFace.type === 'choice') &&
          Array.isArray(resultFace.faces)
        ) {
          const isChoice = resultFace.type === 'choice';

          return (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexWrap: 'wrap',
                gap: '1px',
                maxWidth: '64px',
              }}
            >
              {resultFace.faces.map((face, index) => (
                <span
                  key={`${player.seat}-${resultFace.type}-${index}`}
                  style={{
                    display: 'contents',
                  }}
                >
                  {index > 0 && (
                    <span
                      style={{
                        fontSize: isChoice ? '7px' : '10px',
                        fontWeight: '900',
                        color: '#806f57',
                      }}
                    >
                      {isChoice ? 'OR' : '+'}
                    </span>
                  )}
                  {renderSingleResultIcon(face)}
                </span>
              ))}
            </div>
          );
        }

        return renderSingleResultIcon(resultFace);
      };

      // ダイス面の名前を表示
      const renderResultName = (resultFace) => {
        if (!resultFace) {
          return '---';
        }

        if (resultFace.type === 'manemane') {
          return 'マネマネマス';
        }

        if (resultFace.type === 'tact') {
          return '魔法の天候棒';
        }

        if (
          (resultFace.type === 'combo' ||
            resultFace.type === 'choice') &&
          Array.isArray(resultFace.faces)
        ) {
          const separator =
            resultFace.type === 'choice' ? ' OR ' : ' ＋ ';

          return resultFace.faces
            .map((face) => {
              if (!face) {
                return '---';
              }

              if (face.type === 'manemane') {
                return 'マネマネマス';
              }

              return RESOURCE_NAMES[face.type] || face.type;
            })
            .join(separator);
        }

        return RESOURCE_NAMES[resultFace.type] || resultFace.type;
      };

      return (
        <div
          key={player.seat}
          style={{
            background: 'rgba(255,255,255,0.62)',
            border: '1px solid rgba(128,99,63,0.25)',
            borderRadius: '7px',
            padding: '6px 4px',
            textAlign: 'center',
            minWidth: 0,
          }}
        >
          <div
            style={{
              fontSize: '11px',
              fontWeight: '900',
              color: '#4b3926',
              marginBottom: '4px',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {player.name}
          </div>

          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center',
              gap: '5px',
            }}
          >
            <div
              style={{
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 0,
              }}
            >
              {renderResultIcon(result?.a)}
            </div>

            <span
              style={{
                fontSize: '11px',
                color: '#806f57',
                fontWeight: '900',
              }}
            >
              ＋
            </span>

            <div
              style={{
                width: '32px',
                height: '32px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minWidth: 0,
              }}
            >
              {renderResultIcon(result?.b)}
            </div>
          </div>

          <div
            style={{
              marginTop: '3px',
              fontSize: '9px',
              color: '#786348',
              fontWeight: '800',
              whiteSpace: 'normal',
              overflowWrap: 'anywhere',
            }}
          >
            {renderResultName(result?.a)}
            {' ＋ '}
            {renderResultName(result?.b)}
          </div>
        </div>
      );
    })}
  </div>
</div>

{diceRolling && (
  <div
    style={styles.diceWorkshopRollingText}
  >
    ダイスを振っています……
  </div>
)}
  </div>
</section>

{/* =====================================================
          ビブカ・メインボード
====================================================== */}
      <section
        style={styles.board}
      >
        <div
          style={styles.boardTop}
        >
          <div>
            <div
              style={
                styles.boardLabel
              }
            >
              現在の手番
            </div>

            <div
              style={
                styles.boardTurn
              }
            >
              {currentPlayer?.name ||
                '---'}
            </div>
          </div>

          <div
            style={
              styles.boardMessage
            }
          >
            {message}
          </div>
        </div>

<div
  style={{
    ...styles.boardContent,
    gridTemplateColumns:
      '1fr 1fr',
    gap: 18,
    alignItems: 'start',
  }}
>
          {/* ================================================== */}
          {/* 1枚ビブカ */}
          {/* ================================================== */}

          <section
            style={{
              ...styles.centerPanel,
              minWidth: 0,
            }}
          >
            <div
              style={
                styles.centerLabel
              }
            >
              1枚ビブカ
            </div>

            <div
              style={
                styles.vivreCard
              }
            >
              <div
                style={
                  styles.vivreCardHeader
                }
              >
                <span>
                  VIVRE CARD
                </span>

                <span>
                  1枚
                </span>
              </div>

              <div
                style={
                  styles.vivreQuestion
                }
              >
                このキャラクターは誰？
              </div>

{extraCharacterSelecting && (
  <div
    style={
      styles.extraCharacterSelectingMessage
    }
  >
    公開する文字の位置を選択してください
  </div>
)}

              <div
                style={
                  styles.vivreHiddenName
                }
              >
                ？？？？？？？
              </div>

              <div
                style={
                  styles.infoGrid
                }
              >
                {infoSummary.map(
                  (item) => (
                    <div
                      key={
                        item.type
                      }
                      style={{
                        ...styles.infoCell,

                        ...(selectedInfo ===
                        item.type
                          ? styles.infoCellSelected
                          : {}),
                      }}
                    >

                      <div
                        style={
                          styles.infoValue
                        }
                      >
                        {item.value}
                      </div>
                    </div>

                  )
                )}
              </div>

              <div
                style={
                  styles.cardFooter
                }
              >
                <span>
                  正解したプレイヤーが獲得
                </span>

                <span>
                  現在：
                  {myPlayer
                    ?.vivreCardCount ??
                    0}
                  枚
                </span>
              </div>
            </div>

            {phase ===
              'action' &&
              isMyTurn && (
              <button
                type="button"
                onClick={() =>
                  setShowInfoShop(
                    true
                  )
                }
                style={{
                  ...styles.actionButton,

                  width:
                    '100%',
                  marginTop:
                    '10px',
                }}
              >
                🔎 ビブカ情報を買う
              </button>
            )}

            {lastAnswer && (
              <div
                style={{
                  ...styles.answerNotice,

                  background:
                    lastAnswer.correct
                      ? '#153b22'
                      : '#3b2020',

                  borderColor:
                    lastAnswer.correct
                      ? '#2c8b4a'
                      : '#8b3434',
                }}
              >
                <strong>
                  {lastAnswer.player}
                </strong>

                <span>
                  「
                  {lastAnswer.answer}
                  」
                </span>

                <span>
                  {lastAnswer.correct
                    ? '正解！'
                    : '不正解'}
                </span>
              </div>
            )}

{(takaraRolling || takaraResult !== null) && (
  <div
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 9999,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(15, 12, 8, 0.72)',
      perspective: '1000px',
    }}
  >


<style>{`
  @keyframes takaraDiceThrow {
    0% {
      transform: translateY(100px) scale(0.35);
      opacity: 0;
    }
    20% {
      transform: translateY(-35px) scale(1.25);
      opacity: 1;
    }
    45% {
      transform: translateY(12px) scale(1.15);
      opacity: 1;
    }
    70% {
      transform: translateY(-12px) scale(1.08);
      opacity: 1;
    }
    100% {
      transform: translateY(0) scale(1);
      opacity: 1;
    }
  }

  @keyframes takaraCubeSpin {
    0% {
      transform: rotateX(0deg) rotateY(0deg);
    }
    20% {
      transform: rotateX(180deg) rotateY(180deg);
    }
    45% {
      transform: rotateX(400deg) rotateY(320deg);
    }
    70% {
      transform: rotateX(600deg) rotateY(540deg);
    }
    100% {
      transform: rotateX(720deg) rotateY(720deg);
    }
  }

  @keyframes takaraShadowPulse {
    0%, 100% {
      transform: scale(0.7);
      opacity: 0.2;
    }
    50% {
      transform: scale(1.2);
      opacity: 0.55;
    }
  }

  @keyframes takaraResultPop {
    0% {
      opacity: 0;
      transform: scale(0.5);
    }
    75% {
      opacity: 1;
      transform: scale(1.12);
    }
    100% {
      opacity: 1;
      transform: scale(1);
    }
  }
`}</style>


    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 24,
        padding: 24,
        width: '100%',
      }}
    >
      <div
        style={{
          color: '#ffe5a1',
          fontSize: 25,
          fontWeight: 1000,
          textShadow: '0 3px 8px #000',
          textAlign: 'center',
        }}
      >
        {takaraRolling
          ? '食糧宝船！ミニダイス！'
          : 'ミニダイスの出目！'}
      </div>

      <div
        style={{
          position: 'relative',
          width: 220,
          height: 220,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            position: 'absolute',
            bottom: 18,
            width: 140,
            height: 30,
            borderRadius: '50%',
            background: 'rgba(0,0,0,0.7)',
            filter: 'blur(12px)',
            animation: takaraRolling
              ? 'takaraShadowPulse 0.5s infinite'
              : 'none',
          }}
        />


        <div
          style={{
            position: 'relative',
            width: 112,
            height: 112,
            transformStyle: 'preserve-3d',
            animation: takaraRolling
              ? 'takaraCubeSpin 1.5s cubic-bezier(.15,.75,.2,1) forwards'
              : 'none',
          }}
        >


          {[
            { name: 'front', transform: 'translateZ(56px)' },
            { name: 'back', transform: 'rotateY(180deg) translateZ(56px)' },
            { name: 'right', transform: 'rotateY(90deg) translateZ(56px)' },
            { name: 'left', transform: 'rotateY(-90deg) translateZ(56px)' },
            { name: 'top', transform: 'rotateX(90deg) translateZ(56px)' },
            { name: 'bottom', transform: 'rotateX(-90deg) translateZ(56px)' },
          ].map((face, index) => {
            const faceGold =
              index === mySeatIndex && takaraResult !== null
                ? takaraResult
                : index === 1
                  ? 3
                  : index === 2
                    ? 2
                    : 1;

            return (
              <div
                key={face.name}
                style={{
                  position: 'absolute',
                  inset: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 3,
                  boxSizing: 'border-box',
                  border: '4px solid #80501b',
                  borderRadius: 16,
                  background: 'linear-gradient(145deg, #fff9df, #e8bd66)',
                  boxShadow: 'inset 0 0 12px rgba(100,50,0,0.2)',
                  backfaceVisibility: 'hidden',
                  transform: face.transform,
                }}
              >
                <img
                  src="/saikoro/berry.png"
                  alt="ベリー"
                  style={{
                    width: 49,
                    height: 49,
                    objectFit: 'contain',
                  }}
                />
                <div
                  style={{
                    fontSize: 24,
                    fontWeight: 1000,
                    color: '#633c12',
                    lineHeight: 1,
                  }}
                >
                  ×{faceGold}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {takaraRolling ? (
        <div
          style={{
            color: '#fff',
            fontSize: 17,
            fontWeight: 900,
            textShadow: '0 2px 5px #000',
          }}
        >
          ミニダイスを回します
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: 12,
            animation: 'takaraResultPop 250ms ease-out',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 10,
              padding: '12px 22px',
              borderRadius: 16,
              background: 'linear-gradient(145deg, #fff4bd, #e9b34d)',
              border: '3px solid #8b571a',
              boxShadow: '0 6px 20px rgba(0,0,0,0.4)',
            }}
          >
            <img
              src="/saikoro/berry.png"
              alt="ベリー"
              style={{
                width: 42,
                height: 42,
                objectFit: 'contain',
              }}
            />
            <span
              style={{
                color: '#60390e',
                fontSize: 29,
                fontWeight: 1000,
              }}
            >
              ベリー +{takaraResult}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setTakaraResult(null)}
            style={{
              border: '2px solid #f5d38c',
              borderRadius: 999,
              padding: '10px 30px',
              background: '#75471c',
              color: '#fff',
              fontSize: 16,
              fontWeight: 900,
              cursor: 'pointer',
            }}
          >
            OK
          </button>
        </div>
      )}
    </div>
  </div>
)}

{(revealResult || lastAnswer) && (
  <div
    style={{
      ...styles.winPanel,
      background: lastAnswer?.correct === false ? '#fee2e2' : '#dcfce7',
      borderColor: lastAnswer?.correct === false ? '#dc2626' : '#16a34a',
      color: lastAnswer?.correct === false ? '#7f1d1d' : '#14532d',
    }}
  >
    <div
      style={
        styles.winTitle
      }
    >
      {lastAnswer?.correct === false ? '不正解' : '正解！'}
    </div>

    <div
      style={
        styles.winAnswer
      }
    >
      「{revealResult?.name || lastAnswer?.answer || ''}」
    </div>

    <div>
      {lastAnswer?.player || players[revealResult?.player]?.name || 'プレイヤー'}さんが
      「{lastAnswer?.answer || revealResult?.name || ''}」と回答しました
    </div>

    {revealResult && lastAnswer?.correct !== false && (
      <div>
        {players[revealResult.player]?.name || 'プレイヤー'}が獲得しました
      </div>
    )}
  </div>
            )}

            {phase === 'action' &&
  isMyTurn && (
              <div
                style={{
                  marginTop: 12,
                  padding: '12px 14px',
                  borderRadius: 10,
                  background:
                    'rgba(48,66,38,0.72)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 8,
                  alignItems: 'flex-start',
                }}
              >
                {Array.isArray(
  myPlayer?.cards
) &&
  myPlayer.cards.some(
    (card) =>
      card?.id ===
      'yomiyomi'
  ) &&
  yomiyomiUsed <
    myPlayer.cards.filter(
      (card) =>
        card?.id ===
        'yomiyomi'
    ).length &&
  !yomiyomiSelecting && (
    <button
      type="button"
      onClick={
        handleYomiyomiUse
      }
      style={{
        ...styles.primaryButton,
        minHeight: 48,
        padding:
          '8px 14px',
        fontSize: 16,
        fontWeight: 900,
      }}
    >
      ヨミヨミの実を使用
    </button>
  )}


{Array.isArray(myPlayer?.cards) &&
  myPlayer.cards.some(
    (card) => card?.id === 'takara'
  ) &&
  takaraUsedCount <
    myPlayer.cards.filter(
      (card) => card?.id === 'takara'
    ).length && (
    <button
      type="button"
      disabled={takaraRolling}
      onClick={handleTakaraUse}
      style={{
        ...styles.primaryButton,
        minHeight: 48,
        padding: '8px 14px',
        fontSize: 16,
        fontWeight: 900,
        opacity: takaraRolling ? 0.5 : 1,
      }}
    >
      食糧宝船を使用
    </button>
  )}


              

{Array.isArray(myPlayer?.cards) &&
  myPlayer.cards.some(
    (card) => card?.id === 'news'
  ) &&
  newsUsedCount <
    myPlayer.cards.filter(
      (card) => card?.id === 'news'
    ).length &&
  !newsSelecting && (
    <button
      type="button"
      disabled={!isMyTurn || phase !== 'action'}
      onClick={() => setNewsSelecting(true)}
      style={{
        ...styles.primaryButton,
        minHeight: 48,
        padding: '8px 14px',
        fontSize: 16,
        fontWeight: 900,
      }}
    >
      ニュース・クーを使用
    </button>
  )}


{newsSelecting && (
  <div
    style={{
      width: '100%',
      padding: 12,
      marginTop: 8,
      borderRadius: 12,
      background: '#fff8e7',
      border: '3px solid #d6a447',
      boxShadow: '0 8px 24px rgba(0,0,0,0.3)',
      color: '#241d15',
    }}
  >
    <div
      style={{
        fontSize: 18,
        fontWeight: 1000,
        textAlign: 'center',
        marginBottom: 12,
      }}
    >
      ニュース・クー
    </div>

    <div
      style={{
        fontSize: 14,
        fontWeight: 800,
        textAlign: 'center',
        marginBottom: 12,
      }}
    >
      獲得する資源を1つ選んでください
    </div>

    <div
      style={{
        display: 'flex',
        gap: 8,
        justifyContent: 'center',
        flexWrap: 'wrap',
      }}
    >
      {[
        { id: 'berry', name: 'ベリー', image: '/saikoro/berry.png' },
        { id: 'verse', name: 'ヴァース', image: '/saikoro/vasu.png' },
        { id: 'eternal', name: '永久指針', image: '/saikoro/pors.png' },
      ].map((resource) => {

const current =
  Number(myPlayer?.resources?.[resource.id] || 0);

const max =
  Number(myPlayer?.maxResources?.[resource.id] || 0);

        const full = current >= max;

        return (
          <button
            key={resource.id}
            type="button"
            disabled={full}
            onClick={() => handleNewsUse(resource.id)}
            style={{
              ...styles.primaryButton,
              minWidth: 90,
              minHeight: 90,
              padding: 8,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 5,
              opacity: full ? 0.45 : 1,
            }}
          >
            <img
              src={resource.image}
              alt={resource.name}
              style={{
                width: 36,
                height: 36,
                objectFit: 'contain',
              }}
            />
            <span>{resource.name}</span>
            <span style={{ fontSize: 12 }}>
              {full ? '上限到達' : '+1'}
            </span>
          </button>
        );
      })}
    </div>

    <button
      type="button"
      onClick={() => setNewsSelecting(false)}
      style={{
        ...styles.primaryButton,
        width: '100%',
        marginTop: 10,
      }}
    >
      キャンセル
    </button>
  </div>
)}




                {yomiyomiSelecting && (
                  <div
                    style={{
                      width: '100%',
                      padding: 10,
                      marginTop: 2,
                      borderRadius: 10,
                      background:
                        '#ffffff',
                      border:
                        '2px solid #8b5cf6',
                      boxShadow:
                        '0 4px 14px rgba(0,0,0,0.2)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 900,
                        color:
                          '#241d15',
                        marginBottom: 8,
                      }}
                    >
                      振り直すダイスを選択
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        gap: 8,
                      }}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          handleYomiyomiReroll(
                            'a'
                          )
                        }
                        style={{
                          ...styles.primaryButton,
                          minWidth: 90,
                          minHeight: 44,
                          fontSize: 16,
                          fontWeight: 900,
                        }}
                      >
                        ダイスA
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          handleYomiyomiReroll(
                            'b'
                          )
                        }
                        style={{
                          ...styles.primaryButton,
                          minWidth: 90,
                          minHeight: 44,
                          fontSize: 16,
                          fontWeight: 900,
                        }}
                      >
                        ダイスB
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>



          {/* ================================================== */}
          {/* エクストラキャラ */}
          {/* ================================================== */}

          <section
            style={{
              ...styles.centerPanel,
              minWidth: 0,
            }}
          >
            <div
              style={
                styles.centerLabel
              }
            >
              エクストラキャラ
            </div>

            <div
              style={
                styles.extraCharacterPanel
              }
            >
              <div
                style={
                  styles.extraCharacterHeader
                }
              >
                <span>
                  EXTRA CHARACTER
                </span>

                <span>
                  情報
                </span>
              </div>

              <div
                style={
                  styles.extraCharacterQuestion
                }
              >
                このキャラクターは誰？
              </div>

              <div
                style={
                  styles.extraCharacterBoard
                }
              >
{extraCharacter &&
extraCharacterBoard.length > 0 ? (
extraCharacterBoard.map(
  (item) => {
    const isPubliclyRevealed =
      item.revealed === true;

    const isMyRevealed =
      new Set(
        Array.isArray(
          myPlayer?.extraCharacterRevealedIndexes
        )
          ? myPlayer.extraCharacterRevealedIndexes
          : []
      ).has(
        item.index
      );

    const isVisible =
      isPubliclyRevealed ||
      isMyRevealed;

    return (
      <div
        key={item.index}
        onClick={() => {
          if (
            extraCharacterSelecting &&
            !isVisible
          ) {
            handleExtraCharacterSelectPosition(
              item.index
            );
          }
        }}
        style={{
          ...styles.extraCharacterCell,

          ...(isVisible
            ? styles.extraCharacterCellRevealed
            : {}),

          ...(extraCharacterSelecting &&
          !isVisible
            ? styles.extraCharacterCellSelectable
            : {}),
        }}
      >
        {isVisible
          ? item.char
          : String(
              item.index + 1
            ).padStart(
              2,
              '0'
            )}
      </div>
    );
  }
)
) : (
  <div style={styles.extraCharacterEmpty}>
    エクストラキャラを
    <br />
    準備しています……
  </div>
)}              
</div>

        <div style={styles.extraCharacterFooter}>
        <div>
          記号も1文字としてカウント
          <br />
          購入した文字は自分だけ公開
        </div>

    {phase === 'action' && isMyTurn && (
      <button
        type="button"
        onClick={() => {
          if (
            !isMyTurn ||
            phase !== 'action'
          ) {
            return;
          }

          setShowExtraCharacterShop(true);
        }}
        style={styles.extraCharacterPurchaseButton}
      >
        🔍 文字を購入する
      </button>
    )}


      </div>
            </div>
          </section>
        </div>

        {/* ================================================== */}
        {/* アクションエリア */}
        {/* ================================================== */}

        <div
          style={
            styles.actionArea
          }
        >


{phase ===
  'action' &&  isMyTurn && (
    <button
      type="button"
      disabled={
        Boolean(socketRef.current?.connected) &&
        onlineState?.effectsReady !== true
      }
      onClick={
        handleEndMyTurn
      }
      style={{
        ...styles.primaryButton,
        opacity:
          socketRef.current?.connected &&
          onlineState?.effectsReady !== true
            ? 0.5
            : 1,
        margin: '0 auto',
      }}
    >
      回答フェーズへ
    </button>
  )}

{phase === 'action' &&
  socketRef.current?.connected &&
  onlineState?.resourcesReady === true &&
  onlineState?.effectsReady !== true && (
    <div
      role="status"
      style={{
        width: '100%',
        textAlign: 'center',
        color: '#f8fafc',
        fontSize: 13,
        fontWeight: 800,
      }}
    >
      ダイス効果の完了待ち：
      {Number(onlineState.effectsFinishedCount ?? 0)}/
      {Number(onlineState.effectsRequiredCount ?? 4)}人
    </div>
  )}

         {phase ===
  'answer' &&
  isMyTurn && (
<div
  style={{
    position: 'relative',
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'stretch',
    justifyContent: 'flex-start',
    gap: 12,
    padding: '18px 24px 18px',
    boxSizing: 'border-box',
  }}
>
      {!answerMode && (
  <>
    <div
      style={{
        fontSize: 20,
        fontWeight: 900,
        color: '#f0f8ff',
        marginBottom: 4,
      }}
    >
      回答する項目を選択
    </div>

<div
  style={{
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    width: '100%',
  }}
>
      <button
        type="button"
        onClick={() => {
          setAnswerMode('vivre');
          setAnswer('');
          setMessage(
            '1枚ビブカのキャラクター名を回答してください。'
          );
        }}
style={{
  ...styles.primaryButton,
  width: '85%',
  minHeight: 72,
  fontSize: 22,
  fontWeight: 900,
}}
      >
        1枚ビブカを回答
      </button>

      <button
        type="button"
        onClick={() => {
          setAnswerMode('extra');
          setAnswer('');
          setMessage(
            'エクストラキャラの名前を回答してください。'
          );
        }}
style={{
  ...styles.primaryButton,
  width: '85%',
  minHeight: 72,
  fontSize: 22,
  fontWeight: 900,
}}
      >
        エクストラキャラを回答
      </button>
    </div>
  </>
)}

      {answerMode && (
        <form
          onSubmit={
            handleAnswerSubmit
          }
style={{
  ...styles.answerForm,
  width: '100%',
  maxWidth: 900,
  gap: 14,
}}
        >
<div
  style={{
    fontSize: 25,
    fontWeight: 900,
    color: '#ffffff',
    textAlign: 'center',
    marginBottom: 10,
  }}
>
  {answerMode ===
  'vivre'
    ? '1枚ビブカを回答'
    : 'エクストラキャラを回答'}
</div>
         <input
  value={
    answer
  }
  onChange={(
    event
  ) =>
    setAnswer(
      event.target.value
    )
  }
  placeholder="キャラクター名を入力"
  autoComplete="off"
  style={{
    ...styles.answerInput,
    width: '100%',
    minHeight: 64,
    boxSizing: 'border-box',
    fontSize: '32px',
    lineHeight: '1.2',
    WebkitTextSizeAdjust: '100%',
    WebkitAppearance: 'none',
  }}
/>

<button
  type="submit"
  disabled={!answer.trim()}
  style={{
    ...styles.primaryButton,
    minWidth: 160,
    minHeight: 68,
    padding: '16px 28px',
    fontSize: '24px',
    fontWeight: 900,
    borderRadius: 12,
  }}
>
            回答する
          </button>
        </form>
      )}

      <button
        type="button"
        onClick={() => {
  setAnswer('');
  setAnswerMode(null);
  setAnswerUsed(true);
  setAnswerAttempts(0);
  setMessage(
    '回答をスキップしました。次のプレイヤーに移ります。'
  );
  setTimeout(() => {
    startNextPlayerTurn();
  }, 500);
}}


        style={{
          position: 'absolute',
          right: 1,
          bottom: 12,
          padding: '10px 18px',
          borderRadius: 10,
          border: '1px solid #cbd5e1',
          background: '#ffffff',
          color: '#172033',
          fontWeight: 800,
          cursor: 'pointer',
        }}
      >
        回答をスキップ
      </button>
    </div>
  )}

          {phase ===
            'reveal' && (
            <div
              style={
                styles.cpuThinking
              }
            >
              新しいビブカを準備しています……
            </div>
          )}
        </div>
      </section>


    {/* ================================================== */}
    {/* 鍛造*/}
    {/* ================================================== */}

<section
  style={
    styles.diceTemple
  }
>
  <div
    style={
      styles.diceTempleHeader
    }
  >
    <div>
      <div
        style={
          styles.diceTempleEyebrow
        }
      >
        DICE TEMPLE
      </div>

      <div
        style={
          styles.diceTempleTitle
        }
      >
        鍛造
      </div>

      <div
        style={
          styles.diceTempleSubtitle
        }
      >
        ベリーを使って、ダイスの面を強化しよう
      </div>
    </div>

    <div
      style={
        styles.diceTempleDescription
      }
    >
      <div
        style={
          styles.diceTempleDescriptionMain
        }
      >
        ダイスフェイスを選択
      </div>

      <div
        style={
          styles.diceTempleDescriptionSub
        }
      >
        商品を選択 → 自分のダイス面を選択
      </div>
    </div>
  </div>

  {selectedForgeOffer && (
    <div
      style={
        styles.diceTempleSelectionGuide
      }
    >
      <div>
        <strong>
          鍛造する面を選択中
        </strong>
      </div>

      <div>
        次に、交換したい
        <strong>
          自分のダイス面
        </strong>
        を選択してください
      </div>

      <button
        type="button"
        onClick={
          handleForgeClose
        }
        style={
          styles.diceTempleCancelButton
        }
      >
        選択解除
      </button>
    </div>
  )}

  <div
    style={
      styles.diceTempleForgeList
    }
  >

    {/* ================================================== */}
    {/* 2ベリー */}
    {/* ================================================== */}

    <div
      style={
        styles.diceTempleForgeRow
      }
    >
      <div
        style={
          styles.diceTempleCostColumn
        }
      >
<img
  src={
    RESOURCE_ICONS.berry
  }
  alt="ベリー"
  style={{
    ...styles.diceTempleCostIconLarge,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

        <strong>
          ×2
        </strong>

<span
  style={
    styles.diceTempleCostColumnLabel
  }
>
  必要
</span>
      </div>

      <div
        style={
          styles.diceTempleOffers
        }
      >
        {[
          'berry2_a',
          'berry2_b',
        ].map(
          (id) => {
            const offer =
              getForgeOffer(id);

            return (
              <ForgeOfferCard
                key={id}
                offer={offer}
                stock={
                  forgeStocks[id]
                }
                selected={
                  selectedForgeOffer?.id ===
                  id
                }
                disabled={
                  !canSelectForgeOffer(
                    offer
                  )
                }
                onSelect={
                  handleForgeOfferSelect
                }
              />
            );
          }
        )}
      </div>
    </div>

    {/* ================================================== */}
    {/* 3ベリー */}
    {/* ================================================== */}

    <div
      style={
        styles.diceTempleForgeRow
      }
    >
      <div
        style={
          styles.diceTempleCostColumn
        }
      >
<img
  src={
    RESOURCE_ICONS.berry
  }
  alt="ベリー"
  style={{
    ...styles.diceTempleCostIconLarge,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

        <strong>
          ×3
        </strong>

<span
  style={
    styles.diceTempleCostColumnLabel
  }
>
  必要
</span>
      </div>

      <div
        style={
          styles.diceTempleOffers
        }
      >
        {[
          'berry3_a',
          'berry3_b',
        ].map(
          (id) => {
            const offer =
              getForgeOffer(id);

            return (
              <ForgeOfferCard
                key={id}
                offer={offer}
                stock={
                  forgeStocks[id]
                }
                selected={
                  selectedForgeOffer?.id ===
                  id
                }
                disabled={
                  !canSelectForgeOffer(
                    offer
                  )
                }
                onSelect={
                  handleForgeOfferSelect
                }
              />
            );
          }
        )}
      </div>
    </div>

    {/* ================================================== */}
    {/* 4ベリー */}
    {/* ================================================== */}

    <div
      style={
        styles.diceTempleForgeRow
      }
    >
      <div
        style={
          styles.diceTempleCostColumn
        }
      >
<img
  src={
    RESOURCE_ICONS.berry
  }
  alt="ベリー"
  style={{
    ...styles.diceTempleCostIconLarge,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

        <strong>
          ×4
        </strong>

<span
  style={
    styles.diceTempleCostColumnLabel
  }
>
  必要
</span>
      </div>

      <div
        style={
          styles.diceTempleOffers
        }
      >
        {[
          'berry4_a',
          'berry4_b',
          'berry4_c',
          'berry4_d',
        ].map(
          (id) => {
            const offer =
              getForgeOffer(id);

            return (
              <ForgeOfferCard
                key={id}
                offer={offer}
                stock={
                  forgeStocks[id]
                }
                selected={
                  selectedForgeOffer?.id ===
                  id
                }
                disabled={
                  !canSelectForgeOffer(
                    offer
                  )
                }
                onSelect={
                  handleForgeOfferSelect
                }
              />
            );
          }
        )}
      </div>
    </div>

    {/* ================================================== */}
    {/* 5ベリー */}
    {/* ================================================== */}

    <div
      style={
        styles.diceTempleForgeRow
      }
    >
      <div
        style={
          styles.diceTempleCostColumn
        }
      >
<img
  src={
    RESOURCE_ICONS.berry
  }
  alt="ベリー"
  style={{
    ...styles.diceTempleCostIconLarge,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

        <strong>
          ×5
        </strong>

<span
  style={
    styles.diceTempleCostColumnLabel
  }
>
  必要
</span>
      </div>

      <div
        style={
          styles.diceTempleOffers
        }
      >
        {[
          'berry5_a',
          'berry5_b',
        ].map(
          (id) => {
            const offer =
              getForgeOffer(id);

            return (
              <ForgeOfferCard
                key={id}
                offer={offer}
                stock={
                  forgeStocks[id]
                }
                selected={
                  selectedForgeOffer?.id ===
                  id
                }
                disabled={
                  !canSelectForgeOffer(
                    offer
                  )
                }
                onSelect={
                  handleForgeOfferSelect
                }
              />
            );
          }
        )}
      </div>
    </div>
    {/* ================================================== */}
    {/* 6ベリー */}
    {/* ================================================== */}

    <div
      style={
        styles.diceTempleForgeRow
      }
    >
      <div
        style={
          styles.diceTempleCostColumn
        }
      >
<img
  src={
    RESOURCE_ICONS.berry
  }
  alt="ベリー"
  style={{
    ...styles.diceTempleCostIconLarge,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

        <strong>
          ×6
        </strong>

<span
  style={
    styles.diceTempleCostColumnLabel
  }
>
  必要
</span>
      </div>

      <div
        style={
          styles.diceTempleOffers
        }
      >
        {[
          'berry6_a',
        ].map(
          (id) => {
            const offer =
              getForgeOffer(id);

            return (
              <ForgeOfferCard
                key={id}
                offer={offer}
                stock={
                  forgeStocks[id]
                }
                selected={
                  selectedForgeOffer?.id ===
                  id
                }
                disabled={
                  !canSelectForgeOffer(
                    offer
                  )
                }
                onSelect={
                  handleForgeOfferSelect
                }
              />
            );
          }
        )}
      </div>
    </div>

    {/* ================================================== */}
    {/* 8ベリー */}
    {/* ================================================== */}

    <div
      style={
        styles.diceTempleForgeRow
      }
    >
      <div
        style={
          styles.diceTempleCostColumn
        }
      >
<img
  src={
    RESOURCE_ICONS.berry
  }
  alt="ベリー"
  style={{
    ...styles.diceTempleCostIconLarge,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

        <strong>
          ×8
        </strong>

<span
  style={
    styles.diceTempleCostColumnLabel
  }
>
  必要
</span>
      </div>

      <div
        style={
          styles.diceTempleOffers
        }
      >
        {[
          'berry8_a',
        ].map(
          (id) => {
            const offer =
              getForgeOffer(id);

            return (
              <ForgeOfferCard
                key={id}
                offer={offer}
                stock={
                  forgeStocks[id]
                }
                selected={
                  selectedForgeOffer?.id ===
                  id
                }
                disabled={
                  !canSelectForgeOffer(
                    offer
                  )
                }
                onSelect={
                  handleForgeOfferSelect
                }
              />
            );
          }
        )}
      </div>
    </div>

    {/* ================================================== */}
    {/* 12ベリー */}
    {/* ================================================== */}

    <div
      style={
        styles.diceTempleForgeRow
      }
    >
      <div
        style={
          styles.diceTempleCostColumn
        }
      >
<img
  src={
    RESOURCE_ICONS.berry
  }
  alt="ベリー"
  style={{
    ...styles.diceTempleCostIconLarge,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

        <strong>
          ×12
        </strong>

<span
  style={
    styles.diceTempleCostColumnLabel
  }
>
  必要
</span>
      </div>

      <div
        style={
          styles.diceTempleOffers
        }
      >
        {[
          'berry12_a',
          'berry12_b',
        ].map(
          (id) => {
            const offer =
              getForgeOffer(id);

            return (
              <ForgeOfferCard
                key={id}
                offer={offer}
                stock={
                  forgeStocks[id]
                }
                selected={
                  selectedForgeOffer?.id ===
                  id
                }
                disabled={
                  !canSelectForgeOffer(
                    offer
                  )
                }
                onSelect={
                  handleForgeOfferSelect
                }
              />
            );
          }
        )}
      </div>
    </div>
  </div>

{/* ================================================== */}
{/* マネマネの実：自分のダイス面選択 */}
{/* ================================================== */}

{manemaneSelecting &&
  !manemaneConfirming && (
    <div
      style={{
        marginTop: 14,
        padding: 16,
        borderRadius: 18,
        background:
          '#fff7ed',
        border:
          '3px solid #f59e0b',
      }}
    >
      <div
        style={{
          fontSize: 22,
          fontWeight: 1000,
          color: '#172033',
          marginBottom: 6,
          textAlign: 'center',
        }}
      >
        マネマネの実
      </div>

      <div
        style={{
          fontSize: 16,
          fontWeight: 900,
          color: '#475569',
          marginBottom: 14,
          textAlign: 'center',
        }}
      >
        マネマネマスにする
        <br />
        自分のダイス面を2つ選択
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(2, minmax(0, 1fr))',
          gap: 12,
        }}
      >
        {[
          {
            dieType: 'A',
            faces:
              myPlayer?.diceA || [],
          },
          {
            dieType: 'B',
            faces:
              myPlayer?.diceB || [],
          },
        ].map(
          (die) => (
            <div
              key={die.dieType}
              style={{
                display: 'flex',
                flexDirection:
                  'column',
                gap: 8,
              }}
            >
              <div
                style={{
                  textAlign: 'center',
                  fontSize: 17,
                  fontWeight: 1000,
                  color:
                    '#172033',
                }}
              >
                ダイス
                {die.dieType}
              </div>

              {die.faces.map(
                (face, index) => {
                  const selected =
                    manemaneSelectedDice.some(
                      (item) =>
                        item.dieType ===
                          die.dieType &&
                        item.index ===
                          index
                    );

                  return (
                    <button
                      key={`${die.dieType}-${index}`}
                      type="button"
                      onClick={() =>
                        handleManemaneDiceSelect(
                          die.dieType,
                          index
                        )
                      }
                      style={{
                        position:
                          'relative',
                        minHeight: 74,
                        borderRadius: 14,
                        border:
                          selected
                            ? '4px solid #f59e0b'
                            : '2px solid #cbd5e1',
                        background:
                          selected
                            ? '#ffedd5'
                            : '#ffffff',
                        cursor:
                          'pointer',
                        padding: 8,
                        boxSizing:
                          'border-box',
                      }}
                    >
                      <div
                        style={{
                          position:
                            'absolute',
                          top: 5,
                          left: 7,
                          fontSize: 12,
                          fontWeight:
                            1000,
                          color:
                            '#64748b',
                        }}
                      >
                        {die.dieType}
                        {index + 1}
                      </div>

                      <ForgeFaceDisplay
                        face={face}
                      />
                    </button>
                  );
                }
              )}
            </div>
          )
        )}
      </div>

      <div
        style={{
          marginTop: 14,
          textAlign: 'center',
          fontSize: 15,
          fontWeight: 900,
          color: '#92400e',
        }}
      >
        {manemaneSelectedDice.length}
        /2 面選択中
      </div>

      <button
        type="button"
        disabled={
          manemaneSelectedDice.length !==
          2
        }
        onClick={
          handleManemaneDiceConfirm
        }
        style={{
          width: '100%',
          marginTop: 12,
          minHeight: 50,
          border: 'none',
          borderRadius: 14,
          background:
            manemaneSelectedDice.length ===
            2
              ? '#f59e0b'
              : '#cbd5e1',
          color:
            manemaneSelectedDice.length ===
            2
              ? '#ffffff'
              : '#64748b',
          fontSize: 17,
          fontWeight: 1000,
          cursor:
            manemaneSelectedDice.length ===
            2
              ? 'pointer'
              : 'not-allowed',
        }}
      >
        この2面をマネマネマスにする
      </button>
    </div>
  )}

{/* ================================================== */}
{/* マネマネの実：交換確認 */}
{/* ================================================== */}

{manemaneConfirming &&
  manemanePendingFaces.length === 2 && (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10000,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background:
          'rgba(15, 23, 42, 0.55)',
      }}
    >
      <div
        style={{
          width:
            'min(520px, 100%)',
          background:
            '#ffffff',
          color: '#172033',
          borderRadius: 22,
          padding: 22,
          boxSizing:
            'border-box',
          boxShadow:
            '0 20px 60px rgba(0,0,0,0.3)',
        }}
      >
        <div
          style={{
            textAlign: 'center',
            fontSize: 23,
            fontWeight: 1000,
            marginBottom: 18,
          }}
        >
          この2面を
          <br />
          マネマネマスにしますか？
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns:
              '1fr 1fr',
            gap: 12,
          }}
        >
          {manemanePendingFaces.map(
            (selected) => (
              <div
                key={
                  selected.dieType +
                  '-' +
                  selected.index
                }
                style={{
                  borderRadius: 16,
                  border:
                    '2px solid #f59e0b',
                  background:
                    '#fff7ed',
                  padding: 10,
                  textAlign:
                    'center',
                }}
              >
                <div
                  style={{
                    fontSize: 14,
                    fontWeight: 1000,
                    marginBottom: 6,
                  }}
                >
                  {selected.dieType}
                  {selected.index + 1}
                </div>

<img
  src="/saikoro/manedice.png"
  alt="マネマネマス"
  style={{
    width: 72,
    height: 72,
    objectFit: 'contain',
  }}
/>
              </div>
            )
          )}
        </div>

        <div
          style={{
            display: 'flex',
            gap: 12,
            marginTop: 18,
          }}
        >
          <button
            type="button"
            onClick={
              handleManemaneCancel
            }
            style={{
              flex: 1,
              minHeight: 50,
              border: 'none',
              borderRadius: 14,
              background:
                '#e5e7eb',
              color:
                '#172033',
              fontSize: 16,
              fontWeight: 1000,
            }}
          >
            NO
          </button>

          <button
            type="button"
            onClick={
              handleManemaneExchange
            }
            style={{
              flex: 1,
              minHeight: 50,
              border: 'none',
              borderRadius: 14,
              background:
                '#f59e0b',
              color:
                '#ffffff',
              fontSize: 16,
              fontWeight: 1000,
            }}
          >
            YES
          </button>
        </div>
      </div>
    </div>
  )}

{/* ================================================== */}
{/* 魔法の天候棒：ダイス面選択 */}
{/* ================================================== */}

{tactSelecting && !tactConfirming && (
  <div
    style={{
      marginTop: 14,
      padding: 16,
      borderRadius: 18,
      background: '#e0f2fe',
      border: '3px solid #0284c7',
      color: '#172033',
    }}
  >
    <div
      style={{
        fontSize: 22,
        fontWeight: 1000,
        textAlign: 'center',
        marginBottom: 6,
      }}
    >
      魔法の天候棒
    </div>

    <div
      style={{
        fontSize: 15,
        fontWeight: 900,
        textAlign: 'center',
        marginBottom: 14,
      }}
    >
      天候棒マスに変更する自分のダイス面を2つ選んでください。
      <br />
      選択中：{tactSelectedDice.length} / 2
    </div>

    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
        gap: 12,
      }}
    >
      {[
        {
          dieType: 'A',
          faces: myPlayer?.diceA || [],
        },
        {
          dieType: 'B',
          faces: myPlayer?.diceB || [],
        },
      ].map((die) => (
        <div
          key={die.dieType}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div
            style={{
              textAlign: 'center',
              fontSize: 17,
              fontWeight: 1000,
            }}
          >
            ダイス{die.dieType}
          </div>

          {die.faces.map((face, index) => {
            const selected = tactSelectedDice.some(
              (item) =>
                item.dieType === die.dieType &&
                item.index === index
            );

            return (
              <button
                key={`${die.dieType}-${index}`}
                type="button"
                disabled={
                  !selected && tactSelectedDice.length >= 2
                }
                onClick={() =>
                  handleTactDiceSelect(die.dieType, index)
                }
                style={{
                  position: 'relative',
                  minHeight: 74,
                  borderRadius: 14,
                  border: selected
                    ? '4px solid #0284c7'
                    : '2px solid #cbd5e1',
                  background: selected ? '#bae6fd' : '#ffffff',
                  cursor: 'pointer',
                  padding: 8,
                  boxSizing: 'border-box',
                  opacity:
                    !selected && tactSelectedDice.length >= 2
                      ? 0.5
                      : 1,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    top: 4,
                    left: 6,
                    fontSize: 12,
                    fontWeight: 900,
                  }}
                >
                  {selected ? '選択中' : `面 ${index + 1}`}
                </div>

                <div style={{ paddingTop: 12 }}>
                  <ForgeFaceDisplay face={face} />
                </div>
              </button>
            );
          })}
        </div>
      ))}
    </div>

    <div
      style={{
        display: 'flex',
        gap: 8,
        marginTop: 14,
      }}
    >
      <button
        type="button"
        disabled={tactSelectedDice.length !== 2}
        onClick={handleTactDiceConfirm}
        style={{
          ...styles.primaryButton,
          flex: 1,
          opacity: tactSelectedDice.length === 2 ? 1 : 0.45,
        }}
      >
        2面を選んで確認
      </button>

      <button
        type="button"
        onClick={handleTactCancel}
        style={{
          ...styles.primaryButton,
          flex: 1,
        }}
      >
        キャンセル
      </button>
    </div>
  </div>
)}

{/* ================================================== */}
{/* 魔法の天候棒：交換確認 */}
{/* ================================================== */}

{tactConfirming && tactPendingFaces.length === 2 && (
  <div
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 10000,
      background: 'rgba(0,0,0,0.7)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
    }}
  >
    <div
      style={{
        width: '100%',
        maxWidth: 420,
        padding: 20,
        borderRadius: 18,
        background: '#ffffff',
        color: '#172033',
        textAlign: 'center',
        boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
      }}
    >
      <img
        src="/saikoro/tactdice.png"
        alt="天候棒マス"
        style={{
          width: 100,
          height: 100,
          objectFit: 'contain',
          margin: '0 auto 10px',
        }}
      />

      <div
        style={{
          fontSize: 22,
          fontWeight: 1000,
          marginBottom: 8,
        }}
      >
        この2面を変更しますか？
      </div>

      <div
        style={{
          fontSize: 14,
          fontWeight: 800,
          marginBottom: 16,
        }}
      >
        選んだダイス面が天候棒マスに変わります。
        <br />
        天候棒マスが出ると、好きな資源を最大3個獲得できます。
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          gap: 12,
          marginBottom: 18,
        }}
      >
        {tactPendingFaces.map((item) => (
          <div
            key={`${item.dieType}-${item.index}`}
            style={{
              width: 100,
              padding: 8,
              border: '2px solid #0284c7',
              borderRadius: 12,
              background: '#e0f2fe',
            }}
          >
            <div
              style={{
                fontSize: 13,
                fontWeight: 900,
                marginBottom: 6,
              }}
            >
              ダイス{item.dieType}・面{item.index + 1}
            </div>

            <ForgeFaceDisplay face={item.face} />
          </div>
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          gap: 8,
        }}
      >
        <button
          type="button"
          onClick={handleTactCancel}
          style={{
            ...styles.primaryButton,
            flex: 1,
          }}
        >
          選び直す
        </button>

        <button
          type="button"
          onClick={handleTactExchange}
          style={{
            ...styles.primaryButton,
            flex: 1,
            background: '#0284c7',
          }}
        >
          この2面に変更
        </button>
      </div>
    </div>
  </div>
)}

  {/* ================================================== */}
  {/* 自分のダイス選択 */}
  {/* ================================================== */}

  {selectedForgeOffer && (
    <div
      style={
        styles.diceTempleOwnDicePanel
      }
    >
      <div
        style={
          styles.diceTempleOwnDiceTitle
        }
      >
        交換する自分のダイス面を選択
      </div>

      <div
        style={
          styles.diceTempleOwnDiceSubtitle
        }
      >
        赤く光っている面が、鍛造で手に入る面です
      </div>

      <div
        style={
          styles.diceTempleOwnDiceGrid
        }
      >
        {myPlayer.diceA.map(
          (face, index) => (
            <button
              key={`A-${index}`}
              type="button"
              onClick={() =>
                handleForgeDiceSelect(
                  'A',
                  index
                )
              }
              style={
                {
                  ...styles.diceTempleOwnDiceFace,
                  ...(selectedForgeDice?.dieType === 'A' &&
                  selectedForgeDice?.index === index
                    ? styles.diceTempleOwnDiceFaceSelected
                    : {}),
                }
              }
            >
              <span
                style={
                  styles.diceTempleOwnDiceLabel
                }
              >
                A{index + 1}
              </span>

              <ForgeFaceDisplay
                face={face}
              />
            </button>
          )
        )}

        {myPlayer.diceB.map(
          (face, index) => (
            <button
              key={`B-${index}`}
              type="button"
              onClick={() =>
                handleForgeDiceSelect(
                  'B',
                  index
                )
              }
              style={
                {
                  ...styles.diceTempleOwnDiceFace,
                  ...(selectedForgeDice?.dieType === 'B' &&
                  selectedForgeDice?.index === index
                    ? styles.diceTempleOwnDiceFaceSelected
                    : {}),
                }
              }
            >
              <span
                style={
                  styles.diceTempleOwnDiceLabel
                }
              >
                B{index + 1}
              </span>

              <ForgeFaceDisplay
                face={face}
              />
            </button>
          )
        )}
      </div>
    </div>
  )}


  {/* ================================================== */}
  {/* 交換確認 */}
  {/* ================================================== */}

  {showForgeConfirm &&
    selectedForgeOffer &&
    selectedForgeDice && (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 16,
          boxSizing: 'border-box',
          background:
            'rgba(15, 23, 42, 0.45)',
        }}
      >
        <div
          style={{
            width: 'min(560px, 100%)',
            maxHeight:
              'calc(100vh - 32px)',
            overflowY: 'auto',
            overflowX: 'hidden',
            boxSizing: 'border-box',
            background: '#ffffff',
            color: '#172033',
            borderRadius: 24,
            border:
              '1px solid rgba(23,32,51,0.12)',
            boxShadow:
              '0 20px 60px rgba(0,0,0,0.25)',
            padding:
              '24px 18px',
          }}
        >
          <div
            style={{
              textAlign: 'center',
              fontSize: 22,
              fontWeight: 1000,
              color: '#172033',
              marginBottom: 20,
            }}
          >
            この面と交換しますか？
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
              width: '100%',
              boxSizing: 'border-box',
            }}
          >
            {/* 鍛造後 */}
            <div
              style={{
                width: '100%',
                boxSizing:
                  'border-box',
                background:
                  '#f7f8fb',
                border:
                  '1px solid rgba(23,32,51,0.10)',
                borderRadius: 18,
                padding:
                  '14px 10px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  textAlign:
                    'center',
                  fontSize: 14,
                  fontWeight: 1000,
                  color:
                    '#64748b',
                  marginBottom: 8,
                }}
              >
                鍛造後
              </div>

              <div
                style={{
                  width: '100%',
                  maxWidth:
                    '100%',
                  minWidth: 0,
                  overflow:
                    'hidden',
                  display: 'flex',
                  justifyContent:
                    'center',
                  alignItems:
                    'center',
                  boxSizing:
                    'border-box',
                }}
              >
                <ForgeFaceDisplay
                  faces={
                    selectedForgeOffer.faces
                  }
                  face={
                    selectedForgeOffer.choice
                      ? {
                          type: 'choice',
                          faces:
                            selectedForgeOffer.faces,
                        }
                      : selectedForgeOffer
                          .faces
                          ?.length === 1
                        ? selectedForgeOffer
                            .faces[0]
                        : null
                  }
                />
              </div>
            </div>

            {/* 交換矢印 */}
            <div
              style={{
                display: 'flex',
                justifyContent:
                  'center',
                alignItems:
                  'center',
                fontSize: 28,
                fontWeight: 1000,
                color:
                  '#64748b',
                lineHeight: 1,
              }}
            >
              ⇅
            </div>

            {/* 現在の面 */}
            <div
              style={{
                width: '100%',
                boxSizing:
                  'border-box',
                background:
                  '#f7f8fb',
                border:
                  '1px solid rgba(23,32,51,0.10)',
                borderRadius: 18,
                padding:
                  '14px 10px',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  textAlign:
                    'center',
                  fontSize: 14,
                  fontWeight: 1000,
                  color:
                    '#64748b',
                  marginBottom: 8,
                }}
              >
                現在の面
              </div>

              <div
                style={{
                  width: '100%',
                  maxWidth:
                    '100%',
                  minWidth: 0,
                  overflow:
                    'hidden',
                  display: 'flex',
                  justifyContent:
                    'center',
                  alignItems:
                    'center',
                  boxSizing:
                    'border-box',
                }}
              >
                <ForgeFaceDisplay
                  face={
                    selectedForgeDice.dieType ===
                    'A'
                      ? myPlayer.diceA[
                          selectedForgeDice.index
                        ]
                      : myPlayer.diceB[
                          selectedForgeDice.index
                        ]
                  }
                />
              </div>
            </div>
          </div>

          {/* 価格 */}
          <div
            style={{
              textAlign:
                'center',
              marginTop: 18,
              fontSize: 17,
              fontWeight: 1000,
              color: '#172033',
            }}
          >
            ベリー ×
            {
              selectedForgeOffer.cost
                ?.berry || 0
            }
          </div>

          {/* ボタン */}
          <div
            style={{
              display: 'flex',
              gap: 12,
              marginTop: 18,
              width: '100%',
              boxSizing:
                'border-box',
            }}
          >
            <button
              type="button"
              onClick={
                handleForgeCancel
              }
              style={{
                flex: 1,
                minWidth: 0,
                height: 52,
                border: 'none',
                borderRadius: 14,
                background:
                  '#e5e7eb',
                color:
                  '#172033',
                fontSize: 16,
                fontWeight: 1000,
                cursor:
                  'pointer',
              }}
            >
              NO
            </button>

            <button
              type="button"
              disabled={forgeSubmitting}
              onClick={
                handleForgeExchange
              }
              style={{
                flex: 1,
                minWidth: 0,
                height: 52,
                border: 'none',
                borderRadius: 14,
                background: forgeSubmitting ? '#64748b' : '#172033',
                color:
                  '#ffffff',
                fontSize: 16,
                fontWeight: 1000,
                cursor: forgeSubmitting ? 'wait' : 'pointer',
              }}
            >
              {forgeSubmitting ? '処理中…' : 'YES'}
            </button>
          </div>
        </div>
      </div>
    )}
</section>

 {/* =====================================================
          カードショップ
 ====================================================== */}

<section style={styles.cardShopSection}>
  <div style={styles.cardShopHeader}>
    <div>
      <div style={styles.cardShopTitle}>
        カード
      </div>

      <div style={styles.cardShopSubtitle}>
        エターナルコンパスを使って特殊能力を持つカードを購入できます
      </div>
    </div>

    <div style={styles.cardShopStockNote}>
      各カード2枚・早い者勝ち
    </div>
  </div>

  <div style={styles.cardShopGrid}>
    {CARD_OFFERS.map((card) => {
      const stock =
        Number(
          cardStocks?.[card.id] || 0
        );

      const soldOut =
        stock <= 0;

      const canBuy =
        !soldOut &&
        spendResources(
          myPlayer,
          card.cost
        );

      return (
        <button
          key={card.id}
          type="button"
          disabled={!canBuy}
          onClick={() => {
            if (!canBuy) {
              if (soldOut) {
                window.alert(
                  'このカードは売り切れです。'
                );
              } else {
                window.alert(
                  '永久指針が足りません。'
                );
              }

              return;
            }

            setSelectedCard(card);
            setShowCardConfirm(true);
          }}
          style={{
            ...styles.cardShopCard,

            ...(soldOut
              ? styles.cardShopCardSoldOut
              : {}),

            ...(!soldOut && !canBuy
              ? styles.cardShopCardDisabled
              : {}),

            ...(canBuy
              ? styles.cardShopCardAvailable
              : {}),
          }}
        >
          <div style={styles.cardShopImageWrap}>
            <img
              src={card.image}
              alt={card.name}
              style={styles.cardShopImage}
            />
          </div>

          <div style={styles.cardShopCardName}>
            {card.name}
          </div>

          <div style={styles.cardShopCardDescription}>
            {card.description}
          </div>

          <div style={styles.cardShopCardBottom}>
                       <div style={styles.cardShopCost}>
              {Object.entries(card.cost || {}).map(
                ([type, amount]) => (
                  <div
                    key={type}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <img
                      src={RESOURCE_ICONS[type]}
                      alt={
                        RESOURCE_NAMES[type] ||
                        type
                      }
                      style={styles.cardShopCostIcon}
                    />

                    <span>
                      ×{amount}
                    </span>
                  </div>
                )
              )}
            </div>

            <div
              style={{
                ...styles.cardShopStock,
                ...(soldOut
                  ? styles.cardShopStockSoldOut
                  : {}),
              }}
            >
              {soldOut
                ? '売り切れ'
                : `残り ${stock}枚`}
            </div>
          </div>
        </button>
      );
    })}
  </div>
</section>

{showCardConfirm &&
selectedCard ? (
  <div style={styles.cardConfirmOverlay}>
    <div style={styles.cardConfirmModal}>
      <div style={styles.cardConfirmTitle}>
        このカードを購入しますか？
      </div>

      <div style={styles.cardConfirmContent}>
        <div style={styles.cardConfirmImageWrap}>
          <img
            src={selectedCard.image}
            alt={selectedCard.name}
            style={styles.cardConfirmImage}
          />
        </div>

        <div style={styles.cardConfirmInfo}>
          <div style={styles.cardConfirmName}>
            {selectedCard.name}
          </div>

          <div style={styles.cardConfirmDescription}>
            {selectedCard.description}
          </div>

          <div
            style={{
              ...styles.cardConfirmCost,
              flexWrap: 'wrap',
              gap: 10,
            }}
          >
            {Object.entries(
              selectedCard.cost || {}
            ).map(([type, amount]) => (
              <div
                key={type}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <img
                  src={RESOURCE_ICONS[type]}
                  alt={
                    RESOURCE_NAMES[type] ||
                    type
                  }
                  style={styles.cardConfirmCostIcon}
                />

                <span>
                  {RESOURCE_NAMES[type] || type}
                  {' ×'}
                  {amount}
                </span>
              </div>
            ))}
          </div>

          <div style={styles.cardConfirmRemaining}>
            購入後の残り：
            {Math.max(
              0,
              Number(
                cardStocks?.[
                  selectedCard.id
                ] || 0
              ) - 1
            )}
            枚
          </div>
        </div>
      </div>

      <div style={styles.cardConfirmButtons}>
        <button
          type="button"
          onClick={() => {
            setSelectedCard(null);
            setShowCardConfirm(false);
          }}
          style={styles.cardConfirmCancel}
        >
          キャンセル
        </button>

        <button
          type="button"
          onClick={handleCardPurchase}
          style={styles.cardConfirmPurchase}
        >
          購入する
        </button>
      </div>
    </div>
  </div>
) : null}

{jikijikiMode ? (
  <div
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 1200,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
      background:
        'rgba(15,23,42,0.68)',
    }}
  >
    <div
      style={{
        width: 'min(560px, 100%)',
        maxHeight: '85vh',
        overflowY: 'auto',
        borderRadius: 20,
        background: '#ffffff',
        padding: 24,
        boxShadow:
          '0 24px 70px rgba(0,0,0,0.28)',
      }}
    >
      {jikijikiMode ===
      'target' ? (
        <>
          <div
            style={{
              fontSize: 22,
              fontWeight: 1000,
              color: '#111827',
              textAlign: 'center',
            }}
          >
            ジキジキの実
          </div>

          <div
            style={{
              marginTop: 8,
              fontSize: 14,
              fontWeight: 800,
              color: '#64748b',
              textAlign: 'center',
              lineHeight: 1.7,
            }}
          >
            情報を入手する
            <br />
            プレイヤーを選択してください
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                'repeat(2, minmax(0, 1fr))',
              gap: 12,
              marginTop: 22,
            }}
          >
            {Array.from(
              new Map(
                players
                  .filter(Boolean)
                  .map((player) => [Number(player.seat), player])
              ).values()
            )
              .filter((player) => Number(player.seat) !== mySeatIndex)
              .map((player) => {
                const seat = Number(player.seat);

                return (
                  <button
                    key={`jikijiki-target-${seat}`}
                    type="button"
                    onClick={() =>
                      handleJikijikiTargetSelect(
                        seat
                      )
                    }
                    style={{
                      padding: 18,
                      borderRadius: 16,
                      border:
                        '2px solid #cbd5e1',
                      background:
                        '#f8fafc',
                      cursor: 'pointer',
                      fontSize: 16,
                      fontWeight: 1000,
                      color: '#1e293b',
                    }}
                  >
                    {player.name ||
                      `プレイヤー${
                        seat + 1
                      }`}
                  </button>
                );
              })}
          </div>

          <button
            type="button"
            onClick={
              cancelJikijiki
            }
            style={{
              width: '100%',
              marginTop: 18,
              padding: 12,
              borderRadius: 12,
              border:
                '1px solid #cbd5e1',
              background:
                '#f8fafc',
              cursor: 'pointer',
              fontWeight: 900,
              color: '#475569',
            }}
          >
            キャンセル
          </button>
        </>
      ) : null}

      {jikijikiMode ===
      'type' ? (
        <>
          <div
            style={{
              fontSize: 22,
              fontWeight: 1000,
              color: '#111827',
              textAlign: 'center',
            }}
          >
            何の情報を入手しますか？
          </div>

          <div
            style={{
              marginTop: 8,
              textAlign: 'center',
              fontSize: 14,
              fontWeight: 800,
              color: '#64748b',
            }}
          >
            {players[
              jikijikiTargetSeat
            ]?.name ||
              'プレイヤー'}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                '1fr 1fr',
              gap: 12,
              marginTop: 22,
            }}
          >
            <button
              type="button"
              onClick={() =>
                handleJikijikiTypeSelect(
                  'vivre'
                )
              }
              style={{
                minHeight: 120,
                borderRadius: 18,
                border:
                  '2px solid #cbd5e1',
                background:
                  '#f8fafc',
                cursor: 'pointer',
                fontSize: 17,
                fontWeight: 1000,
                color: '#1e293b',
              }}
            >
              1枚ビブカ
              <div
                style={{
                  marginTop: 8,
                  fontSize: 12,
                  fontWeight: 800,
                  color: '#64748b',
                }}
              >
                相手が取得済みの情報を
                <br />
                自分も取得
              </div>
            </button>

            <button
              type="button"
              onClick={() =>
                handleJikijikiTypeSelect(
                  'extra'
                )
              }
              style={{
                minHeight: 120,
                borderRadius: 18,
                border:
                  '2px solid #cbd5e1',
                background:
                  '#f8fafc',
                cursor: 'pointer',
                fontSize: 17,
                fontWeight: 1000,
                color: '#1e293b',
              }}
            >
              エクストラキャラ
              <div
                style={{
                  marginTop: 8,
                  fontSize: 12,
                  fontWeight: 800,
                  color: '#64748b',
                }}
              >
                相手が取得済みの文字を
                <br />
                自分も取得
              </div>
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setJikijikiTargetSeat(
                null
              );

              setJikijikiTargetType(
                null
              );

              setJikijikiMode(
                'target'
              );
            }}
            style={{
              width: '100%',
              marginTop: 18,
              padding: 12,
              borderRadius: 12,
              border:
                '1px solid #cbd5e1',
              background:
                '#f8fafc',
              cursor: 'pointer',
              fontWeight: 900,
              color: '#475569',
            }}
          >
            プレイヤー選択に戻る
          </button>
        </>
      ) : null}
    </div>
  </div>
) : null}

 {/* =====================================================
          下部
 ====================================================== */}
      <section
        style={
          styles.bottomArea
        }
      >
        <div
          style={
            styles.bottomCard
          }
        >
          <div
            style={
              styles.bottomTitle
            }
          >
            所持カード
          </div>

          {myPlayer
            ?.cards
            ?.length ? (
            <div
              style={
                styles.ownedCards
              }
            >
              {myPlayer.cards.map(
                (
                  card,
                  index
                ) => (
                  <div
                    key={`${card.id}-${index}`}
                    style={
                      styles.ownedCard
                    }
                  >
                    {card.name ||
                      card.id}
                  </div>
                )
              )}
            </div>
          ) : (
            <div
              style={
                styles.emptyText
              }
            >
              まだカードを持っていません
            </div>
          )}
        </div>

      <section
        style={{
          marginTop: 12,
          padding: '12px 16px',
          borderRadius: 16,
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          boxShadow:
            '0 4px 14px rgba(15,23,42,0.08)',
        }}
      >
        <div
          style={{
            marginBottom: 8,
            fontSize: 15,
            fontWeight: 1000,
            color: '#0f172a',
          }}
        >
          行動履歴
        </div>

        <div
          style={{
            height: 110,
            overflowY: 'auto',
            padding: '6px 8px',
            borderRadius: 10,
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
          }}
        >
          {actionHistory.length === 0 ? (
            <div
              style={{
                fontSize: 12,
                color: '#94a3b8',
              }}
            >
              まだ行動履歴はありません。
            </div>
          ) : (
            actionHistory.map(
              (history, index) => (
                <div
                  key={history.id}
                  style={{
                    minHeight: 20,
                    padding:
                      '2px 0',
                    fontSize: 12,
                    lineHeight: 1.5,
                    color:
                      '#334155',
                    borderBottom:
                      index ===
                      actionHistory.length - 1
                        ? 'none'
                        : '1px solid #e2e8f0',
                  }}
                >
                  {history.text}
                </div>
              )
            )
          )}
        </div>

      </section>
    </section>

    {showInfoShop && (

      <Modal
        title="1枚ビブカの情報を購入"
        onClose={() =>
          setShowInfoShop(
            false
          )
        }
      >
        <div
          style={
            styles.modalDescription
          }
        >
          購入した情報は
          <strong>
            あなたにだけ
          </strong>
          公開されます。
          
        </div>

        <div
          style={
            styles.infoShopGrid
          }
        >
          {INFO_ORDER.map(
            (type) => {
              const cost =
                getInfoCost(
                  type
                );

              const canBuy =
                canBuyInfo(
                  myPlayer,
                  type
                );

              return (
                <button
                  key={
                    type
                  }
                  type="button"
                  onClick={() =>
                    handleBuyInfo(
                      type
                    )
                  }
                  disabled={
                    !canBuy ||
                    actionUsed
                  }
                  style={{
                    ...styles.infoShopButton,

                    opacity:
                      !canBuy ||
                      actionUsed
                        ? 0.45
                        : 1,
                  }}
                >
                  <div
                    style={
                      styles.infoShopName
                    }
                  >
                    {getInfoLabel(
                      type
                    )}
                  </div>

                  <div
                    style={
                      styles.infoShopCost
                    }
                  >
                    {formatCost(
                      cost
                    )}
                  </div>

                  <div
                    style={
                      styles.infoShopCurrent
                    }
                  >
                    {getInfoDisplay(
                      currentVivreCard,
                      type
                    )}
                  </div>
                </button>
              );
            }
          )}
        </div>
      </Modal>
    )}

         {showPlayerInfo &&
        selectedPlayer && (
          <Modal
            title={`${selectedPlayer.name}の情報`}
            onClose={() =>
              setShowPlayerInfo(false)
            }
          >
            <div
              style={
                styles.playerModalGrid
              }
            >
              <div
                style={
                  styles.playerModalResource
                }
              >
                <strong>
                  所持資源
                </strong>

                <ResourceLarge
                  type="berry"
                  value={
                    selectedPlayer
                      .resources
                      ?.berry ??
                    0
                  }
                  max={
                    selectedPlayer
                      .maxResources
                      ?.berry ??
                    12
                  }
                />

                <ResourceLarge
                  type="verse"
                  value={
                    selectedPlayer
                      .resources
                      ?.verse ??
                    0
                  }
                  max={
                    selectedPlayer
                      .maxResources
                      ?.verse ??
                    6
                  }
                />

                <ResourceLarge
                  type="eternal"
                  value={
                    selectedPlayer
                      .resources
                      ?.eternal ??
                    0
                  }
                  max={
                    selectedPlayer
                      .maxResources
                      ?.eternal ??
                    6
                  }
                />
              </div>

              <div
  style={
    styles.playerModalInfo
  }
>
  <strong>
    1枚ビブカ情報
  </strong>

{INFO_ORDER.map(
  (type) => {
    const purchased =
      selectedPlayer
        ?.vivreCardInfo
        ?.[type] != null;

    const countStyleTypes = [
      'height',
      'age',
      'favoriteFood',
      'family',
    ];

    const label =
      getInfoLabel(
        type
      );

    return (
      <div
        key={type}
        style={
          styles.knownInfoRow
        }
      >
        <span>
          {label}
        </span>

        <strong>
          {
            countStyleTypes.includes(
              type
            )
              ? `${
                  purchased
                    ? 1
                    : 0
                }枚購入済み`
              : purchased
                ? '購入済み'
                : '未購入'
          }
        </strong>
      </div>
    );
  }
)}
</div>
            </div>

            <div
              style={
                styles.modalFooter
              }
            >
              <div
                style={{
                  display:
                    'flex',
                  flexDirection:
                    'column',
                  gap: 4,
                }}
              >
                <div>
                  エクストラ指定：
                  <strong>
                    {
                      Number(
                        selectedPlayer
                          ?.extraSpecifiedCount ||
                          0
                      )
                    }
                    文字
                  </strong>
                </div>

                <div>
                  エクストラランダム：
                  <strong>
                    {
                      Number(
                        selectedPlayer
                          ?.extraRandomCount ||
                          0
                      )
                    }
                    文字
                  </strong>
                </div>
              </div>

              <br />

              <div>
                1枚ビブカ獲得：
                <strong>
                  {
                    selectedPlayer
                      .vivreCardCount ??
                    0
                  }
                </strong>
                枚
              </div>

              <br />

              <div>
                エクストラキャラ獲得：
                <strong>
                  {
                    selectedPlayer
                      .extraCharacterCount ??
                    0
                  }
                </strong>
                枚
              </div>

              <br />

              <div>
                所持カード：
                {
                  selectedPlayer
                    .cards
                    ?.length
                    ? selectedPlayer
                        .cards
                        .map(
                          (card) =>
                            card.name ||
                            card.id
                        )
                        .join(
                          '、'
                        )
                    : 'なし'
                }
              </div>
            </div>
          </Modal>
        )}
      {showExtraCharacterShop && (
        <div
          style={styles.extraCharacterShopOverlay}
          onClick={() =>
            setShowExtraCharacterShop(false)
          }
        >
          <div
            style={styles.extraCharacterShopModal}
            onClick={(event) =>
              event.stopPropagation()
            }
          >
            <div
              style={styles.extraCharacterShopTitle}
            >
              エクストラキャラ
              <br />
              <span>
                文字を購入する
              </span>
            </div>

            <div
              style={styles.extraCharacterShopDescription}
            >
              公開したい文字を購入できます。
              <br />
              購入した文字はあなたにだけ公開されます。
            </div>

            <div
              style={styles.extraCharacterPurchaseList}
            >
              <button
                type="button"
                style={styles.extraCharacterPurchaseCard}
onClick={() =>
  handleExtraCharacterPurchase(
    'berry3'
  )
}
              >
                <div
                  style={styles.extraCharacterPurchaseIcon}
                >
                  <img
                    src="/saikoro/berry.png"
                    alt="ベリー"
                    style={
                      styles.extraCharacterPurchaseImage
                    }
                  />
                </div>

                <div
                  style={styles.extraCharacterPurchaseMain}
                >
                  <div
                    style={
                      styles.extraCharacterPurchaseName
                    }
                  >
                    ランダム公開
                  </div>

                  <div
                    style={
                      styles.extraCharacterPurchaseDetail
                    }
                  >
                    隠れている文字を
                    <strong>1文字</strong>
                    ランダムで公開
                  </div>
                </div>

                <div
                  style={styles.extraCharacterPurchaseCost}
                >
                  ×3
                </div>
              </button>

              <button
                type="button"
                style={styles.extraCharacterPurchaseCard}
onClick={() =>
  handleExtraCharacterPurchase(
    'berry7'
  )
}
              >
                <div
                  style={styles.extraCharacterPurchaseIcon}
                >
                  <img
                    src="/saikoro/berry.png"
                    alt="ベリー"
                    style={
                      styles.extraCharacterPurchaseImage
                    }
                  />
                </div>

                <div
                  style={styles.extraCharacterPurchaseMain}
                >
                  <div
                    style={
                      styles.extraCharacterPurchaseName
                    }
                  >
                    位置を選択
                  </div>

                  <div
                    style={
                      styles.extraCharacterPurchaseDetail
                    }
                  >
                    好きな位置の文字を
                    <strong>1文字</strong>
                    公開
                  </div>
                </div>

                <div
                  style={styles.extraCharacterPurchaseCost}
                >
                  ×7
                </div>
              </button>

              <button
                type="button"
                style={styles.extraCharacterPurchaseCard}
                onClick={() =>
                  handleExtraCharacterPurchase(
                    'berry5Symbols'
                  )
                }
              >
                <div
                  style={styles.extraCharacterPurchaseIcon}
                >
                  <img
                    src="/saikoro/berry.png"
                    alt="ベリー"
                    style={
                      styles.extraCharacterPurchaseImage
                    }
                  />
                </div>

                <div
                  style={styles.extraCharacterPurchaseMain}
                >
                  <div
                    style={
                      styles.extraCharacterPurchaseName
                    }
                  >
                    記号をすべて公開
                  </div>

                  <div
                    style={
                      styles.extraCharacterPurchaseDetail
                    }
                  >
                    隠れている記号を
                    <strong>すべて</strong>
                    公開
                  </div>
                </div>

                <div
                  style={styles.extraCharacterPurchaseCost}
                >
                  ×5
                </div>
              </button>

              <button
                type="button"
                style={styles.extraCharacterPurchaseCard}
onClick={() =>
  handleExtraCharacterPurchase(
    'verse2'
  )
}
              >
                <div
                  style={styles.extraCharacterPurchaseIcon}
                >
                  <img
                    src="/saikoro/vasu.png"
                    alt="ヴァース"
                    style={
                      styles.extraCharacterPurchaseImage
                    }
                  />
                </div>

                <div
                  style={styles.extraCharacterPurchaseMain}
                >
                  <div
                    style={
                      styles.extraCharacterPurchaseName
                    }
                  >
                    位置を選択
                  </div>

                  <div
                    style={
                      styles.extraCharacterPurchaseDetail
                    }
                  >
                    好きな位置の文字を
                    <strong>1文字</strong>
                    公開
                  </div>
                </div>

                <div
                  style={styles.extraCharacterPurchaseCost}
                >
                  ×2
                </div>
              </button>

              <button
                type="button"
                style={styles.extraCharacterPurchaseCard}
onClick={() =>
  handleExtraCharacterPurchase(
    'eternal2'
  )
}
              >
                <div
                  style={styles.extraCharacterPurchaseIcon}
                >
                  <img
                    src="/saikoro/pors.png"
                    alt="永久指針"
                    style={
                      styles.extraCharacterPurchaseImage
                    }
                  />
                </div>

                <div
                  style={styles.extraCharacterPurchaseMain}
                >
                  <div
                    style={
                      styles.extraCharacterPurchaseName
                    }
                  >
                    位置を選択
                  </div>

                  <div
                    style={
                      styles.extraCharacterPurchaseDetail
                    }
                  >
                    好きな位置の文字を
                    <strong>1文字</strong>
                    公開
                  </div>
                </div>

                <div
                  style={styles.extraCharacterPurchaseCost}
                >
                  ×2
                </div>
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setExtraCharacterPurchaseMode(null);
                setExtraCharacterSelecting(false);
                setShowExtraCharacterShop(false);
              }}
              style={styles.extraCharacterShopCloseButton}
            >
              閉じる
            </button>
          </div>
        </div>
      )}

{impactDialPrompt && (
  <div
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 10000,
      background: 'rgba(0, 0, 0, 0.8)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
    }}
  >
    <div
      style={{
        width: '100%',
        maxWidth: 420,
        padding: 24,
        borderRadius: 16,
        background: '#fff8e7',
        color: '#332515',
        textAlign: 'center',
        boxShadow: '0 8px 30px rgba(0,0,0,0.4)',
      }}
    >
      <h2 style={{ marginTop: 0 }}>
        衝撃貝
      </h2>

      {!impactDialChoosingDie ? (
        <>
          <p>
            ダイスを振り直しますか？
          </p>

          <p>
            残り使用回数：
            <strong>
              {impactDialRemaining}回
            </strong>
          </p>

          <button
            type="button"
            onClick={handleImpactDialUse}
            style={{
              width: '100%',
              padding: '14px 12px',
              marginBottom: 10,
              border: 'none',
              borderRadius: 10,
              background: '#d94825',
              color: '#fff',
              fontWeight: 'bold',
              fontSize: 16,
              cursor: 'pointer',
            }}
          >
            振り直す
          </button>

          <button
            type="button"
            onClick={handleImpactDialSkip}
            style={{
              width: '100%',
              padding: '14px 12px',
              border: '1px solid #aaa',
              borderRadius: 10,
              background: '#fff',
              color: '#333',
              fontSize: 16,
              cursor: 'pointer',
            }}
          >
            使用しない
          </button>
        </>
      ) : (
        <>
          <p>
            振り直すダイスを選んでください。
          </p>

          <button
            type="button"
            onClick={() => handleImpactDialReroll('a')}
            style={{
              width: '100%',
              padding: '16px 12px',
              marginBottom: 12,
              border: 'none',
              borderRadius: 10,
              background: '#2463a6',
              color: '#fff',
              fontWeight: 'bold',
              fontSize: 18,
              cursor: 'pointer',
            }}
          >
            🎲 ダイスAを振り直す
          </button>

          <button
            type="button"
            onClick={() => handleImpactDialReroll('b')}
            style={{
              width: '100%',
              padding: '16px 12px',
              border: 'none',
              borderRadius: 10,
              background: '#16845b',
              color: '#fff',
              fontWeight: 'bold',
              fontSize: 18,
              cursor: 'pointer',
            }}
          >
            🎲 ダイスBを振り直す
          </button>
        </>
      )}
    </div>
  </div>
)}

{cardEffectMessage === 'SMILEが発動しました。' && (

  <div
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 10001,
      background: 'rgba(0, 0, 0, 0.65)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 20,
      pointerEvents: 'none',
    }}
  >
    <div
      style={{
        width: '100%',
        maxWidth: 420,
        padding: 28,
        borderRadius: 20,
        background: '#fff8e7',
        color: '#332515',
        textAlign: 'center',
        boxShadow: '0 8px 30px rgba(0,0,0,0.5)',
        border: '4px solid #e5a323',
      }}
    >
      <div
        style={{
          marginBottom: 8,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <img
          src="/saikoro/smile.png"
          alt="SMILE"
          style={{
            width: 100,
            height: 100,
            objectFit: 'contain',
          }}
        />
      </div>

  <h2
    style={{
      margin: 0,
      fontSize: 28,
      color: '#d94825',
    }}
  >
    SMILE発動！
  </h2>

  <p
    style={{
      marginBottom: 0,
      fontSize: 18,
      fontWeight: 'bold',
    }}
  >
    獲得資源が3倍！
  </p>
</div>

  </div>
)}

{/* ================================================== */}
{/* 魔法の天候棒：資源選択モーダル */}
{/* ================================================== */}

{tactResourceSelecting &&
  tactResourceRemaining > 0 && (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10001,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        background: 'rgba(15, 23, 42, 0.65)',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          width: 'min(440px, 100%)',
          maxHeight: '90dvh',
          overflowY: 'auto',
          background: '#ffffff',
          color: '#172033',
          borderRadius: 22,
          padding: 22,
          boxSizing: 'border-box',
          border: '3px solid #0284c7',
          boxShadow: '0 20px 60px rgba(0,0,0,0.3)',
        }}
      >
        <div
          style={{
            textAlign: 'center',
            fontSize: 25,
            fontWeight: 1000,
            marginBottom: 8,
          }}
        >
          魔法の天候棒
        </div>

        <div
          style={{
            textAlign: 'center',
            fontSize: 16,
            fontWeight: 900,
            color: '#475569',
            marginBottom: 8,
          }}
        >
          獲得する資源を1種類選んでください
        </div>

        <div
          style={{
            textAlign: 'center',
            fontSize: 18,
            fontWeight: 1000,
            color: '#0369a1',
            background: '#e0f2fe',
            borderRadius: 12,
            padding: 10,
            marginBottom: 18,
          }}
        >
          最大3個獲得
          {'　'}
          残り {tactResourceRemaining} 回
        </div>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
            gap: 10,
          }}
        >
          {[
            {
              id: 'berry',
              name: 'ベリー',
              image: '/saikoro/berry.png',
            },
            {
              id: 'verse',
              name: 'ヴァース',
              image: '/saikoro/vasu.png',
            },
            {
              id: 'eternal',
              name: '永久指針',
              image: '/saikoro/pors.png',
            },
          ].map((resource) => {
            const current = Number(
              myPlayer?.resources?.[resource.id] || 0
            );

            const max = Number(
              myPlayer?.maxResources?.[resource.id] || 0
            );

            const gained = Math.min(
              3,
              Math.max(0, max - current)
            );

            const full = gained <= 0;

            return (
              <button
                key={resource.id}
                type="button"
                disabled={full}
                onClick={() =>
                  handleTactResourceUse(resource.id)
                }
                style={{
                  minWidth: 0,
                  minHeight: 125,
                  padding: '12px 5px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 7,
                  border: full
                    ? '2px solid #cbd5e1'
                    : '2px solid #0284c7',
                  borderRadius: 16,
                  background: full ? '#e5e7eb' : '#f0f9ff',
                  color: '#172033',
                  fontSize: 14,
                  fontWeight: 1000,
                  opacity: full ? 0.5 : 1,
                  cursor: full ? 'not-allowed' : 'pointer',
                }}
              >
                <img
                  src={resource.image}
                  alt={resource.name}
                  style={{
                    width: 48,
                    height: 48,
                    objectFit: 'contain',
                  }}
                />

                <span>{resource.name}</span>

                <span
                  style={{
                    fontSize: 13,
                    color: full ? '#64748b' : '#0369a1',
                  }}
                >
                  {full ? '所持上限' : `＋${gained}個`}
                </span>
              </button>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 16,
            textAlign: 'center',
            color: '#64748b',
            fontSize: 13,
            fontWeight: 800,
          }}
        >
          資源を選ぶと、次の選択に進みます。
        </div>
      </div>
    </div>
  )}



{manemaneCopySelecting && (
  <div
    style={{
      position: 'fixed',
      inset: 0,
      zIndex: 20000,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
      boxSizing: 'border-box',
      background:
        'rgba(15, 23, 42, 0.72)',
    }}
  >
    <div
      style={{
        width:
          'min(720px, 100%)',
        maxHeight:
          'calc(100vh - 32px)',
        overflowY: 'auto',
        background:
          '#ffffff',
        color:
          '#172033',
        borderRadius: 24,
        padding: 20,
        boxSizing:
          'border-box',
        boxShadow:
          '0 24px 70px rgba(0,0,0,0.35)',
      }}
    >
      <div
        style={{
          textAlign: 'center',
          fontSize: 24,
          fontWeight: 1000,
          marginBottom: 6,
        }}
      >
        マネマネマス
      </div>

      <div
        style={{
          textAlign: 'center',
          fontSize: 16,
          fontWeight: 900,
          color: '#64748b',
          marginBottom: 16,
        }}
      >
        他のプレイヤーが出した
        <br />
        ダイスの面から1つ選択してください
      </div>

      <div
        style={{
          textAlign: 'center',
          fontSize: 17,
          fontWeight: 1000,
          color: '#f59e0b',
          marginBottom: 16,
        }}
      >
        {manemaneChoiceIndex + 1}
        {' / '}
        {manemaneChoiceQueue.length}
        {' 回目'}
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns:
            'repeat(2, minmax(0, 1fr))',
          gap: 12,
        }}
      >
        {manemaneCopyOptions.map(
          (option, index) => (
            <button
              key={`${option.seat}-${option.dieType}-${index}`}
              type="button"
              onClick={() =>
                handleManemaneCopySelect(
                  option
                )
              }
              style={{
                minHeight: 130,
                border:
                  '3px solid #cbd5e1',
                borderRadius: 18,
                background:
                  '#f8fafc',
                cursor: 'pointer',
                padding: 12,
                boxSizing: 'border-box',
              }}
            >
              <div
                style={{
                  fontSize: 14,
                  fontWeight: 1000,
                  color: '#64748b',
                  marginBottom: 6,
                }}
              >
                プレイヤー
                {option.seat + 1}
                {' ・ '}
                ダイス
                {option.dieType}
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent:
                    'center',
                  alignItems: 'center',
                  minHeight: 80,
                }}
              >
                <ForgeFaceDisplay
                  face={
                    option.result
                  }
                />
              </div>
            </button>
          )
        )}
      </div>

      <div
        style={{
          marginTop: 16,
          padding: 12,
          borderRadius: 14,
          background: '#fff7ed',
          color: '#92400e',
          fontSize: 14,
          fontWeight: 900,
          textAlign: 'center',
        }}
      >
        同じ面をもう一度選ぶこともできます。
        <br />
        他のプレイヤーのマネマネマスは選択できません。
      </div>
    </div>
  </div>
)}

      </div>
  </main>
);
}

function ResourceBox({
  type,
  value,
  max,
}) {
  return (
    <div
      style={
        styles.resourceBox
      }
    >
      <img
        src={
          RESOURCE_ICONS[type]
        }
        alt={
          RESOURCE_NAMES[type]
        }
        style={
          styles.resourceIcon
        }
      />

      <div
        style={
          styles.resourceBoxText
        }
      >
        <span>
          {RESOURCE_NAMES[type]}
        </span>

        <strong>
          {value}/{max}
        </strong>
      </div>
    </div>
  );
}

function ResourceLarge({
  type,
  value,
  max,
}) {
  return (
    <div
      style={
        styles.resourceLarge
      }
    >
      <img
        src={
          RESOURCE_ICONS[type]
        }
        alt={
          RESOURCE_NAMES[type]
        }
        style={
          styles.resourceLargeIcon
        }
      />

      <div
        style={
          styles.resourceLargeBody
        }
      >
        <div
          style={
            styles.resourceLargeName
          }
        >
          {RESOURCE_NAMES[type]}
        </div>

        <div
          style={
            styles.resourceLargeValue
          }
        >
          {value}

          <span
            style={
              styles.resourceLargeMax
            }
          >
            / {max}
          </span>
        </div>
      </div>
    </div>
  );
}

function Dice3D({
  label,
  dice,
  rotation,
  rolling,
  result,
}) {
  const originalDice =
    Array.isArray(dice) &&
    dice.length === 6
      ? dice
      : INITIAL_DICE_A;

  let safeDice =
    originalDice;

  /*
   * 実際に出た面を
   * 3Dサイコロの正面
   * （safeDice[0]）に持ってくる。
   */
  if (
    !rolling &&
    result &&
    Number.isInteger(
      result.index
    ) &&
    result.index >= 0 &&
    result.index < 6
  ) {
    const resultIndex =
      result.index;

    safeDice = [
      originalDice[
        resultIndex
      ],
      ...originalDice.filter(
        (_, index) =>
          index !== resultIndex
      ),
    ];
  }

  const displayRotation =
    rolling
      ? (
          rotation || {
            x: 0,
            y: 0,
            z: 0,
          }
        )
      : {
          x: 0,
          y: 0,
          z: 0,
        };

  /*
   * ----------------------------------------
   * 資源1つ
   * ----------------------------------------
   */
    const renderResource = (
    face
  ) => {
    if (
      !face ||
      !face.type
    ) {
      return null;
    }

    /*
     * マネマネマス
     */
    if (
      face.type ===
      'manemane'
    ) {
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: '100%',
            minWidth: 0,
            lineHeight: 1,
          }}
        >
          <img
            src="/saikoro/manedice.png"
            alt="マネマネマス"
            style={{
              width: 34,
              height: 34,
              objectFit: 'contain',
              display: 'block',
              flexShrink: 0,
            }}
          />
        </div>
      );
    }

    /*
     * 魔法の天候棒
     */
    if (face.type === 'tact') {
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: '100%',
            minWidth: 0,
            lineHeight: 1,
          }}
        >
          <img
            src="/saikoro/tactdice.png"
            alt="魔法の天候棒"
            style={{
              width: 34,
              height: 34,
              objectFit: 'contain',
              display: 'block',
              flexShrink: 0,
            }}
          />
        </div>
      );
    }

    const icon =
      RESOURCE_ICONS[
        face.type
      ];

    const name =
      RESOURCE_NAMES[
        face.type
      ] ||
      face.type;

    if (!icon) {
      return null;
    }

    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            'center',
          gap: 1,
          minWidth: 0,
          lineHeight: 1,
        }}
      >
        <img
          src={icon}
          alt={name}
          style={{
            width: 24,
            height: 24,
            objectFit:
              'contain',
            background:
              'transparent',
            mixBlendMode:
              'multiply',
            flexShrink: 0,
          }}
        />

        <strong
          style={{
            fontSize: 8,
            lineHeight: 1,
            whiteSpace:
              'nowrap',
          }}
        >
          +{face.value}
        </strong>
      </div>
    );
  };

  /*
   * ----------------------------------------
   * 2つの資源
   * ＋で縦並び
   * ----------------------------------------
   */
  const renderCombo = (
    faces
  ) => {
    if (
      !Array.isArray(faces) ||
      faces.length === 0
    ) {
      return null;
    }

    /*
     * 3つの場合は
     * 三角形配置
     */
    if (faces.length === 3) {
      return (
        <div
          style={{
            position:
              'relative',
            width: '100%',
            height: '100%',
            minHeight: 42,
            minWidth: 0,
          }}
        >
          <div
            style={{
              position:
                'absolute',
              top: 1,
              left: '50%',
              transform:
                'translateX(-50%)',
            }}
          >
            {renderResource(
              faces[0]
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 1,
              left: 1,
            }}
          >
            {renderResource(
              faces[1]
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 1,
              right: 1,
            }}
          >
            {renderResource(
              faces[2]
            )}
          </div>
        </div>
      );
    }

    return (
      <div
        style={{
          display: 'flex',
          flexDirection:
            'column',
          alignItems:
            'center',
          justifyContent:
            'center',
          gap: 0,
          width: '100%',
          height: '100%',
          minWidth: 0,
        }}
      >
        {faces.map(
          (
            face,
            index
          ) => (
            <div
              key={`combo-${index}`}
              style={{
                display: 'flex',
                flexDirection:
                  'column',
                alignItems:
                  'center',
                justifyContent:
                  'center',
                gap: 0,
              }}
            >
              {index > 0 && (
                <span
                  style={{
                    fontSize: 5,
                    lineHeight: 1,
                    fontWeight:
                      1000,
                    color:
                      '#172033',
                  }}
                >
                  +
                </span>
              )}

              {renderResource(
                face
              )}
            </div>
          )
        )}
      </div>
    );
  };

  /*
   * ----------------------------------------
   * OR選択
   * 2つ → 縦並び
   * 3つ → 三角形
   * ----------------------------------------
   */
  const renderChoice = (
    faces
  ) => {
    if (
      !Array.isArray(faces) ||
      faces.length === 0
    ) {
      return null;
    }

    /*
     * 3択
     * 三角形配置
     */
    if (faces.length === 3) {
      return (
        <div
          style={{
            position:
              'relative',
            width: '100%',
            height: '100%',
            minHeight: 42,
            minWidth: 0,
          }}
        >
          <div
            style={{
              position:
                'absolute',
              top: 1,
              left: '50%',
              transform:
                'translateX(-50%)',
            }}
          >
            {renderResource(
              faces[0]
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 1,
              left: 1,
            }}
          >
            {renderResource(
              faces[1]
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 1,
              right: 1,
            }}
          >
            {renderResource(
              faces[2]
            )}
          </div>

          <span
            style={{
              position:
                'absolute',
              top: '50%',
              left: '50%',
              transform:
                'translate(-50%, -50%)',
              fontSize: 5,
              lineHeight: 1,
              fontWeight:
                1000,
              color:
                '#64748b',
            }}
          >
            OR
          </span>
        </div>
      );
    }

    /*
     * 2択
     * 縦並び
     */
    return (
      <div
        style={{
          display: 'flex',
          flexDirection:
            'column',
          alignItems:
            'center',
          justifyContent:
            'center',
          gap: 0,
          width: '100%',
          height: '100%',
          minWidth: 0,
        }}
      >
        {faces.map(
          (
            face,
            index
          ) => (
            <div
              key={`choice-${index}`}
              style={{
                display: 'flex',
                flexDirection:
                  'column',
                alignItems:
                  'center',
                justifyContent:
                  'center',
                gap: 0,
              }}
            >
              {index > 0 && (
                <span
                  style={{
                    fontSize: 4,
                    lineHeight: 1,
                    fontWeight:
                      1000,
                    color:
                      '#64748b',
                  }}
                >
                  OR
                </span>
              )}

              {renderResource(
                face
              )}
            </div>
          )
        )}
      </div>
    );
  };

  /*
   * ----------------------------------------
   * ダイス面全体
   * ----------------------------------------
   */
  const renderFaceContent = (
    face
  ) => {
    if (!face) {
      return null;
    }

    if (
      face.type ===
        'choice' &&
      Array.isArray(
        face.faces
      )
    ) {
      return renderChoice(
        face.faces
      );
    }

    if (
      face.type ===
        'combo' &&
      Array.isArray(
        face.faces
      )
    ) {
      return renderCombo(
        face.faces
      );
    }

    return renderResource(
      face
    );
  };

  return (
    <div
      style={
        styles.dice3DSection
      }
    >
      <div
        style={
          styles.dice3DLabel
        }
      >
        {label}
      </div>

      <div
        style={{
          ...styles.dice3DStage,

          ...(rolling
            ? styles.dice3DStageRolling
            : {}),
        }}
      >
        <div
          style={{
            ...styles.dice3D,

            transform:
              `rotateX(${displayRotation.x || 0}deg) ` +
              `rotateY(${displayRotation.y || 0}deg) ` +
              `rotateZ(${displayRotation.z || 0}deg)`,

            transition:
              rolling
                ? 'transform 90ms linear'
                : 'transform 700ms cubic-bezier(.15,.75,.2,1)',
          }}
        >
          <div
            style={{
              ...styles.dice3DFace,
              ...styles.dice3DFaceFront,
              overflow:
                'hidden',
            }}
          >
            {renderFaceContent(
              safeDice[0]
            )}
          </div>

          <div
            style={{
              ...styles.dice3DFace,
              ...styles.dice3DFaceBack,
              overflow:
                'hidden',
            }}
          >
            {renderFaceContent(
              safeDice[1]
            )}
          </div>

          <div
            style={{
              ...styles.dice3DFace,
              ...styles.dice3DFaceRight,
              overflow:
                'hidden',
            }}
          >
            {renderFaceContent(
              safeDice[2]
            )}
          </div>

          <div
            style={{
              ...styles.dice3DFace,
              ...styles.dice3DFaceLeft,
              overflow:
                'hidden',
            }}
          >
            {renderFaceContent(
              safeDice[3]
            )}
          </div>

          <div
            style={{
              ...styles.dice3DFace,
              ...styles.dice3DFaceTop,
              overflow:
                'hidden',
            }}
          >
            {renderFaceContent(
              safeDice[4]
            )}
          </div>

          <div
            style={{
              ...styles.dice3DFace,
              ...styles.dice3DFaceBottom,
              overflow:
                'hidden',
            }}
          >
            {renderFaceContent(
              safeDice[5]
            )}
          </div>
        </div>
      </div>

      <div
        style={
          styles.dice3DStatus
        }
      >
{rolling
  ? '抽選中……'
  : result
    ? result.type === 'manemane'
      ? '出目：マネマネマス'
      : result.type === 'tact'
        ? '出目：魔法の天候棒'
        : `出目：${
            RESOURCE_NAMES[
              result.type
            ] ||
            result.type
          } +${
            result.value
          }`
    : '待機中'}
      </div>
    </div>
  );
}

function Dice3DFaceContent({
  face,
}) {
  if (!face) {
    return (
      <span
        style={
          styles.dice3DEmpty
        }
      >
        ？
      </span>
    );
  }

  return (
    <div
      style={
        styles.dice3DFaceInner
      }
    >
<img
  src={RESOURCE_ICONS[face.type]}
  alt={RESOURCE_NAMES[face.type] || face.type}
  style={{
    ...styles.dice3DIcon,
    background: 'transparent',
    mixBlendMode: 'multiply',
  }}
/>

      <span
        style={
          styles.dice3DValue
        }
      >
        +{face.value}
      </span>
    </div>
  );
}

function DiceFaceList({
  title,
  dice,
}) {

   const renderResourceFace = (
    face,
    small = false
  ) => {
    if (
      !face ||
      !face.type
    ) {
      return null;
    }

    /*
     * マネマネマス
     */
    if (
      face.type ===
      'manemane'
    ) {
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent:
              'center',
            gap: small ? 1 : 2,
            flexShrink: 0,
            minWidth: 0,
            width: '100%',
            height: '100%',
          }}
        >
          <img
            src="/saikoro/manedice.png"
            alt="マネマネマス"
            style={{
              ...styles.diceFaceIcon,
              width: small
                ? 28
                : 34,
              height: small
                ? 28
                : 34,
              objectFit:
                'contain',
              display: 'block',
            }}
          />
        </div>
      );
    }

    /*
     * 魔法の天候棒
     */
    if (face.type === 'tact') {
      return (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: '100%',
            height: '100%',
            minWidth: 0,
          }}
        >
          <img
            src="/saikoro/tactdice.png"
            alt="魔法の天候棒"
            style={{
              ...styles.diceFaceIcon,
              width: small ? 28 : 34,
              height: small ? 28 : 34,
              objectFit: 'contain',
              display: 'block',
            }}
          />
        </div>
      );
    }

    const icon =
      RESOURCE_ICONS[
        face.type
      ];

    const name =
      RESOURCE_NAMES[
        face.type
      ] ||
      face.type;

    if (!icon) {
      return null;
    }

    return (
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            'center',
          gap: small ? 1 : 2,
          flexShrink: 0,
          minWidth: 0,
        }}
      >
        <img
          src={icon}
          alt={name}
          style={{
            ...styles.diceFaceIcon,
            width: small
              ? 22
              : 25,
            height: small
              ? 22
              : 25,
            background:
              'transparent',
            mixBlendMode:
              'multiply',
          }}
        />

        <strong
          style={{
            fontSize:
              small ? 9 : 10,
            lineHeight: 1,
            whiteSpace:
              'nowrap',
          }}
        >
          +{face.value}
        </strong>
      </div>
    );
  };




  const renderComboFace = (
    faces
  ) => {
    if (
      !Array.isArray(faces) ||
      faces.length === 0
    ) {
      return null;
    }

    /*
     * 3つの資源を持つ面
     * → 三角形配置
     */
    if (faces.length === 3) {
      return (
        <div
          style={{
            position:
              'relative',
            width: '100%',
            height: '100%',
            minHeight: 58,
          }}
        >
          <div
            style={{
              position:
                'absolute',
              top: 0,
              left: '50%',
              transform:
                'translateX(-50%)',
            }}
          >
            {renderResourceFace(
              faces[0],
              true
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 0,
              left: 2,
            }}
          >
            {renderResourceFace(
              faces[1],
              true
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 0,
              right: 2,
            }}
          >
            {renderResourceFace(
              faces[2],
              true
            )}
          </div>
        </div>
      );
    }

    /*
     * 2つの資源を持つ面
     * → 縦並び
     */
    return (
      <div
        style={{
          display: 'flex',
          flexDirection:
            'column',
          alignItems:
            'center',
          justifyContent:
            'center',
          gap: 1,
          width: '100%',
          height: '100%',
          minWidth: 0,
        }}
      >
        {faces.map(
          (
            face,
            faceIndex
          ) => (
            <div
              key={`combo-${faceIndex}`}
              style={{
                display: 'flex',
                flexDirection:
                  'column',
                alignItems:
                  'center',
                justifyContent:
                  'center',
                gap: 1,
              }}
            >
              {faceIndex >
                0 && (
                <strong
                  style={{
                    fontSize: 6,
                    lineHeight: 1,
                    color:
                      '#172033',
                    fontWeight: 1000,
                  }}
                >
                  +
                </strong>
              )}

              {renderResourceFace(
                face,
                true
              )}
            </div>
          )
        )}
      </div>
    );
  };

  const renderChoiceFace = (
    faces
  ) => {
    if (
      !Array.isArray(faces) ||
      faces.length === 0
    ) {
      return null;
    }

    /*
     * 3択
     * → 三角形配置
     */
    if (faces.length === 3) {
      return (
        <div
          style={{
            position:
              'relative',
            width: '100%',
            height: '100%',
            minHeight: 58,
          }}
        >
          <div
            style={{
              position:
                'absolute',
              top: 0,
              left: '50%',
              transform:
                'translateX(-50%)',
            }}
          >
            {renderResourceFace(
              faces[0],
              true
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 0,
              left: 2,
            }}
          >
            {renderResourceFace(
              faces[1],
              true
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              bottom: 0,
              right: 2,
            }}
          >
            {renderResourceFace(
              faces[2],
              true
            )}
          </div>

          <div
            style={{
              position:
                'absolute',
              top: '50%',
              left: '50%',
              transform:
                'translate(-50%, -50%)',
              fontSize: 6,
              lineHeight: 1,
              fontWeight: 1000,
              color:
                '#64748b',
            }}
          >
            OR
          </div>
        </div>
      );
    }

    /*
     * 2択
     * → 縦並び
     */
    return (
      <div
        style={{
          display: 'flex',
          flexDirection:
            'column',
          alignItems:
            'center',
          justifyContent:
            'center',
          gap: 1,
          width: '100%',
          height: '100%',
          minWidth: 0,
        }}
      >
        {faces.map(
          (
            face,
            faceIndex
          ) => (
            <div
              key={`choice-${faceIndex}`}
              style={{
                display: 'flex',
                flexDirection:
                  'column',
                alignItems:
                  'center',
                justifyContent:
                  'center',
                gap: 1,
              }}
            >
              {faceIndex >
                0 && (
                <strong
                  style={{
                    fontSize: 5,
                    lineHeight: 1,
                    color:
                      '#64748b',
                    fontWeight: 1000,
                  }}
                >
                  OR
                </strong>
              )}

              {renderResourceFace(
                face,
                true
              )}
            </div>
          )
        )}
      </div>
    );
  };

  const renderFace = (
    face
  ) => {
    if (!face) {
      return null;
    }

    if (
      face.type ===
        'combo' &&
      Array.isArray(
        face.faces
      )
    ) {
      return renderComboFace(
        face.faces
      );
    }

    if (
      face.type ===
        'choice' &&
      Array.isArray(
        face.faces
      )
    ) {
      return renderChoiceFace(
        face.faces
      );
    }

    return renderResourceFace(
      face,
      false
    );
  };

  return (
    <div
      style={
        styles.diceFaceBlock
      }
    >
      {title && (
        <div
          style={
            styles.diceFaceTitle
          }
        >
          {title}
        </div>
      )}

      <div
        style={
          styles.diceFaceGrid
        }
      >
        {dice.map(
          (
            face,
            index
          ) => (
            <div
              key={`${title || 'dice'}-${index}`}
              style={{
                ...styles.diceFace,
                overflow: 'hidden',
                minWidth: 0,
                minHeight: 0,
              }}
            >
              {renderFace(
                face
              )}
            </div>
          )
        )}
      </div>
    </div>
  );
}


function Modal({
  title,
  children,
  onClose,
}) {
  return (
    <div
      style={
        styles.modalOverlay
      }
    >
      <div
        style={
          styles.modal
        }
      >
        <div
          style={
            styles.modalHeader
          }
        >
          <h2
            style={
              styles.modalTitle
            }
          >
            {title}
          </h2>

          <button
            type="button"
            onClick={
              onClose
            }
            style={
              styles.modalClose
            }
          >
            ×
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    width: '100%',
    minWidth: '1180px',
    background:
      'linear-gradient(180deg, #d9c3a1 0%, #b89d76 100%)',
    color: '#241d15',
    padding: '16px',
    boxSizing: 'border-box',
    overflowX: 'auto',
    overflowY: 'auto',
  },

  gameShell: {
    width: '1140px',
    minWidth: '1140px',
    margin: '0 auto',
  },

  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    background:
      'rgba(247,238,218,0.96)',
    border:
      '1px solid rgba(80,58,34,0.25)',
    borderRadius: '14px',
    padding: '16px 22px',
    marginBottom: '12px',
    boxShadow:
      '0 4px 14px rgba(55,38,20,0.15)',
  },

  eyebrow: {
    fontSize: '11px',
    letterSpacing: '0.16em',
    color: '#826b4a',
    fontWeight: '800',
  },

  title: {
    margin: '4px 0 0',
    fontSize: '30px',
    lineHeight: 1,
  },

  headerRight: {
    textAlign: 'right',
  },

  roundBadge: {
    display: 'inline-block',
    background: '#4b3824',
    color: '#fff',
    borderRadius: '999px',
    padding: '6px 14px',
    fontSize: '14px',
    fontWeight: '800',
  },

  phaseText: {
    marginTop: '6px',
    fontSize: '13px',
    color: '#765e3e',
    fontWeight: '700',
  },

  playerStrip: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(4, minmax(250px, 1fr))',
    gap: '10px',
    marginBottom: '12px',
  },

  playerCard: {
    appearance: 'none',
    border:
      '2px solid rgba(84,63,39,0.22)',
    borderRadius: '10px',
    background:
      'rgba(245,235,211,0.98)',
    color: '#2c241a',
    padding: '11px',
    minWidth: 0,
    cursor: 'pointer',
    textAlign: 'left',
    boxShadow:
      '0 3px 9px rgba(45,30,15,0.13)',
  },

  playerMe: {
    background:
      'rgba(255,248,220,0.99)',
  },

  playerTurn: {
    border:
      '2px solid #c28b24',
    boxShadow:
      '0 0 0 3px rgba(194,139,36,0.18), 0 4px 12px rgba(45,30,15,0.18)',
  },

  playerWinner: {
    border:
      '2px solid #268547',
    background:
      'rgba(224,248,228,0.99)',
  },

  playerTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '9px',
  },

  playerName: {
    display: 'flex',
    alignItems: 'center',
    gap: '7px',
    fontWeight: '900',
    fontSize: '16px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },

  playerAvatar: {
    fontSize: '20px',
  },

  turnBadge: {
    flexShrink: 0,
    background: '#c18a25',
    color: '#fff',
    borderRadius: '999px',
    padding: '3px 8px',
    fontSize: '10px',
    fontWeight: '900',
  },

  resourceRow: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(3, minmax(0, 1fr))',
    gap: '5px',
  },

  resourceBox: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '6px',
    background:
      'rgba(255,255,255,0.55)',
    borderRadius: '6px',
    padding: '6px 5px',
    minWidth: 0,
    fontSize: '15px',
  },

  resourceIcon: {
    width: '24px',
    height: '24px',
    objectFit: 'contain',
    display: 'block',
  },

  playerBottom: {
    display: 'grid',
        gridTemplateColumns:
      'repeat(3, 1fr)',
    gap: '5px',
    marginTop: '7px',
    paddingTop: '7px',
    borderTop:
      '1px solid rgba(84,63,39,0.12)',
    fontSize: '10px',
    color: '#806e56',
    textAlign: 'center',
  },

  board: {
    position: 'relative',
    background:
      'linear-gradient(135deg, #76945f 0%, #607e4d 50%, #536f45 100%)',
    border:
      '5px solid #7b6240',
    borderRadius: '14px',
    padding: '14px',
    minHeight: '720px',
    boxShadow:
      'inset 0 0 0 2px rgba(255,255,255,0.15), 0 6px 20px rgba(45,30,15,0.25)',
    boxSizing: 'border-box',
  },

  boardTop: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '20px',
    color: '#fff',
    padding:
      '5px 10px 13px',
  },

  boardLabel: {
    fontSize: '11px',
    opacity: 0.72,
  },

  boardTurn: {
    fontSize: '24px',
    fontWeight: '900',
    textShadow:
      '0 1px 2px rgba(0,0,0,0.25)',
  },

  boardMessage: {
    maxWidth: '65%',
    textAlign: 'right',
    fontSize: '14px',
    lineHeight: 1.5,
    fontWeight: '700',
  },

  boardContent: {
    display: 'grid',
    gridTemplateColumns:
      'minmax(0, 1fr) 250px',
    gap: '14px',
    alignItems: 'start',
  },

  centerPanel: {
    background:
      'rgba(238,232,207,0.98)',
    border:
      '3px solid rgba(81,61,37,0.45)',
    borderRadius: '12px',
    padding: '18px',
    minWidth: 0,
    boxShadow:
      '0 5px 15px rgba(30,30,10,0.2)',
  },

  rightPanel: {
    background:
      'rgba(235,226,196,0.96)',
    border:
      '2px solid rgba(81,61,37,0.35)',
    borderRadius: '10px',
    padding: '12px',
    boxShadow:
      '0 4px 10px rgba(30,30,10,0.16)',
    minWidth: 0,
  },

  sideTitle: {
    fontSize: '13px',
    fontWeight: '900',
    color: '#4d3b27',
    marginBottom: '9px',
  },

  resourceLarge: {
    display: 'flex',
    alignItems: 'center',
    gap: '9px',
    background:
      'rgba(255,255,255,0.54)',
    borderRadius: '8px',
    padding: '7px',
    marginBottom: '6px',
  },

  resourceLargeIcon: {
    width: '32px',
    height: '32px',
    objectFit: 'contain',
    display: 'block',
  },

  resourceLargeBody: {
    minWidth: 0,
  },

  resourceLargeName: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },

  resourceLargeValue: {
    display: 'flex',
    alignItems: 'baseline',
    gap: '4px',
    fontSize: '18px',
    fontWeight: '900',
  },

  resourceLargeMax: {
    fontSize: '12px',
    fontWeight: '500',
    color: '#8d806d',
  },

  centerLabel: {
    textAlign: 'center',
    fontSize: '13px',
    color: '#7a684f',
    fontWeight: '900',
    letterSpacing: '0.1em',
    marginBottom: '9px',
  },

  vivreCard: {
    width: '100%',
    boxSizing: 'border-box',
    background:
      'linear-gradient(135deg, #fffdf4, #f3e9ce)',
    border:
      '3px solid #a48b61',
    borderRadius: '12px',
    padding: '18px',
    boxShadow:
      '0 5px 14px rgba(50,35,20,0.18)',
  },

  vivreCardHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    fontSize: '11px',
    color: '#89714e',
    fontWeight: '900',
    letterSpacing: '0.08em',
  },

  vivreQuestion: {
    textAlign: 'center',
    marginTop: '12px',
    fontSize: '16px',
    fontWeight: '800',
  },

  vivreHiddenName: {
    margin:
      '14px auto 16px',
    width: '78%',
    boxSizing: 'border-box',
    textAlign: 'center',
    background:
      '#d7c9a7',
    border:
      '1px solid #ad9b75',
    borderRadius: '6px',
    padding: '11px',
    fontSize: '25px',
    letterSpacing: '0.18em',
    fontWeight: '900',
    color: '#65543d',
  },

  infoGrid: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(2, minmax(0, 1fr))',
    gap: '7px',
  },

  infoCell: {
    background:
      'rgba(255,255,255,0.55)',
    border:
      '1px solid rgba(118,96,61,0.23)',
    borderRadius: '6px',
    padding: '8px',
    minHeight: '54px',
    boxSizing: 'border-box',
  },

  infoCellSelected: {
    border:
      '2px solid #c38a24',
    background:
      '#fff8db',
  },

  infoLabel: {
    fontSize: '10px',
    color: '#857258',
  },

  infoValue: {
    marginTop: '3px',
    fontSize: '15px',
    fontWeight: '900',
    overflowWrap: 'anywhere',
  },

  cardFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '10px',
    marginTop: '10px',
    paddingTop: '8px',
    borderTop:
      '1px solid rgba(118,96,61,0.2)',
    fontSize: '10px',
    color: '#88775d',
  },

  answerNotice: {
    display: 'flex',
    justifyContent: 'center',
    gap: '10px',
    alignItems: 'center',
    marginTop: '10px',
    border:
      '1px solid',
    borderRadius: '7px',
    padding: '8px',
    fontSize: '13px',
  },

  winPanel: {
    marginTop: '10px',
    background:
      '#e2f6e5',
    border:
      '2px solid #388b4e',
    borderRadius: '8px',
    padding: '11px',
    textAlign: 'center',
    color: '#225e32',
    fontSize: '13px',
  },

  winTitle: {
    fontSize: '22px',
    fontWeight: '900',
  },

  winAnswer: {
    margin:
      '3px 0',
    fontSize: '20px',
    fontWeight: '900',
  },

  myInfoList: {
    display: 'grid',
    gap: '5px',
  },

  myInfoItem: {
    background:
      'rgba(255,255,255,0.5)',
    borderRadius: '6px',
    padding: '7px',
    fontSize: '9px',
    color: '#7b6a52',
  },

  rightHint: {
    marginTop: '12px',
    fontSize: '9px',
    lineHeight: 1.5,
    color: '#7d6c54',
  },

  actionArea: {
    position: 'relative',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '9px',
    flexWrap: 'wrap',
    marginTop: '12px',
    padding:
      '11px 9px',
    background:
      'rgba(48,66,38,0.72)',
    borderRadius: '8px',
  },

  primaryButton: {
    border: 'none',
    borderRadius: '7px',
    padding:
      '11px 22px',
    background:
      '#d29328',
    color: '#fff',
    fontWeight: '900',
    fontSize: '14px',
    cursor: 'pointer',
    boxShadow:
      '0 3px 6px rgba(0,0,0,0.2)',
  },

  actionButton: {
    border:
      '1px solid #d5b77e',
    borderRadius: '7px',
    padding:
      '11px 18px',
    background:
      '#f2e4bd',
    color: '#4c3922',
    fontWeight: '900',
    fontSize: '14px',
    cursor: 'pointer',
  },

  answerForm: {
    display: 'flex',
    gap: '8px',
    width: '100%',
    maxWidth: '650px',
  },

answerInput: {
  flex: 1,
  minWidth: 0,
  border: '2px solid #a58e68',
  borderRadius: '10px',
  padding: '18px 18px',
  fontSize: '32px',
  lineHeight: '1.2',
  outline: 'none',
  boxSizing: 'border-box',
},

  diceRollingOverlay: {
    position: 'relative',
    minHeight: '250px',
    marginBottom: '14px',
    borderRadius: '12px',
    background:
      'radial-gradient(circle, rgba(244,231,187,0.98) 0%, rgba(202,177,112,0.94) 100%)',
    border:
      '4px solid #8c7048',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    boxShadow:
      '0 7px 20px rgba(35,25,12,0.3)',
  },

  diceRollingTitle: {
    fontSize: '25px',
    fontWeight: '900',
    color: '#4b3824',
    textShadow:
      '0 2px 2px rgba(255,255,255,0.4)',
  },

  rollingDice: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '30px',
    marginTop: '18px',
  },

  rollingDiceOne: {
    width: '90px',
    height: '90px',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    fontSize: '70px',
    animation:
      'saikoroDiceRollOne 0.32s linear infinite',
  },

  rollingDiceTwo: {
    width: '90px',
    height: '90px',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    fontSize: '70px',
    animation:
      'saikoroDiceRollTwo 0.27s linear infinite',
  },

  diceRollingText: {
    marginTop: '8px',
    fontSize: '16px',
    fontWeight: '900',
    color: '#6b5232',
  },

  diceResultsStage: {
    position: 'relative',
    minHeight: '310px',
    marginBottom: '14px',
    padding: '18px',
    boxSizing: 'border-box',
    borderRadius: '12px',
    background:
      'linear-gradient(135deg, rgba(255,248,215,0.99), rgba(224,204,151,0.98))',
    border:
      '4px solid #8c7048',
    boxShadow:
      '0 8px 24px rgba(35,25,12,0.34)',
    animation:
      'saikoroResultBang 0.45s ease-out',
  },

  diceResultsTitle: {
    textAlign: 'center',
    fontSize: '27px',
    fontWeight: '900',
    color: '#4b3824',
    marginBottom: '16px',
  },

  diceResultsPlayers: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(4, minmax(0, 1fr))',
    gap: '12px',
  },

  diceResultPlayer: {
    background:
      'rgba(255,255,255,0.72)',
    border:
      '2px solid rgba(116,91,48,0.35)',
    borderRadius: '10px',
    padding: '11px',
    textAlign: 'center',
    boxShadow:
      '0 4px 9px rgba(45,30,15,0.14)',
  },

  diceResultPlayerName: {
    fontSize: '16px',
    fontWeight: '900',
    color: '#4d3b27',
    marginBottom: '8px',
  },

  diceResultDiceRow: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '10px',
  },

  diceResultBig: {
    width: '74px',
    height: '74px',
    background:
      '#fffdf2',
    border:
      '2px solid #a48b61',
    borderRadius: '9px',
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    boxShadow:
      '0 3px 7px rgba(45,30,15,0.18)',
    fontSize: '30px',
    fontWeight: '900',
  },

  diceResultBigImg: {
    width: '56px',
    height: '56px',
    objectFit: 'contain',
  },

  diceResultResourceText: {
    marginTop: '8px',
    fontSize: '11px',
    fontWeight: '800',
    color: '#725d3e',
  },

  bottomArea: {
    display: 'grid',
    gridTemplateColumns:
      '1.3fr 1fr 1fr',
    gap: '10px',
    marginTop: '12px',
  },

  bottomCard: {
    background:
      'rgba(245,235,211,0.98)',
    border:
      '1px solid rgba(80,58,34,0.24)',
    borderRadius: '10px',
    padding: '11px',
    minWidth: 0,
  },

  bottomTitle: {
    fontSize: '13px',
    fontWeight: '900',
    marginBottom: '9px',
    color: '#5d4930',
  },

  ownedCards: {
    display: 'flex',
    gap: '5px',
    flexWrap: 'wrap',
  },

  ownedCard: {
    background:
      '#fffdf2',
    border:
      '1px solid #b7a27c',
    borderRadius: '999px',
    padding:
      '5px 8px',
    fontSize: '10px',
    fontWeight: '800',
  },

  emptyText: {
    color: '#94846e',
    fontSize: '10px',
  },

  loading: {
    width: 'min(500px, 92vw)',
    margin:
      '18vh auto 0',
    background:
      '#f4ead4',
    border:
      '2px solid #a58c63',
    borderRadius: '12px',
    padding: '35px',
    textAlign: 'center',
    boxShadow:
      '0 6px 20px rgba(50,35,20,0.2)',
  },

  loadingTitle: {
    fontSize: '30px',
    fontWeight: '900',
    marginBottom: '12px',
  },

  loadingSub: {
    marginTop: '10px',
    color: '#88775f',
    fontSize: '12px',
  },

  errorBox: {
    width: 'min(700px, 92vw)',
    margin:
      '12vh auto 0',
    background:
      '#f5e9d4',
    border:
      '2px solid #a56a4a',
    borderRadius: '12px',
    padding: '30px',
    boxShadow:
      '0 6px 20px rgba(50,35,20,0.2)',
  },

  modalOverlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 1000,
    background:
      'rgba(24,18,10,0.62)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '15px',
    boxSizing: 'border-box',
  },

  modal: {
    width:
      'min(800px, 100%)',
    maxHeight: '90vh',
    overflowY: 'auto',
    background:
      '#f3ead5',
    border:
      '2px solid #8c7048',
    borderRadius: '12px',
    padding: '16px',
    boxSizing: 'border-box',
    boxShadow:
      '0 10px 40px rgba(0,0,0,0.35)',
  },

  modalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '12px',
  },

  modalTitle: {
    margin: 0,
    fontSize: '20px',
    color: '#40301e',
  },

  modalClose: {
    width: '32px',
    height: '32px',
    borderRadius: '50%',
    border:
      '1px solid #9c8868',
    background:
      '#fff8e8',
    color: '#4a3824',
    cursor: 'pointer',
    fontSize: '20px',
    lineHeight: 1,
  },

  modalDescription: {
    background:
      '#fff9e9',
    border:
      '1px solid #c9b58d',
    borderRadius: '7px',
    padding: '9px',
    fontSize: '11px',
    lineHeight: 1.6,
    marginBottom: '12px',
  },

  infoShopGrid: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(2, minmax(0, 1fr))',
    gap: '7px',
  },

  infoShopButton: {
    border:
      '1px solid #b29b72',
    borderRadius: '7px',
    background:
      '#fff9e9',
    padding: '10px',
    textAlign: 'left',
    cursor: 'pointer',
    color: '#493822',
  },

  infoShopName: {
    fontWeight: '900',
    fontSize: '13px',
  },

  infoShopCost: {
    marginTop: '3px',
    fontSize: '10px',
    color: '#ad741d',
    fontWeight: '800',
  },

  infoShopCurrent: {
    marginTop: '7px',
    padding:
      '5px 6px',
    borderRadius: '4px',
    background:
      '#eee2c2',
    fontSize: '12px',
    fontWeight: '900',
  },

  playerModalGrid: {
    display: 'grid',
    gridTemplateColumns:
      '220px 1fr',
    gap: '12px',
  },

  playerModalResource: {
    background:
      '#fff8e6',
    border:
      '1px solid #c6b28c',
    borderRadius: '8px',
    padding: '10px',
  },

  playerModalInfo: {
    background:
      '#fff8e6',
    border:
      '1px solid #c6b28c',
    borderRadius: '8px',
    padding: '10px',
  },

  knownInfoRow: {
    display: 'flex',
    justifyContent: 'space-between',
    gap: '10px',
    padding:
      '6px 0',
    borderBottom:
      '1px solid #e2d7bd',
    fontSize: '10px',
  },

  modalFooter: {
    marginTop: '12px',
    background:
      '#eee2c2',
    borderRadius: '7px',
    padding: '9px',
    fontSize: '10px',
    lineHeight: 1.7,
    color: '#66533a',
  },

  infoShopButtonDisabled: {
    cursor: 'not-allowed',
  },

  diceResultValue: {
    marginTop: '3px',
    fontSize: '15px',
    fontWeight: '900',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '4px',
  },

  diceResultIcon: {
    width: '20px',
    height: '20px',
    objectFit: 'contain',
  },

  diceWorkshop: {
    marginTop: '8px',
    background:
      'linear-gradient(180deg, #eee3c8 0%, #dfd0ad 100%)',
    border:
      '3px solid #80633f',
    borderRadius: '12px',
    padding: '9px',
    boxShadow:
      '0 5px 16px rgba(45,30,15,0.22)',
  },

  diceWorkshopHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: '12px',
    padding:
      '1px 4px 7px',
    borderBottom:
      '1px solid rgba(93,70,39,0.2)',
  },

  diceWorkshopEyebrow: {
    fontSize: '8px',
    letterSpacing: '0.16em',
    color: '#8a704c',
    fontWeight: '900',
  },

  diceWorkshopTitle: {
    marginTop: '1px',
    fontSize: '18px',
    fontWeight: '900',
    color: '#3d2c1b',
  },

  diceWorkshopResource: {
    minWidth: '220px',
    textAlign: 'right',
    fontSize: '9px',
    color: '#786348',
    fontWeight: '900',
  },

  diceWorkshopResourceRow: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '3px',
    marginTop: '3px',
  },

  diceWorkshopBody: {
    display: 'grid',
    gridTemplateColumns:
      '145px 135px 135px 145px minmax(300px, 1fr)',
    gap: '10px',
    alignItems: 'center',
    minHeight: '190px',
    padding: '8px 3px 4px',
  },

  diceWorkshopSide: {
    background:
      'rgba(255,255,255,0.42)',
    border:
      '1px solid rgba(101,78,46,0.22)',
    borderRadius: '9px',
    padding: '7px',
    minWidth: 0,
  },

  diceWorkshopSideTitle: {
    textAlign: 'center',
    fontSize: '11px',
    fontWeight: '900',
    color: '#5d452a',
    marginBottom: '5px',
  },

  dice3DSection: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 0,
  },

  dice3DLabel: {
    fontSize: '10px',
    fontWeight: '900',
    color: '#6b5131',
    marginBottom: '2px',
  },

  dice3DStage: {
    width: '120px',
    height: '120px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    perspective: '600px',
    perspectiveOrigin: '50% 50%',
  },

  dice3DStageRolling: {
    filter:
      'drop-shadow(0 8px 7px rgba(0,0,0,0.25))',
  },

  dice3D: {
    position: 'relative',
    width: '78px',
    height: '78px',
    transformStyle: 'preserve-3d',
    transformOrigin:
      'center center',
  },

  dice3DFace: {
    position: 'absolute',
    width: '78px',
    height: '78px',
    left: 0,
    top: 0,
    border: '2px solid #5d452b',
    borderRadius: '11px',
    background:
      'linear-gradient(145deg, #fffdf4, #d9c9a4)',
    boxSizing: 'border-box',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backfaceVisibility: 'hidden',
    boxShadow:
      'inset 0 0 12px rgba(90,60,25,0.10)',
  },

  dice3DFaceFront: {
    transform:
      'translateZ(39px)',
  },

  dice3DFaceBack: {
    transform:
      'rotateY(180deg) translateZ(39px)',
  },

  dice3DFaceRight: {
    transform:
      'rotateY(90deg) translateZ(39px)',
  },

  dice3DFaceLeft: {
    transform:
      'rotateY(-90deg) translateZ(39px)',
  },

  dice3DFaceTop: {
    transform:
      'rotateX(90deg) translateZ(39px)',
  },

  dice3DFaceBottom: {
    transform:
      'rotateX(-90deg) translateZ(39px)',
  },

  dice3DFaceInner: {
    width: '100%',
    height: '100%',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'transparent',
    boxShadow: 'none',
    border: 'none',
  },

  dice3DIcon: {
    width: '45px',
    height: '45px',
    objectFit: 'contain',
    display: 'block',
    background: 'transparent',
    border: 'none',
    boxShadow: 'none',
    filter: 'none',
  },

  dice3DValue: {
    marginTop: '5px',
    fontSize: '16px',
    fontWeight: '900',
    lineHeight: 1,
    color: '#3f2e1c',
    background: 'transparent',
    textShadow:
      '0 1px 0 rgba(255,255,255,0.45)',
  },

  dice3DEmpty: {
    fontSize: '28px',
    fontWeight: '900',
    color: '#9c8968',
    background: 'transparent',
  },

  dice3DStatus: {
    minHeight: '15px',
    fontSize: '9px',
    fontWeight: '900',
    color: '#896d47',
  },

  diceFaceBlock: {
    display: 'block',
    width: '100%',
    margin: 0,
  },

  diceFaceTitle: {
    fontSize: '10px',
    color: '#857258',
    marginBottom: '5px',
    fontWeight: '800',
  },

  diceFaceGrid: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(2, 58px)',
    gridTemplateRows:
      'repeat(3, 58px)',
    gap: '5px',
    justifyContent: 'center',
  },

  diceFace: {
    width: '58px',
    height: '58px',
    background:
      'linear-gradient(145deg, #fffdf4, #e3d5b5)',
    border:
      '1px solid #a99570',
    borderRadius: '7px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    fontSize: '9px',
    boxSizing: 'border-box',
    boxShadow:
      'inset 0 0 7px rgba(90,60,25,0.08)',
  },

  diceFaceIcon: {
    width: '38px',
    height: '38px',
    objectFit: 'contain',
    display: 'block',
    background:
      'transparent',
  },

  diceWorkshopRollArea: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '5px',
    marginTop: '3px',
    paddingTop: '8px',
    borderTop:
      '1px solid rgba(93,70,39,0.2)',
  },

  diceWorkshopRollButton: {
    border:
      '3px solid #704719',
    borderRadius: '999px',
    padding:
      '12px 28px',
    background:
      'linear-gradient(180deg, #e0a43b 0%, #bd7920 100%)',
    color: '#fff',
    fontSize: '15px',
    fontWeight: '900',
    cursor: 'pointer',
    boxShadow:
      '0 4px 8px rgba(70,40,10,0.25)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '8px',
  },

  diceWorkshopRollIcon: {
    fontSize: '21px',
  },

  diceWorkshopRollingText: {
    fontSize: '10px',
    color: '#856943',
    fontWeight: '800',
  },

diceTemple: {
  marginTop: 24,
  padding: 26,
  borderRadius: 26,
  background:
    'linear-gradient(180deg, #f8f9fb 0%, #e9edf2 100%)',
  border:
    '2px solid #cbd3dc',
  boxShadow:
    '0 12px 35px rgba(0,0,0,0.16)',
  position: 'relative',
  overflow: 'hidden',
},

diceTempleHeader: {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 24,
  marginBottom: 22,
  paddingBottom: 18,
  borderBottom:
    '2px solid #cbd3dc',
},

diceTempleEyebrow: {
  fontSize: 13,
  fontWeight: 900,
  letterSpacing: 4,
  color: '#64748b',
  marginBottom: 5,
},

diceTempleTitle: {
  fontSize: 32,
  fontWeight: 1000,
  color: '#172033',
  letterSpacing: 1,
},


diceTempleSubtitle: {
  marginTop: 7,
  fontSize: 16,
  color: '#526173',
  fontWeight: 700,
},

  diceTempleDescription: {
    padding: '13px 18px',
    borderRadius: 14,

    background:
      'rgba(20,18,15,0.28)',

    border:
      '1px solid rgba(255,255,255,0.16)',

    color: '#fff0c7',
    fontSize: 14,
    lineHeight: 1.7,
    textAlign: 'right',
    whiteSpace: 'nowrap',

    boxShadow:
      'inset 0 1px 0 rgba(255,255,255,0.10)',
  },

  diceTempleDescriptionMain: {
    fontSize: 15,
    fontWeight: 900,
    color: '#ffe6a9',
  },

  diceTempleDescriptionSub: {
    color:
      'rgba(255,248,232,0.65)',
    fontSize: 12,
    marginTop: 3,
    fontWeight: 700,
  },

  diceTempleSelectionGuide: {
    display: 'flex',
    alignItems: 'center',
    gap: 18,
    marginBottom: 18,
    padding: '15px 18px',
    borderRadius: 14,

    background:
      'linear-gradient(90deg, rgba(180,30,30,0.32), rgba(90,20,20,0.18))',

    border:
      '2px solid rgba(255,80,80,0.45)',

    color: '#ffe7e7',
    fontSize: 16,
    fontWeight: 800,

    boxShadow:
      '0 0 20px rgba(255,40,40,0.12)',
  },

  diceTempleCancelButton: {
    marginLeft: 'auto',
    padding: '8px 14px',
    borderRadius: 9,

    border:
      '1px solid rgba(255,255,255,0.22)',

    background:
      'rgba(0,0,0,0.28)',

    color: '#fff',
    fontSize: 14,
    fontWeight: 900,
    cursor: 'pointer',
  },

  diceTempleForgeList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 14,
  },

  diceTempleForgeRow: {
    display: 'grid',
    gridTemplateColumns:
      '125px minmax(0, 1fr)',
    gap: 14,
    alignItems: 'stretch',
  },

diceTempleCostColumn: {
  minHeight: 150,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  borderRadius: 16,
  background: '#ffffff',
  border:
    '2px solid #b9c4d0',
  color: '#172033',
  boxShadow:
    '0 5px 14px rgba(15,23,42,0.10)',
  fontSize: 21,
  fontWeight: 1000,
  textShadow: 'none',
},

diceTempleCostIconLarge: {
  width: 38,
  height: 38,
  objectFit: 'contain',
  background: 'transparent',
  mixBlendMode: 'multiply',
  filter:
    'drop-shadow(0 2px 3px rgba(0,0,0,0.55))',
},

diceTempleCostIconSmall: {
  width: 27,
  height: 27,
  objectFit: 'contain',
  background: 'transparent',
  mixBlendMode: 'multiply',
  filter:
    'drop-shadow(0 2px 3px rgba(0,0,0,0.55))',
},

diceTempleCostColumnLabel: {
  fontSize: 12,
  color: '#64748b',
  fontWeight: 800,
},

diceTempleCostDivider: {
  width: 55,
  height: 1,
  margin: '7px 0',
  background: '#cbd5e1',
},

  diceTempleOffers: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(auto-fit, minmax(190px, 1fr))',
    gap: 12,
  },

diceTempleCard: {
  position: 'relative',
  minHeight: 170,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  padding: 13,
  borderRadius: 16,
  background: '#ffffff',
  border:
    '2px solid #cbd5e1',
  boxShadow:
    '0 5px 14px rgba(15,23,42,0.10)',
  overflow: 'hidden',
  color: '#172033',
  cursor: 'pointer',
  transition:
    'transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease',
},

diceTempleCardSelected: {
  border:
    '3px solid #ef4444',
  background: '#fff7f7',
  boxShadow:
    '0 0 0 3px rgba(239,68,68,0.15), 0 8px 22px rgba(239,68,68,0.22)',
  transform:
    'translateY(-2px) scale(1.02)',
},

diceTempleCardDisabled: {
  opacity: 0.72,
  cursor: 'not-allowed',
  background: '#e5e7eb',
  border:
    '2px solid #cbd5e1',
},

diceTempleCardTop: {
  minHeight: 29,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
},

diceTempleStockLarge: {
  padding: '4px 8px',
  borderRadius: 8,
  background: '#eef2f7',
  color: '#475569',
  fontSize: 14,
  fontWeight: 900,
},

diceTempleSelectedBadge: {
  padding: '4px 8px',
  borderRadius: 8,
  background: '#ef4444',
  color: '#fff',
  fontSize: 12,
  fontWeight: 1000,
},

 diceTempleFaceArea: {
  flex: 1,
  minHeight: 92,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 7,
  marginTop: 7,
  padding: 8,
  borderRadius: 12,
  background: '#f8fafc',
  border:
    '1px solid #e2e8f0',
},

diceTempleTouchGuide: {
  marginTop: 8,
  textAlign: 'center',
  color: '#64748b',
  fontSize: 13,
  fontWeight: 800,
},

diceTempleOwnDicePanel: {
  marginTop: 22,
  padding: 20,
  borderRadius: 18,
  background: '#ffffff',
  border: '2px solid #cbd5e1',
  boxShadow:
    '0 6px 18px rgba(15,23,42,0.10)',
},

diceTempleOwnDiceTitle: {
  fontSize: 21,
  fontWeight: 1000,
  color: '#172033',
  textAlign: 'center',
},

diceTempleOwnDiceSubtitle: {
  marginTop: 5,
  marginBottom: 15,
  fontSize: 14,
  color: '#64748b',
  textAlign: 'center',
  fontWeight: 700,
},

  diceTempleOwnDiceGrid: {
    display: 'grid',
    gridTemplateColumns:
      'repeat(6, minmax(90px, 1fr))',
    gap: 10,
  },

diceTempleOwnDiceFace: {
  minHeight: 110,
  padding: 8,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  borderRadius: 14,
  background: '#f8fafc',
  border: '2px solid #cbd5e1',
  color: '#172033',
  cursor: 'pointer',
  boxShadow:
    '0 4px 10px rgba(15,23,42,0.08)',
},

diceTempleOwnDiceFaceSelected: {
  border: '3px solid #ef4444',
  background: '#fff7f7',
  boxShadow:
    '0 0 0 3px rgba(239,68,68,0.14), 0 6px 18px rgba(239,68,68,0.20)',
},

diceTempleOwnDiceLabel: {
  fontSize: 12,
  fontWeight: 1000,
  color: '#475569',
},

  diceTempleConfirmOverlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 1000,

    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',

    padding: 20,

    background:
      'rgba(0,0,0,0.68)',

    backdropFilter:
      'blur(5px)',
  },

  diceTempleConfirmBox: {
    width: 'min(620px, 92vw)',

    padding: 28,

    borderRadius: 22,

    background:
      'linear-gradient(145deg, #777067, #4d4943)',

    border:
      '2px solid rgba(255,255,255,0.22)',

    boxShadow:
      '0 25px 70px rgba(0,0,0,0.55),' +
      'inset 0 2px 0 rgba(255,255,255,0.14)',

    textAlign: 'center',
  },

  diceTempleConfirmTitle: {
    fontSize: 25,
    fontWeight: 1000,
    color: '#fff5dc',
    marginBottom: 24,
  },

  diceTempleConfirmFaces: {
    display: 'grid',
    gridTemplateColumns:
      '1fr 70px 1fr',
    alignItems: 'center',
    gap: 10,
  },

  diceTempleConfirmFace: {
    minHeight: 130,
    padding: 14,

    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,

    borderRadius: 16,

    background:
      'rgba(0,0,0,0.20)',

    border:
      '1px solid rgba(255,255,255,0.12)',
  },

  diceTempleConfirmLabel: {
    fontSize: 14,
    fontWeight: 900,
    color:
      'rgba(255,248,232,0.65)',
  },

  diceTempleConfirmArrow: {
    fontSize: 38,
    fontWeight: 1000,
    color: '#ffdc8b',
  },

  diceTempleConfirmCost: {
    marginTop: 18,

    fontSize: 17,
    fontWeight: 1000,

    color: '#ffe0a0',
  },

  diceTempleConfirmButtons: {
    display: 'grid',
    gridTemplateColumns:
      '1fr 1fr',
    gap: 12,
    marginTop: 22,
  },

  diceTempleConfirmNo: {
    padding: '14px 18px',
    borderRadius: 12,

    border:
      '2px solid rgba(255,255,255,0.18)',

    background:
      'rgba(0,0,0,0.28)',

    color: '#fff',

    fontSize: 17,
    fontWeight: 1000,

    cursor: 'pointer',
  },

  diceTempleConfirmYes: {
    padding: '14px 18px',
    borderRadius: 12,

    border:
      '2px solid rgba(255,100,100,0.50)',

    background:
      'linear-gradient(180deg, #d83c3c, #8f1f1f)',

    color: '#fff',

    fontSize: 17,
    fontWeight: 1000,

    cursor: 'pointer',

    boxShadow:
      '0 6px 16px rgba(0,0,0,0.28),' +
      '0 0 18px rgba(255,50,50,0.20)',
  },

extraCharacterPanel: {
  width: '100%',
  minHeight: 420,
  boxSizing: 'border-box',
  padding: 16,
  borderRadius: 18,
  background: '#ffffff',
  border: '2px solid #cbd5e1',
  boxShadow:
    '0 6px 18px rgba(15,23,42,0.10)',
  color: '#172033',
},

extraCharacterHeader: {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  paddingBottom: 10,
  marginBottom: 14,
  borderBottom:
    '2px solid #e2e8f0',
  fontSize: 14,
  fontWeight: 1000,
  color: '#475569',
  letterSpacing: 1,
},

extraCharacterQuestion: {
  marginBottom: 14,
  textAlign: 'center',
  fontSize: 17,
  fontWeight: 1000,
  color: '#172033',
},

extraCharacterBoard: {
  display: 'grid',
  gridTemplateColumns:
    'repeat(5, 1fr)',
  gap: 6,
  padding: 10,
  borderRadius: 14,
  background: '#f8fafc',
  border:
    '1px solid #e2e8f0',
},

extraCharacterCell: {
  minHeight: 42,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 8,
  background: '#e2e8f0',
  border:
    '1px solid #cbd5e1',
  color: '#64748b',
  fontSize: 13,
  fontWeight: 900,
},

extraCharacterCellRevealed: {
  background: '#ffffff',
  border:
    '1px solid #cbd5e1',
  color: '#172033',
  fontSize: 18,
  fontWeight: 1000,
},

extraCharacterEmpty: {
  minHeight: 285,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  textAlign: 'center',
  lineHeight: 1.8,
  fontSize: 15,
  fontWeight: 800,
  color: '#64748b',
},

extraCharacterFooter: {
  marginTop: 12,
  textAlign: 'center',
  fontSize: 12,
  fontWeight: 800,
  color: '#64748b',
},

  extraCharacterPurchaseButton: {
    marginTop: 12,
    width: '100%',
    padding: '13px 16px',
    border: 'none',
    borderRadius: 12,
    background: '#2563eb',
    color: '#ffffff',
    fontSize: 16,
    fontWeight: 1000,
    cursor: 'pointer',
    boxShadow:
      '0 4px 10px rgba(37,99,235,0.25)',
  },

  extraCharacterShopOverlay: {
    position: 'fixed',
    inset: 0,
    zIndex: 1000,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    background:
      'rgba(15,23,42,0.48)',
    boxSizing: 'border-box',
  },

  extraCharacterShopModal: {
    width: 'min(560px, 100%)',
    maxHeight: '90vh',
    overflowY: 'auto',
    padding: 24,
    borderRadius: 22,
    background: '#ffffff',
    border: '2px solid #cbd5e1',
    boxShadow:
      '0 20px 50px rgba(15,23,42,0.25)',
    boxSizing: 'border-box',
  },

  extraCharacterShopTitle: {
    textAlign: 'center',
    fontSize: 25,
    lineHeight: 1.35,
    fontWeight: 1000,
    color: '#172033',
  },

  extraCharacterShopDescription: {
    marginTop: 12,
    marginBottom: 20,
    textAlign: 'center',
    fontSize: 13,
    lineHeight: 1.7,
    fontWeight: 700,
    color: '#64748b',
  },

  extraCharacterPurchaseList: {
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },

  extraCharacterPurchaseCard: {
    width: '100%',
    display: 'flex',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 16,
    border: '2px solid #dbe3ee',
    background: '#f8fafc',
    cursor: 'pointer',
    textAlign: 'left',
    boxSizing: 'border-box',
  },

  extraCharacterPurchaseIcon: {
    width: 54,
    height: 54,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    background: '#ffffff',
  },

  extraCharacterPurchaseImage: {
    width: 42,
    height: 42,
    objectFit: 'contain',
    background: 'transparent',
    mixBlendMode: 'multiply',
  },

  extraCharacterPurchaseMain: {
    flex: 1,
    minWidth: 0,
  },

  extraCharacterPurchaseName: {
    fontSize: 16,
    fontWeight: 1000,
    color: '#172033',
  },

  extraCharacterPurchaseDetail: {
    marginTop: 4,
    fontSize: 12,
    lineHeight: 1.5,
    fontWeight: 700,
    color: '#64748b',
  },

  extraCharacterPurchaseCost: {
    flexShrink: 0,
    fontSize: 22,
    fontWeight: 1000,
    color: '#172033',
  },

  extraCharacterShopCloseButton: {
    width: '100%',
    marginTop: 18,
    padding: '12px 16px',
    borderRadius: 12,
    border: '2px solid #cbd5e1',
    background: '#ffffff',
    color: '#475569',
    fontSize: 15,
    fontWeight: 900,
    cursor: 'pointer',
  },
  extraCharacterCellSelectable: {
    background: '#dbeafe',
    border:
      '2px solid #2563eb',
    color: '#1d4ed8',
    cursor: 'pointer',
    boxShadow:
      '0 0 0 3px rgba(37,99,235,0.15)',
  },

  extraCharacterSelectingMessage: {
    marginBottom: 12,
    padding: '10px 12px',
    borderRadius: 10,
    background: '#eff6ff',
    border:
      '1px solid #93c5fd',
    color: '#1d4ed8',
    textAlign: 'center',
    fontSize: 13,
    fontWeight: 1000,
  },

cardShopSection: {
  marginTop: 24,
  padding: 18,
  borderRadius: 20,
  background: '#f8fafc',
  border: '2px solid #cbd5e1',
  boxShadow: '0 8px 24px rgba(15,23,42,0.08)',
},

cardShopHeader: {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'flex-end',
  gap: 12,
  marginBottom: 16,
  flexWrap: 'wrap',
},

cardShopTitle: {
  fontSize: 24,
  fontWeight: 1000,
  color: '#111827',
},

cardShopSubtitle: {
  marginTop: 4,
  fontSize: 12,
  fontWeight: 700,
  color: '#64748b',
},

cardShopStockNote: {
  padding: '7px 10px',
  borderRadius: 999,
  background: '#fff7ed',
  border: '1px solid #fdba74',
  color: '#c2410c',
  fontSize: 11,
  fontWeight: 1000,
},

cardShopGrid: {
  display: 'grid',
  gridTemplateColumns:
    'repeat(4, minmax(0, 1fr))',
  gap: 12,
},

cardShopCard: {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'stretch',
  padding: 12,
  borderRadius: 16,
  border: '2px solid #cbd5e1',
  background: '#ffffff',
  textAlign: 'left',
  cursor: 'pointer',
  transition:
    'transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease',
},

cardShopCardAvailable: {
  border: '2px solid #f59e0b',
  boxShadow:
    '0 5px 16px rgba(245,158,11,0.16)',
},

cardShopCardDisabled: {
  opacity: 0.55,
  cursor: 'not-allowed',
},

cardShopCardSoldOut: {
  opacity: 0.42,
  filter: 'grayscale(0.7)',
  cursor: 'not-allowed',
},

cardShopImageWrap: {
  width: '100%',
  aspectRatio: '1 / 1',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  marginBottom: 8,
  borderRadius: 12,
  background: '#f1f5f9',
  overflow: 'hidden',
},

cardShopImage: {
  width: '100%',
  height: '100%',
  objectFit: 'contain',
},

cardShopCardName: {
  marginBottom: 6,
  fontSize: 16,
  fontWeight: 1000,
  color: '#111827',
  textAlign: 'center',
},

cardShopCardDescription: {
  minHeight: 58,
  fontSize: 11,
  lineHeight: 1.55,
  fontWeight: 700,
  color: '#475569',
},

cardShopCardBottom: {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 8,
  marginTop: 10,
},

cardShopCost: {
  display: 'flex',
  alignItems: 'center',
  gap: 4,
  padding: '5px 8px',
  borderRadius: 999,
  background: '#eef2ff',
  color: '#3730a3',
  fontSize: 12,
  fontWeight: 1000,
},

cardShopCostIcon: {
  width: 20,
  height: 20,
  objectFit: 'contain',
},

cardShopStock: {
  fontSize: 11,
  fontWeight: 1000,
  color: '#15803d',
},

cardShopStockSoldOut: {
  color: '#dc2626',
},

cardConfirmOverlay: {
  position: 'fixed',
  inset: 0,
  zIndex: 1000,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 20,
  background:
    'rgba(15,23,42,0.62)',
},

cardConfirmModal: {
  width: 'min(620px, 100%)',
  maxHeight: '90vh',
  overflowY: 'auto',
  padding: 22,
  borderRadius: 22,
  background: '#ffffff',
  boxShadow:
    '0 24px 70px rgba(0,0,0,0.28)',
},

cardConfirmTitle: {
  marginBottom: 18,
  fontSize: 22,
  fontWeight: 1000,
  color: '#111827',
  textAlign: 'center',
},

cardConfirmContent: {
  display: 'flex',
  gap: 18,
  alignItems: 'center',
},

cardConfirmImageWrap: {
  flex: '0 0 180px',
  width: 180,
  height: 180,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  borderRadius: 16,
  background: '#f1f5f9',
  overflow: 'hidden',
},

cardConfirmImage: {
  width: '100%',
  height: '100%',
  objectFit: 'contain',
},

cardConfirmInfo: {
  flex: 1,
  minWidth: 0,
},

cardConfirmName: {
  marginBottom: 10,
  fontSize: 22,
  fontWeight: 1000,
  color: '#111827',
},

cardConfirmDescription: {
  fontSize: 13,
  lineHeight: 1.7,
  fontWeight: 700,
  color: '#475569',
},

cardConfirmCost: {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  marginTop: 14,
  padding: '7px 10px',
  borderRadius: 999,
  background: '#eef2ff',
  color: '#3730a3',
  fontSize: 13,
  fontWeight: 1000,
},

cardConfirmCostIcon: {
  width: 24,
  height: 24,
  objectFit: 'contain',
},

cardConfirmRemaining: {
  marginTop: 8,
  fontSize: 11,
  fontWeight: 800,
  color: '#64748b',
},

cardConfirmButtons: {
  display: 'flex',
  gap: 10,
  marginTop: 22,
},

cardConfirmCancel: {
  flex: 1,
  padding: '13px 16px',
  borderRadius: 12,
  border: '1px solid #cbd5e1',
  background: '#f8fafc',
  color: '#334155',
  fontSize: 14,
  fontWeight: 1000,
  cursor: 'pointer',
},

cardConfirmPurchase: {
  flex: 1,
  padding: '13px 16px',
  borderRadius: 12,
  border: 'none',
  background: '#f59e0b',
  color: '#ffffff',
  fontSize: 14,
  fontWeight: 1000,
  cursor: 'pointer',
},
};