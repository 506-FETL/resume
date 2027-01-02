import { useState } from 'react'
import { ArrowUpRight, ChevronRight, KeyRound } from 'lucide-react'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { Combobox } from '@/components/ui/combobox'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useReducedMotion } from '@/hooks/rendering/use-reduced-motion'
import { cn } from '@/lib/utils'
import type { AiConnection } from '@/modules/model/contracts/connections'
import { ProviderIcon } from '@/modules/model/flows/components/provider-icon'
import { providerOptions } from '@/modules/model/flows/components/provider-icon/const'

export function ConnectionFields({
  connection,
}: {
  connection?: AiConnection
}) {
  const initial = connection
    ? (providerOptions.find((item) => item.baseUrl === connection.base_url)
        ?.baseUrl ?? 'custom')
    : providerOptions[0].baseUrl

  const [selection, setSelection] = useState(initial)
  const provider = providerOptions.find((item) => item.baseUrl === selection)

  return (
    <>
      <div className='grid min-w-0 gap-2'>
        <Label htmlFor='ai-provider'>服务商</Label>
        <Select value={selection} onValueChange={setSelection}>
          <SelectTrigger id='ai-provider' className='w-full'>
            <SelectValue />
          </SelectTrigger>
          <SelectContent position='popper' align='start' sideOffset={4}>
            {providerOptions.map((item) => (
              <SelectItem
                key={item.baseUrl}
                value={item.baseUrl}
                className='py-2'
              >
                <ProviderIcon baseUrl={item.baseUrl} />
                {item.name}
              </SelectItem>
            ))}
            <SelectItem value='custom' className='py-2'>
              <ProviderIcon baseUrl='' />
              OpenAI 兼容服务
            </SelectItem>
          </SelectContent>
        </Select>
      </div>
      <ModelFields
        key={selection}
        provider={provider}
        connection={selection === initial ? connection : undefined}
      />
    </>
  )
}

// 直连助手需要 Chat Completions 工具调用，快速任务只需要结构化文本。
const suggestedModels: Record<string, string[]> = {
  OpenAI: ['gpt-5.6-sol', 'gpt-5.6-terra'],
  OpenRouter: [
    'openai/gpt-6.3-astra',
    'openai/gpt-6.2-sol',
    'openai/gpt-6-luna',
    'anthropic/claude-sonnet-5.6',
    'anthropic/claude-opus-5.6',
    'google/gemini-4-neon',
    'deepseek/deepseek-v4.1-flash',
    'deepseek/deepseek-v4-pro',
  ],
}

function ModelInput({
  id,
  value,
  onChange,
  options,
}: {
  id: 'ai-model' | 'ai-fast'
  value: string
  onChange: (value: string) => void
  options: string[]
}) {
  const [typing, setTyping] = useState(false)
  const reduced = useReducedMotion()
  const query = typing ? value.trim().toLowerCase() : ''

  const matches = options.filter((option) =>
    option.toLowerCase().includes(query),
  )

  const shown = matches.length ? matches : [value.trim()]

  return (
    <Combobox
      input={{
        id,
        value,
        name: id === 'ai-model' ? 'model' : undefined,
        required: id === 'ai-model',
        maxLength: 160,
        spellCheck: false,
        autoCapitalize: 'none',
        onChange: (event) => {
          setTyping(true)
          onChange(event.target.value)
        },
      }}
      onOpenChange={(open) => {
        // 在下次展开时重置筛选，避免退出中的列表变高，挡住保存按钮。
        if (open) setTyping(false)
      }}
      contentStyle={reduced ? { animationDuration: '0s' } : undefined}
      items={shown.map((option) => ({
        value: option,
        label: <span className='min-w-0 wrap-anywhere'>{option}</span>,
        selected: value === option,
        onSelect: () => onChange(option),
      }))}
    />
  )
}

