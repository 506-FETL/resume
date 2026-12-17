import { ArrowRight, ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { WORKSPACE_PATH } from '@/lib/workspace-path'
import folder from './folder.svg'
import './release.css'

const chapters = [
  {
    title: '100 套专业简历模板',
    items: [
      '导入简历或粘贴文本，在线编辑，实时预览。',
      '在职业档案中保存周报和项目资料。',
      'AI 助手结合档案内容，帮你提炼工作亮点。',
    ],
    links: [
      ['简历模板', '/template'],
      ['职业档案', '/experience'],
      ['AI 助手', '/assistant'],
    ],
  },
  {
    title: 'AI 简历优化与岗位匹配',
    items: [
      '粘贴职位描述，查看匹配度和优化建议。',
      '按岗位生成定制简历，保留原版。',
      '投递前可预览 ATS 纯文本。',
    ],
    links: [
      ['我的简历', '/resume'],
      ['简历优化', '/optimize'],
    ],
  },
  {
    title: '在线批注与多人协作',
    items: [
      '邀请好友在线批注或协同编辑。',
      '当前简历保存到云端后，分享链接同步更新。',
      '历史版本链接仅展示选定的版本。',
    ],
    links: [
      ['分享管理', '/share'],
      ['历史版本', '/history'],
    ],
  },
  {
    title: '求职进度一目了然',
    items: [
      '在看板或列表中跟进投递进度。',
      '按岗位记录面试安排和每轮反馈。',
      '关联投递简历，面试前随时查阅。',
    ],
    links: [['求职跟进', '/tracker']],
  },
] as const

export default function ReleaseOne() {
  return (
    <div className='not-prose release-one'>
      <div className='release-one-banner'>
        <div>
          <h3>
            GResume <em>1.0</em>
          </h3>
          <p>针对不同岗位定制简历，随时掌握求职进度。</p>
          <Button
            asChild
            className='bg-[#242522] text-white hover:bg-[#3c3d39]'
          >
            <Link to={WORKSPACE_PATH}>
              进入工作台
              <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
        <img src={folder} alt='' width={430} height={268} />
      </div>
      <div className='release-one-chapters'>
        {chapters.map(({ title, items, links }) => (
          <section key={title}>
            <h3>{title}</h3>
            <ul>
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
            <div className='flex flex-wrap gap-x-5'>
              {links.map(([label, path]) => (
                <Link
                  key={path}
                  to={path}
                  className='inline-flex min-h-9 items-center gap-1 rounded-sm text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring'
                >
                  {label}
                  <ArrowUpRight aria-hidden className='size-3.5' />
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className='border-t pt-4 text-sm leading-6 text-muted-foreground'>
        无需注册即可在线制作简历，支持导出 PDF 和
        Word。未登录时，简历仅保存在当前浏览器。清除浏览器数据前，请先导出或登录后同步至云端。
      </p>
    </div>
  )
}
