-- 工作台首读、局部刷新、单项重试都明确指定 p_sections。
-- 仅下线旧的重载，保留八参数函数内部调用的各项统计。
drop function public.get_workspace_insights(
  uuid, date, timestamptz, date, timestamptz[], text[], text[]
);
