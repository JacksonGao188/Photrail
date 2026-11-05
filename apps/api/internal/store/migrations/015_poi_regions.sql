-- 景点增加行政区划层级，支撑「国家 → 省/州 → 城市 → 景点」的级联选择。
-- 采用冗余列而不是独立的地理表：数据量小（全部景点），按层级聚合时无需多表关联。
ALTER TABLE pois
    ADD COLUMN IF NOT EXISTS country text NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS province text NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS pois_region_idx
    ON pois (country, province, city);
