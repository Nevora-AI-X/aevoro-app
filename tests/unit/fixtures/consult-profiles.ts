import type { ConsultInput } from '@/lib/report/consult'
import type { MetricKey, Reading } from '@/lib/metrics'
import { findings } from './clients'

type L = 'few' | 'some' | 'more'
const whole = (m: Partial<Record<MetricKey, L>>) =>
  Object.entries(m).map(([key, level]) => ({ key: key as MetricKey, reading: { level } as Reading }))

/** Five skin profiles from the brief, as an AI scan would store them (levels plus region grades). */
export const PROFILES: Record<string, { title: string; input: ConsultInput }> = {
  healthy: {
    title: 'Mostly healthy skin with minor concerns',
    input: {
      metrics: whole({ lines: 'few', pores: 'some', texture: 'few', breakouts: 'few', redness: 'few', spots_pigmentation: 'few', radiance: 'few', evenness: 'few', oiliness: 'some', dark_circles: 'few' }),
      zoneMetrics: [],
      findings: findings({ nose: { pores: [2, 'scattered'], oiliness: [2, 'scattered', ['shine']] }, forehead: { oiliness: [1, 'single'] } }),
      mainConcerns: ['pores'],
      selfSkinType: 'normal',
    },
  },
  oily: {
    title: 'Oily skin with visible pores',
    input: {
      metrics: whole({ lines: 'few', pores: 'more', texture: 'some', breakouts: 'some', redness: 'few', spots_pigmentation: 'few', radiance: 'few', evenness: 'few', oiliness: 'more', dark_circles: 'few' }),
      zoneMetrics: [],
      findings: findings({
        forehead: { oiliness: [3, 'widespread', ['shine']], texture: [2, 'scattered', ['small_bumps']] },
        nose: { oiliness: [4, 'widespread', ['heavy_shine']], pores: [3, 'widespread', ['with_blackheads']] },
        right_cheek: { pores: [3, 'widespread', ['clustered']] },
        left_cheek: { pores: [3, 'widespread', ['clustered']] },
        chin: { breakouts: [2, 'scattered', ['closed_bumps']], oiliness: [3, 'widespread'] },
      }),
      mainConcerns: ['oiliness', 'pores'],
      selfSkinType: 'oily',
    },
  },
  pigment: {
    title: 'Uneven pigmentation',
    input: {
      metrics: whole({ lines: 'some', pores: 'few', texture: 'few', breakouts: 'few', redness: 'few', spots_pigmentation: 'more', radiance: 'some', evenness: 'more', oiliness: 'few', dark_circles: 'some' }),
      zoneMetrics: [],
      findings: findings({
        right_cheek: { spots_pigmentation: [3, 'widespread', ['larger_patches']], evenness: [3, 'widespread', ['darker_than_surrounding']] },
        left_cheek: { spots_pigmentation: [2, 'scattered', ['small_spots']], evenness: [2, 'scattered'] },
        forehead: { spots_pigmentation: [2, 'scattered', ['small_spots']], lines: [2, 'scattered', ['horizontal']] },
        right_under_eye: { dark_circles: [2, 'widespread', ['brownish']] },
        left_under_eye: { dark_circles: [2, 'widespread', ['brownish']] },
      }),
      mainConcerns: ['pigmentation', 'uneven_tone'],
      selfSkinType: 'combination',
    },
  },
  mature: {
    title: 'Mature skin with visible fine lines',
    input: {
      metrics: whole({ lines: 'more', pores: 'some', texture: 'some', breakouts: 'few', redness: 'few', spots_pigmentation: 'some', radiance: 'some', evenness: 'some', oiliness: 'few', dark_circles: 'some' }),
      zoneMetrics: [],
      findings: findings({
        forehead: { lines: [3, 'widespread', ['horizontal', 'deeper_set']] },
        glabella: { lines: [3, 'single', ['vertical']] },
        right_temple: { lines: [3, 'scattered', ['fanning']], spots_pigmentation: [2, 'scattered', ['small_spots']] },
        left_temple: { lines: [3, 'scattered', ['fanning']] },
        right_under_eye: { lines: [2, 'scattered', ['fine']], dark_circles: [2, 'scattered', ['shadow_from_hollow']], eye_bags: [2, 'scattered', ['lower_lid_fold']] },
        left_under_eye: { lines: [2, 'scattered', ['fine']], dark_circles: [2, 'scattered', ['shadow_from_hollow']] },
        perioral: { lines: [2, 'scattered'] },
        right_cheek: { texture: [2, 'scattered', ['rough_looking']], pores: [2, 'scattered'] },
        left_cheek: { texture: [2, 'scattered', ['rough_looking']] },
      }),
      mainConcerns: ['lines'],
      selfSkinType: 'dry',
    },
  },
  sensitive: {
    title: 'Sensitive-looking skin with visible redness',
    input: {
      metrics: whole({ lines: 'few', pores: 'few', texture: 'some', breakouts: 'few', redness: 'more', spots_pigmentation: 'few', radiance: 'some', evenness: 'some', oiliness: 'few', dark_circles: 'few' }),
      zoneMetrics: [],
      findings: findings({
        right_cheek: { redness: [3, 'widespread', ['diffuse']], texture: [2, 'scattered', []], flaking: [2, 'scattered', ['dry_looking_patches']] },
        left_cheek: { redness: [3, 'widespread', ['diffuse']] },
        nose: { redness: [2, 'scattered', ['fine_visible_vessels']] },
        chin: { redness: [2, 'scattered', ['patchy']] },
      }),
      mainConcerns: ['redness', 'breakouts'],
      selfSkinType: 'sensitive',
      photoNotes: ['The light was slightly warm.'],
    },
  },
}
