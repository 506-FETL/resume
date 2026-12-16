import type { ChartConfig } from '@/components/ui/chart'
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart'
import { cn } from '@/lib/utils'
import { Area, AreaChart, CartesianGrid, XAxis, YAxis } from 'recharts'
import type { AtsTrendPoint } from '../../../insights'
import { CHART_HEIGHT, NUMERIC_AXIS_CHART_MARGIN } from '../const'

const trendConfig = {
  score: { label: 'ATS 分', color: 'var(--foreground)' },
} satisfies ChartConfig

export default function AtsTrendChart({ trend }: { trend: AtsTrendPoint[] }) {
  return (
    <ChartContainer config={trendConfig} className={cn(CHART_HEIGHT, 'w-full')}>
      <AreaChart
        accessibilityLayer
        data={trend}
        margin={NUMERIC_AXIS_CHART_MARGIN}
      >
        <defs>
          <linearGradient id='ats-trend-fill' x1='0' y1='0' x2='0' y2='1'>
            <stop
              offset='5%'
              stopColor='var(--foreground)'
              stopOpacity={0.17}
            />
            <stop
              offset='95%'
              stopColor='var(--foreground)'
              stopOpacity={0.02}
            />
          </linearGradient>
        </defs>
        <CartesianGrid
          vertical={false}
          stroke='var(--border)'
          strokeDasharray='3 3'
        />
        <XAxis
          dataKey='index'
          type='number'
          domain={['dataMin', 'dataMax']}
          ticks={trend.map((point) => point.index)}
          minTickGap={6}
          tickMargin={8}
          height={24}
          tickFormatter={(value: number) => trend[value]?.label ?? ''}
          tickLine={false}
          axisLine={false}
          tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
        />
        <YAxis
          domain={[0, 100]}
          tickLine={false}
          axisLine={false}
          width={28}
          tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              labelFormatter={(_, payload) =>
                payload?.[0]?.payload?.fullLabel ?? ''
              }
            />
          }
        />
        <Area
          isAnimationActive={false}
          dataKey='score'
          type='monotone'
          stroke='var(--foreground)'
          strokeWidth={2}
          fill='url(#ats-trend-fill)'
          // 常驻数据点：每次检测都有一个圆点，hover 时放大，避免只有折线看不出「几次检测」
          dot={{
            r: 4,
            fill: 'var(--background)',
            stroke: 'var(--foreground)',
            strokeWidth: 2,
          }}
          activeDot={{
            r: 5,
            fill: 'var(--foreground)',
            stroke: 'var(--background)',
            strokeWidth: 2,
          }}
        />
      </AreaChart>
    </ChartContainer>
  )
}
