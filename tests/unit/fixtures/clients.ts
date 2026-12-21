import type { PhotoConditions, RegionFinding } from '@/lib/engines/regions'
import { SIGNS_BY_AREA } from '@/lib/engines/regions'
import { DERM_AREAS, type DermArea } from '@/lib/face-areas'

type Set_ = Partial<Record<DermArea, Partial<Record<string, [number | null, RegionFinding['spread']?, string[]?, RegionFinding['confidence']?]>>>>

/** Findings for every region and sign: grade 0 unless set. */
export function findings(set: Set_, visibility: Partial<Record<DermArea, RegionFinding['visibility']>> = {}): RegionFinding[] {
  return DERM_AREAS.flatMap((area) =>
    SIGNS_BY_AREA[area].map((concern) => {
      const v = set[area]?.[concern]
      const grade = v ? v[0] : 0
      return {
        area,
        concern,
        grade,
        spread: grade ? (v?.[1] ?? 'scattered') : 'none',
        features: grade ? (v?.[2] ?? []) : [],
        visibility: visibility[area] ?? 'full',
        confidence: grade === null ? 'low' : (v?.[3] ?? 'high'),
      }
    }),
  )
}

export const clearPhoto: PhotoConditions = { lighting: 'even', makeup: 'none_seen', filter_or_retouching: 'none_seen', focus: 'sharp' }

/** Oily T-zone with visible pores and chin breakouts. */
export const oilyClient = findings({
  forehead: { oiliness: [3, 'widespread', ['shine']] },
  nose: { oiliness: [4, 'widespread', ['heavy_shine']], pores: [3, 'widespread', ['with_blackheads']] },
  chin: { breakouts: [2, 'scattered', ['closed_bumps']], oiliness: [2] },
  right_cheek: { pores: [2, 'scattered', ['clustered']] },
  left_cheek: { pores: [2, 'scattered', ['clustered']] },
})

/** Pigment on the cheeks (more on the right) and lines at the eyes and forehead. */
export const sunClient = findings({
  right_cheek: { spots_pigmentation: [3, 'widespread', ['larger_patches']] },
  left_cheek: { spots_pigmentation: [1, 'single'] },
  forehead: { lines: [2, 'scattered', ['horizontal']], spots_pigmentation: [2, 'scattered', ['small_spots']] },
  right_temple: { lines: [2, 'scattered', ['fanning']] },
  left_temple: { lines: [2, 'scattered', ['fanning']] },
  glabella: { lines: [2, 'single', ['vertical']] },
})

/** Redness with flaking on one cheek, and a mark flagged for a medical check. */
export const reactiveClient = findings({
  right_cheek: { redness: [3, 'widespread', ['diffuse']], flaking: [2, 'scattered', ['dry_looking_patches']] },
  nose: { redness: [2, 'scattered', ['fine_visible_vessels']] },
  left_under_eye: { dark_circles: [null] },
})
