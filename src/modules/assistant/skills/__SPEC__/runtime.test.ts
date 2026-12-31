import {expect,test,vi} from 'vitest'
import {createSkillReferences,getSkillReferences} from '../references'
import {loadSkill,readSkillResource} from '../../adapters/skills/loader'
import {createSkillRuntime,summarizeSkillToolResult} from '../../application/skills/runtime'
import {getSkillToolLabel} from '../../ui/skills/presentation'
import {createUserParts,getUserReferences,normalizeUserParts,parseLegacyReferences,referenceKey,referenceModelText,visibleMessageText} from '../../application/references'
import type {AiUserReference} from '../../contracts/types'

const [reference]=createSkillReferences('$asu')
const {skillId,version}=reference

test('别名、显式菜单和独立命令合并，忽略代码、普通路径和正文中的斜线',()=>{
expect(createSkillReferences('/ASU 处理 $asu-resume，',['great-resume'])).toEqual([reference])
expect(createSkillReferences('路径 /asu '+String.fromCharCode(96)+'$asu'+String.fromCharCode(96)+' ~~~ $asu ~~~')).toEqual([])
expect(()=>createSkillReferences('$unknown')).toThrow(/未找到/)

const parts=createUserParts('  核对  ',[reference,reference])

expect(parts).toContainEqual({type:'text',text:'核对',inputFormat:'plain'})
expect(getSkillReferences(parts)).toEqual([reference])
expect(visibleMessageText(parts)).toContain(reference.displayName)
expect(referenceModelText(reference)).toContain(skillId+'@'+version)
})

test('只有历史文本的连续前缀转换为引用，用户输入的相同文本照原样保存',()=>{
const text='【参考简历：中文(resumeId=r-1)】 【参考职位：前端】 正文【参考职位：原文】'
const old=normalizeUserParts([{type:'text',text}])

expect(getUserReferences(old).map(referenceKey)).toEqual(['resume:r-1','legacy-job:前端'])
expect(parseLegacyReferences(text).text).toBe('正文【参考职位：原文】')
expect(normalizeUserParts(createUserParts(text,[]))).toEqual([{type:'text',text,inputFormat:'plain'}])
})

test('标注引用按文档版本和字段去重，版本过期的指令提示重新选择',()=>{
const fields=[{nodeKey:'a',label:'a'},{nodeKey:'b',label:'b'}]
const note:AiUserReference={type:'reference',id:'1',kind:'annotation',resumeId:'r',label:'修改',documentHash:'hash',anchors:[],fields}
const parts=normalizeUserParts(createUserParts('检查',[note,{...note,fields:[...fields].reverse()}]))

expect(getUserReferences(parts)).toHaveLength(1)
expect(visibleMessageText(parts)).toContain('修改')
expect(referenceModelText({type:'reference',kind:'command',id:'old',version:'0',label:'旧指令'})).toContain('重新选择')
})

test('内置说明按版本延迟读取，只有声明的参考资料可用',async()=>{
const skill=await loadSkill(skillId,version)

expect(skill.instructions).toContain('#')

for(const {path,title} of skill.resources){
const resource=await readSkillResource(skillId,path,version)

expect(resource.title).toBe(title)
expect(resource.content.length).toBeGreaterThan(10)
expect(getSkillToolLabel('read_skill_resource',{skillId,path})).toContain(title)
}

await expect(loadSkill(skillId,'old')).rejects.toThrow(/版本/)
await expect(loadSkill('unknown')).rejects.toThrow(/未找到/)

for(const path of ['/a','../x','b\\a','https://example.invalid','other.md'])await expect(readSkillResource(skillId,path)).rejects.toThrow()
})

test('显式激活上报状态，同轮读取去重，恢复历史不重复携带正文',async()=>{
const onActivity=vi.fn()
const runtime=createSkillRuntime({createId: () => 'activity', loaders:{loadSkill,readSkillResource}, signal:new AbortController().signal,onActivity})
const [activate,read]=runtime.tools
const {resources}=await loadSkill(skillId)
const args={skillId,version,path:resources[0].path}

await expect(read.execute(args)).rejects.toThrow(/先调用/)
expect(await runtime.loadExplicit([reference])).toContain(skillId+'@'+version)
expect(onActivity.mock.calls.map(([item])=>item.state)).toEqual(['loading','ready'])
expect(await activate.execute({skillId})).toMatchObject({alreadyLoaded:true})
await expect(activate.execute({skillId,version:'old'})).rejects.toThrow(/版本/)

const result=await read.execute(args)

expect(result).toHaveProperty('content')

const summary=summarizeSkillToolResult(read.name,result)

expect(summary).toMatchObject({historyOnly:true,skillId})
expect(summary).not.toHaveProperty('content')
expect(await read.execute(args)).toMatchObject({alreadyLoaded:true})
await expect(read.execute({...args,path:'x'})).rejects.toThrow(/清单/)
await expect(read.execute({...args,version:'old'})).rejects.toThrow(/版本/)
})

test('加载错误与中止都不会激活技能',async()=>{
const onActivity=vi.fn()
const controller=new AbortController()
const runtime=createSkillRuntime({createId: () => 'activity', loaders:{loadSkill,readSkillResource}, signal:controller.signal,onActivity})

await expect(runtime.loadExplicit([{...reference,version:'old'}])).rejects.toThrow(/版本/)
expect(onActivity).toHaveBeenLastCalledWith(expect.objectContaining({state:'error'}))
controller.abort()
await expect(runtime.loadExplicit([reference])).rejects.toMatchObject({name:'AbortError'})
})
