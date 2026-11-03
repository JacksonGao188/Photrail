-- 为已有的 AI 攻略动态补全路线点，让缩略图也能绘制地图。
-- 逐日行程里的同坐标站点只保留第一次出现，并保持「天数 → 当天顺序」的排布。
WITH points AS (
  SELECT g.post_id,
         COALESCE(NULLIF(item->>'poiName', ''), item->>'title') AS name,
         (item->>'lat')::float8 AS lat,
         (item->>'lng')::float8 AS lng,
         d.ord AS day_ord,
         i.ord AS item_ord
  FROM guides g
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(g.content->'days', '[]'::jsonb)) WITH ORDINALITY AS d(day, ord)
  CROSS JOIN LATERAL jsonb_array_elements(COALESCE(d.day->'items', '[]'::jsonb)) WITH ORDINALITY AS i(item, ord)
  WHERE jsonb_typeof(item->'lat') = 'number'
    AND jsonb_typeof(item->'lng') = 'number'
    AND (item->>'lat')::float8 <> 0
    AND (item->>'lng')::float8 <> 0
),
deduped AS (
  SELECT DISTINCT ON (post_id, round(lat::numeric, 4), round(lng::numeric, 4))
         post_id, name, lat, lng, day_ord, item_ord
  FROM points
  ORDER BY post_id, round(lat::numeric, 4), round(lng::numeric, 4), day_ord, item_ord
),
grouped AS (
  SELECT post_id,
         jsonb_agg(
           jsonb_build_object('name', COALESCE(name, ''), 'lat', lat, 'lng', lng)
           ORDER BY day_ord, item_ord
         ) AS waypoints
  FROM deduped
  GROUP BY post_id
)
UPDATE posts p
SET metadata = jsonb_set(COALESCE(p.metadata, '{}'::jsonb), '{waypoints}', grouped.waypoints)
FROM grouped
WHERE p.id = grouped.post_id
  AND p.type = 'guide'
  AND NOT (p.metadata ? 'routeId')
  AND jsonb_array_length(grouped.waypoints) > 1;
