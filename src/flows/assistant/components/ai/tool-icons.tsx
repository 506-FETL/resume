import type { LucideIcon } from 'lucide-react'
import {
  AlarmClock,
  Bell,
  Brain,
  Code,
  FileText,
  Image,
  Info,
  Link,
  ListChecks,
  PackageOpen,
  SquareArrowOutUpRight,
  SquareTerminal,
  Target,
  Wrench,
} from 'lucide-react'

export interface IconProps {
  size?: number
  width?: number
  height?: number
  strokeWidth?: number
  className?: string
  color?: string
}

// Category-specific icons with colors
export interface IconConfig {
  icon: LucideIcon | string
  bgColor: string
  bgColorLight?: string // Light mode background
  iconColor: string
}

/**
 * Normalize a category/integration name for icon lookup
 */
function normalizeCategoryName(name: string): string {
  if (!name) return 'general'

  return name
    .toLowerCase()
    .trim()
    .replace(/[\s-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '')
}

// Alias mapping for backwards compatibility
const iconAliases: Record<string, string> = {
  calendar: 'google_calendar',
  // 求职助手快捷指令的中文分类 → 内置图标分类
  经历: 'documents',
  匹配: 'goal_tracking',
  简历: 'creative',
}

// Tool category icon configs - matches gaia repo pattern
const iconConfigs: Record<string, IconConfig> = {
  // Integration icons (use images)
  gmail: {
    icon: '/images/icons/gmail.svg',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  google_calendar: {
    icon: '/images/icons/googlecalendar.webp',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  github: {
    icon: '/images/icons/github.png',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  linear: {
    icon: '/images/icons/linear.svg',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  slack: {
    icon: '/images/icons/slack.svg',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  google_docs: {
    icon: '/images/icons/google_docs.webp',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  googlesheets: {
    icon: '/images/icons/googlesheets.webp',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  search: {
    icon: '/images/icons/google.svg',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  weather: {
    icon: '/images/icons/weather.webp',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  notion: {
    icon: '/images/icons/notion.webp',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  twitter: {
    icon: '/images/icons/twitter.webp',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  linkedin: {
    icon: '/images/icons/linkedin.svg',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  reddit: {
    icon: '/images/icons/reddit.svg',
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },
  figma: {
    icon: '/images/icons/figma.svg',
    bgColor: 'bg-zinc-800',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-white',
  },

  // Category icons
  todos: {
    icon: ListChecks,
    bgColor: 'bg-emerald-500/20 backdrop-blur',
    bgColorLight: 'bg-emerald-500/20',
    iconColor: 'text-emerald-400',
  },
  reminders: {
    icon: AlarmClock,
    bgColor: 'bg-sky-500/20 backdrop-blur',
    bgColorLight: 'bg-sky-500/20',
    iconColor: 'text-blue-400',
  },
  documents: {
    icon: FileText,
    bgColor: 'bg-orange-500/20 backdrop-blur',
    bgColorLight: 'bg-orange-500/20',
    iconColor: 'text-orange-400',
  },
  development: {
    icon: Code,
    bgColor: 'bg-sky-500/20 backdrop-blur',
    bgColorLight: 'bg-sky-500/20',
    iconColor: 'text-cyan-400',
  },
  memory: {
    icon: Brain,
    bgColor: 'bg-indigo-500/20 backdrop-blur',
    bgColorLight: 'bg-indigo-500/20',
    iconColor: 'text-indigo-400',
  },
  creative: {
    icon: Image,
    bgColor: 'bg-pink-500/20 backdrop-blur',
    bgColorLight: 'bg-pink-500/20',
    iconColor: 'text-pink-400',
  },
  goal_tracking: {
    icon: Target,
    bgColor: 'bg-emerald-500/20 backdrop-blur',
    bgColorLight: 'bg-emerald-500/20',
    iconColor: 'text-emerald-400',
  },
  notifications: {
    icon: Bell,
    bgColor: 'bg-yellow-500/20 backdrop-blur',
    bgColorLight: 'bg-yellow-500/20',
    iconColor: 'text-yellow-400',
  },
  support: {
    icon: Info,
    bgColor: 'bg-sky-500/20 backdrop-blur',
    bgColorLight: 'bg-sky-500/20',
    iconColor: 'text-blue-400',
  },
  general: {
    icon: Info,
    bgColor: 'bg-gray-500/20 backdrop-blur',
    bgColorLight: 'bg-gray-500/20',
    iconColor: 'text-gray-400',
  },
  integrations: {
    icon: Link,
    bgColor: 'bg-zinc-700',
    bgColorLight: 'bg-zinc-200',
    iconColor: 'text-zinc-200',
  },

  // Agent tool call categories
  handoff: {
    icon: SquareArrowOutUpRight,
    bgColor: 'bg-sky-500/20 backdrop-blur',
    bgColorLight: 'bg-sky-500/20',
    iconColor: 'text-sky-400',
  },
  retrieve_tools: {
    icon: PackageOpen,
    bgColor: 'bg-indigo-500/20 backdrop-blur',
    bgColorLight: 'bg-indigo-500/20',
    iconColor: 'text-indigo-400',
  },
  executor: {
    icon: SquareTerminal,
    bgColor: 'bg-teal-500/20 backdrop-blur',
    bgColorLight: 'bg-teal-500/20',
    iconColor: 'text-teal-400',
  },
  unknown: {
    icon: Wrench,
    bgColor: 'bg-zinc-500/20 backdrop-blur',
    bgColorLight: 'bg-zinc-500/20',
    iconColor: 'text-zinc-400',
  },
}

/**
 * Get icon for a tool category with optional URL-based icon fallback.
 * Supports built-in categories and custom integration icons via iconUrl.
 */
export function getToolCategoryIcon(
  category: string,
  iconProps: Partial<IconProps> & { showBackground?: boolean } = {},
  iconUrl?: string | null,
) {
  const { showBackground = true, ...restProps } = iconProps

  const defaultProps = {
    size: restProps.size || 16,
    width: restProps.width || 20,
    height: restProps.height || 20,
    strokeWidth: restProps.strokeWidth || 2,
    className: restProps.className,
  }

  // Normalize
  const normalizedCategory = normalizeCategoryName(category)

  // Resolve aliases
  const aliasedCategory =
    iconAliases[normalizedCategory] ||
    iconAliases[category] ||
    normalizedCategory

  const finalCategory = normalizeCategoryName(aliasedCategory)

  let config = iconConfigs[finalCategory]

  // Fallback search
  if (!config) {
    const normalizedConfigs = Object.entries(iconConfigs)

    const matchingConfig = normalizedConfigs.find(
      ([key]) => normalizeCategoryName(key) === finalCategory,
    )

    if (matchingConfig) {
      config = matchingConfig[1]
    }
  }

  // If no predefined config found, try iconUrl fallback for custom integrations
  if (!config) {
    if (iconUrl) {
      const iconElement = (
        <img
          alt={`${category} Icon`}
          width={defaultProps.width}
          height={defaultProps.height}
          className={`${restProps.className || ''} aspect-square object-contain`}
          src={iconUrl}
        />
      )

      return showBackground ? (
        <div className='rounded-lg p-1 bg-zinc-700 dark:bg-zinc-700'>
          {iconElement}
        </div>
      ) : (
        iconElement
      )
    }

    return null
  }

  // Render image or component icon
  const Icon = config.icon

  const iconElement =
    typeof Icon === 'string' ? (
      <img
        alt={`${category} Icon`}
        width={defaultProps.width}
        height={defaultProps.height}
        className={`${restProps.className || ''} aspect-square object-contain`}
        src={Icon}
      />
    ) : (
      <Icon
        strokeWidth={defaultProps.strokeWidth}
        color={restProps.color}
        size={defaultProps.size}
        className={restProps.className || config.iconColor}
      />
    )

  // Return with or without background based on showBackground prop
  // Using dark: prefix for proper light/dark mode support
  return showBackground ? (
    <div
      className={`rounded-lg p-1 ${config.bgColorLight || config.bgColor} dark:${config.bgColor}`}
    >
      {iconElement}
    </div>
  ) : (
    iconElement
  )
}

// Format tool names from snake_case to Title Case
export function formatToolName(name: string): string {
  return name
    .split('_')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
}
