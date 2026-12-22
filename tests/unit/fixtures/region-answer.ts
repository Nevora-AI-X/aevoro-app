import { PHOTO_REGION_KEYS, SIGNS_BY_AREA, type PhotoRegion, type RegionObservationsAnswer, type RegionSign } from '@/lib/engines/regions'

type SignReply = { grade: '0' | '1' | '2' | '3' | '4' | 'unclear'; spread?: 'none' | 'single' | 'scattered' | 'widespread'; features?: string[] }
export type RegionOverrides = Partial<Record<PhotoRegion, { visibility?: 'full' | 'partial' | 'hidden'; signs?: Partial<Record<RegionSign, SignReply>> }>>

const signsOf = (r: PhotoRegion) => {
  const kind = r.replace(/_image_(left|right)$/, '')
  return SIGNS_BY_AREA[(kind === r ? kind : `right_${kind}`) as keyof typeof SIGNS_BY_AREA]
}

/** A complete region answer in the AI's format: every sign grade 0 unless overridden. */
export function regionAnswer(overrides: RegionOverrides = {}, extra: Partial<RegionObservationsAnswer> = {}): RegionObservationsAnswer {
  const regions = Object.fromEntries(
    PHOTO_REGION_KEYS.map((r) => {
      const o = overrides[r] ?? {}
      const signs = Object.fromEntries(
        signsOf(r).map((s) => {
          const v = o.signs?.[s] ?? { grade: '0' }
          const spread = v.spread ?? (v.grade === '0' || v.grade === 'unclear' ? 'none' : 'scattered')
          return [s, { grade: v.grade, spread, features: v.features ?? [] }]
        }),
      )
      return [r, { visibility: o.visibility ?? 'full', signs }]
    }),
  ) as RegionObservationsAnswer['regions']
  return { redness_judgeable: 'yes', regions, referrals: [], ...extra }
}

/** The same answer in the list format the model writes (RegionObservationsWire). */
export function toWire<T extends RegionObservationsAnswer>(a: T) {
  return {
    ...a,
    regions: Object.entries(a.regions).map(([region, r]) => ({
      region,
      visibility: r.visibility,
      signs: Object.entries(r.signs).map(([sign, s]) => ({ sign, ...s })),
    })),
  }
}
