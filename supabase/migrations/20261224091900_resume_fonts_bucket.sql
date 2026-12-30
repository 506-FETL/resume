-- 只补建缺失的字体桶，保留已有桶的可见性与上传限制。
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('resume-fonts', 'resume-fonts', true, 1048576, array['font/woff2'])
on conflict do nothing;
