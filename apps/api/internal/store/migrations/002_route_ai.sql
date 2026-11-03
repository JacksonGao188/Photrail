-- AI 路线规划附加信息：建议方案、分段交通、贴士与生成来源
ALTER TABLE route_plans
    ADD COLUMN IF NOT EXISTS ai_plan jsonb NOT NULL DEFAULT '{}'::jsonb;
