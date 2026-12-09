import React from 'react'
import { Slider } from 'radix-ui'
import { Trans, useTranslation } from 'react-i18next'
import { cn } from '@renderer/lib/utils'
import { InlineLink } from '@renderer/components/settings/ui'

// minutes; 0 is "manually"
const presets = [30, 60, 180, 360, 720, 1440, 4320, 10080]
// stops that get a label under the track
const labelled = new Set([0, 60, 720, 10080])

const THUMB = 16
// Radix keeps the thumb inside the track, so the thumb centre at p% is shifted by up to half its size
const stopLeft = (p: number): string => `calc(${p}% + ${THUMB / 2 - (THUMB * p) / 100}px)`

type T = ReturnType<typeof useTranslation>['t']

// "Каждые 6 часов", "Раз в сутки": the value read as a phrase
export function intervalPhrase(t: T, m: number): string {
  if (m <= 0) return t('profile.interval.manual')
  if (m === 1440) return t('profile.interval.daily')
  if (m === 10080) return t('profile.interval.weekly')
  if (m % 1440 === 0) return t('profile.interval.everyDays', { count: m / 1440 })
  if (m === 60) return t('profile.interval.everyHour')
  if (m % 60 === 0) return t('profile.interval.everyHours', { count: m / 60 })
  if (m < 60) return t('profile.interval.everyMinutes', { count: m })
  return t('profile.interval.everyHoursMinutes', { hours: Math.floor(m / 60), minutes: m % 60 })
}

// "6 ч", "Неделя": the same value as a label under the track
function intervalShort(t: T, m: number): string {
  if (m <= 0) return t('profile.interval.manual')
  if (m === 1440) return t('profile.interval.day')
  if (m === 10080) return t('profile.interval.week')
  if (m % 1440 === 0) return t('profile.dayShort', { count: m / 1440 })
  if (m % 60 === 0) return t('profile.hourShort', { count: m / 60 })
  if (m < 60) return t('profile.minuteShort', { count: m })
  return t('profile.interval.hoursMinutesShort', { hours: Math.floor(m / 60), minutes: m % 60 })
}

const lowerFirst = (s: string): string => s.charAt(0).toLocaleLowerCase() + s.slice(1)

interface Props {
  // minutes, 0 for manual updates
  value: number
  onChange: (minutes: number) => void
  // the interval the subscription asks for, if it sends one
  providerInterval?: number
  // a value that is no preset (set by an older version) stays as one more stop
  extra?: number
  // the provider does not let the user change the interval
  locked?: boolean
}

const UpdateIntervalSlider: React.FC<Props> = ({
  value,
  onChange,
  providerInterval,
  extra,
  locked
}) => {
  const { t } = useTranslation()
  const stops = [
    0,
    ...[...new Set([...presets, providerInterval ?? 0, extra ?? 0, value])]
      .filter((m) => m > 0)
      .sort((a, b) => a - b)
  ]
  const last = stops.length - 1
  const index = Math.max(0, stops.indexOf(value))
  const atProvider = !!providerInterval && value === providerInterval
  const providerPhrase = providerInterval ? lowerFirst(intervalPhrase(t, providerInterval)) : ''

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between gap-3 px-1">
        <span id="update-interval-label" className="text-[13px] font-medium text-muted-foreground">
          {t('profile.updateLabel')}
        </span>
        <span className="text-sm font-medium" aria-hidden>
          {intervalPhrase(t, value)}
        </span>
      </div>
      <div className="flex flex-col gap-2.5 px-1 pt-1">
        <Slider.Root
          value={[index]}
          min={0}
          max={last}
          step={1}
          onValueChange={([i]) => onChange(stops[i])}
          disabled={locked}
          aria-labelledby="update-interval-label"
          className="relative flex h-5 w-full touch-none items-center select-none data-disabled:opacity-50"
        >
          <Slider.Track className="relative h-1.5 grow overflow-hidden rounded-full bg-foreground/10">
            <Slider.Range className="absolute h-full bg-gradient-to-r from-gradient-start-power-on to-gradient-end-power-on" />
          </Slider.Track>
          {stops.map((m, i) =>
            i > index ? (
              <span
                key={m}
                aria-hidden
                className="pointer-events-none absolute top-1/2 size-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/30"
                style={{ left: stopLeft((i / last) * 100) }}
              />
            ) : null
          )}
          <Slider.Thumb
            aria-labelledby="update-interval-label"
            aria-valuetext={intervalPhrase(t, value)}
            className="z-10 block size-4 cursor-grab rounded-full border border-stroke-power-on bg-white shadow-md outline-none transition-transform focus-visible:ring-4 focus-visible:ring-ring/40 active:cursor-grabbing active:scale-110 data-disabled:cursor-default data-disabled:active:scale-100"
          />
        </Slider.Root>
        <div aria-hidden className="relative h-4 text-[11px] text-muted-foreground">
          {stops.map((m, i) => {
            if (!labelled.has(m)) return null
            return (
              <span
                key={m}
                className={cn(
                  'absolute top-0 whitespace-nowrap',
                  i === 0 ? 'left-0' : i === last ? 'right-0' : '-translate-x-1/2',
                  m === value && 'text-foreground'
                )}
                style={i > 0 && i < last ? { left: stopLeft((i / last) * 100) } : undefined}
              >
                {intervalShort(t, m)}
              </span>
            )
          })}
        </div>
      </div>
      {!!providerInterval && (
        <p className="px-1 pt-0.5 text-[13px] text-muted-foreground">
          {locked ? (
            t('profile.providerLocksInterval')
          ) : atProvider ? (
            t('profile.providerSuggests', { interval: providerPhrase })
          ) : (
            <Trans
              i18nKey="profile.providerSuggestsRestore"
              values={{ interval: providerPhrase }}
              components={{ goto: <InlineLink onClick={() => onChange(providerInterval)} /> }}
            />
          )}
        </p>
      )}
    </div>
  )
}

export default UpdateIntervalSlider
