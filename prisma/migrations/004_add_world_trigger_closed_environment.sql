CREATE TABLE IF NOT EXISTS world_trigger_units (
  team_number SMALLINT PRIMARY KEY CHECK (team_number BETWEEN 1 AND 11),
  team_name TEXT NOT NULL,
  captain TEXT NOT NULL,
  operator TEXT NOT NULL,
  first_pick TEXT NOT NULL,
  first_pick_order SMALLINT NOT NULL CHECK (first_pick_order BETWEEN 1 AND 11),
  second_pick TEXT NOT NULL,
  second_pick_order SMALLINT NOT NULL CHECK (second_pick_order BETWEEN 1 AND 11),
  third_pick TEXT NOT NULL,
  third_pick_order SMALLINT NOT NULL CHECK (third_pick_order BETWEEN 1 AND 11)
);

CREATE TABLE IF NOT EXISTS world_trigger_clothing (
  id BIGSERIAL PRIMARY KEY,
  character_name TEXT NOT NULL,
  image_url TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO world_trigger_units (
  team_number, team_name, captain, operator,
  first_pick, first_pick_order, second_pick, second_pick_order,
  third_pick, third_pick_order
) VALUES
  (1, '歌川１番隊', '歌川遼', '志岐小夜子', '漆間恒', 9, '空閑遊真', 1, '巴虎太郎', 11),
  (2, '王子２番隊', '王子一彰', '仁礼光', '辻新之助', 3, '生駒達人', 3, '帯島ユカリ', 10),
  (3, '柿崎３番隊', '柿崎国治', '藤丸のの', '影浦雅人', 2, '別役太一', 11, '犬飼澄晴', 5),
  (4, '北添４番隊', '北添尋', '染井華', '外岡一斗', 10, '菊地原士郎', 4, '南沢海', 9),
  (5, '来馬５番隊', '来馬辰也', '小佐野瑠衣', '穂刈篤', 7, '小荒井登', 9, '弓場拓磨', 2),
  (6, '古寺６番隊', '古寺章平', '六田梨香', '奥寺常幸', 6, '三浦雄太', 7, '木虎藍', 4),
  (7, '諏訪７番隊', '諏訪洸太郎', '宇井真登華', '隠岐孝二', 8, '三雲修', 10, '香取葉子', 3),
  (8, '二宮８番隊', '二宮匡貴', '加賀美倫', '東春秋', 1, '雨取千佳', 2, '絵馬ユズル', 8),
  (9, '水上９番隊', '水上敏志', '今結花', '荒船哲次', 4, '樫尾由多嘉', 5, '照屋文香', 7),
  (10, '村上１０番隊', '村上鋼', '氷見亜季', '堤大地', 5, '熊谷友子', 8, '蔵内和紀', 6),
  (11, '若村１１番隊', '若村麓郎', '細井真織', '半崎義人', 11, '笹森日佐人', 6, 'ヒュース・クローニン', 1)
ON CONFLICT (team_number) DO NOTHING;