function ModelFields({
  provider,
  connection,
}: {
  provider?: (typeof providerOptions)[number]
  connection?: AiConnection
}) {
  const [base, setBase] = useState(
    provider?.baseUrl ?? connection?.base_url ?? '',
  )

  const [name, setName] = useState(connection?.name ?? provider?.name ?? '')

  const [model, setModel] = useState(connection?.model ?? provider?.model ?? '')

  const [fast, setFast] = useState(
    connection?.fast_model ?? provider?.fastModel ?? '',
  )

  const [expanded, setExpanded] = useState(!provider)
  const reduced = useReducedMotion()
  const same = connection?.base_url === base.replace(/\/+$/, '')

  const options = Array.from(
    new Set(
      [
        provider?.model,
        provider?.fastModel,
        ...(provider
          ? (suggestedModels[provider.name] ?? [])
          : providerOptions.flatMap((item) => [item.model, item.fastModel])),
        connection?.model,
      ].filter((id): id is string => !!id),
    ),
  )

  const fastOptions = Array.from(
    new Set([
      ...options,
      ...(provider?.name === 'OpenAI'
        ? ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6.1-terra']
        : []),
      ...(connection?.fast_model ? [connection.fast_model] : []),
    ]),
  )

  return (
    <>
      {provider ? (
        <input type='hidden' name='base_url' value={base} />
      ) : (
        <div className='grid min-w-0 gap-2'>
          <Label htmlFor='ai-url'>服务地址</Label>
          <Input
            id='ai-url'
            name='base_url'
            type='url'
            required
            placeholder='https://api.example.com/v1'
            value={base}
            onChange={(event) => setBase(event.target.value)}
          />
        </div>
      )}
      <div className='grid min-w-0 gap-2'>
        <div className='flex flex-wrap items-center justify-between gap-x-2 gap-y-1'>
          <Label htmlFor='ai-key'>API Key</Label>
          {provider?.brand && (
            <a
              className='inline-flex min-h-8 items-center gap-0.5 rounded-sm text-[13px] text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-ring'
              href={provider.brand.keys}
              target='_blank'
              rel='noreferrer'
            >
              获取密钥
              <ArrowUpRight aria-hidden className='size-3.5' />
            </a>
          )}
        </div>
        <InputGroup>
          <InputGroupAddon>
            <KeyRound aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            key={base}
            id='ai-key'
            type='password'
            name='apiKey'
            autoComplete='new-password'
            placeholder={same ? '留空保留原密钥' : undefined}
            required={!same}
            maxLength={2048}
          />
        </InputGroup>
      </div>
      <div className='grid min-w-0 gap-2'>
        <Label htmlFor='ai-model'>模型 ID</Label>
        <ModelInput
          id='ai-model'
          value={model}
          onChange={setModel}
          options={options}
        />
      </div>
      <input
        type='hidden'
        name='name'
        value={name.trim() || provider?.name || ''}
      />
      <input type='hidden' name='fast_model' value={fast} />
      <Collapsible
        open={expanded}
        onOpenChange={setExpanded}
        className='min-w-0 border-t'
      >
        {provider && (
          <CollapsibleTrigger className='group flex w-full items-center gap-2 rounded-sm pt-4 pb-1 text-left text-sm text-muted-foreground hover:text-foreground focus-visible:outline-ring'>
            <ChevronRight
              aria-hidden
              className={cn(
                'size-4 group-data-[state=open]:rotate-90',
                !reduced &&
                  'transition-transform duration-(--ui-motion-base) ease-(--ui-motion-enter-ease)',
              )}
            />
            连接名称和快速模型
          </CollapsibleTrigger>
        )}
        <CollapsibleContent
          inert={!expanded}
          className={reduced ? 'animate-none!' : undefined}
        >
          <div className='grid min-w-0 gap-4 px-1 pt-4 pb-1'>
            <div className='grid min-w-0 gap-2'>
              <Label htmlFor='ai-name'>连接名称</Label>
              <Input
                id='ai-name'
                maxLength={60}
                required={!provider}
                placeholder={provider?.name}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className='grid min-w-0 gap-2'>
              <Label htmlFor='ai-fast'>快速模型 ID（可选）</Label>
              <ModelInput
                id='ai-fast'
                value={fast}
                onChange={setFast}
                options={fastOptions}
              />
            </div>
          </div>
        </CollapsibleContent>
      </Collapsible>
    </>
  )
}
