type Entry = { resume_id: string; parent_resume_id?: string | null }

export async function findResumeRoot<T extends Entry>(
  id: string,
  read: (id: string) => Promise<T | null | undefined>,
) {
  const source = await read(id)

  if (!source) throw new Error('源简历不存在或无权访问')

  let root: T = source
  const seen = new Set([id])

  while (root.parent_resume_id) {
    if (seen.has(root.parent_resume_id))
      throw new Error('简历派生关系存在循环，请核对源简历。')

    const parent = await read(root.parent_resume_id)

    // 旧记录可能还指向已删除的父稿，从仍可访问的最早一稿开始展示。
    if (!parent) break

    seen.add(parent.resume_id)
    root = parent
  }

  return { root, source, depth: seen.size - 1 }
}

// 与数据库的 left(text, n) 一样按码点截取，避免截断表情。
export function jdExcerpt(text: string | null | undefined, length: number) {
  return text == null ? null : Array.from(text).slice(0, length).join('')
}
