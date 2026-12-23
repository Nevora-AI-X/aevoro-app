import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { AREA_GEOMETRY, areasFrom } from '@/lib/face-areas'
import { admin, completeAssessment, latestProfile, newStaff, registeredCustomer, startAssessment, EVERYTHING } from './helpers'

const NOTICE = '2026-12-test'
const canon = JSON.parse(readFileSync(new URL('../unit/fixtures/canonical-face.json', import.meta.url), 'utf8'))
const shapes = areasFrom(canon, 800, 800)

async function linkedCustomer(label: string) {
  const c = await registeredCustomer(label)
  const { error } = await c.client.rpc('link_clinic', { p_code: 'demo01', p_notice_version: NOTICE, p_categories: EVERYTHING })
  expect(error).toBeNull()
  return c
}

/** An approved reference the catalogue and knowledge tests can cite. */
async function reference(key = `ref_${crypto.randomUUID().slice(0, 8)}`) {
  const { data, error } = await admin
    .from('knowledge_references')
    .insert({
      ref_key: key,
      source: 'dermnet',
      title: 'Test reference',
      citation: 'Test citation',
      url: 'https://example.org/ref',
      evidence_level: 'reference_text',
      accessed_on: '2026-12-21',
    })
    .select()
    .single()
  expect(error).toBeNull()
  return data!
}

describe('DERM IQ face areas are stored with each new assessment', () => {
  it('copies the twelve regions from the photo checks, and they can never change', async () => {
    const c = await registeredCustomer('areas')
    const profile = await latestProfile(c.id)
    const { data: a, error } = await admin
      .from('skin_assessments')
      .insert({
        customer_id: c.id,
        profile_id: profile.id,
        age_at_assessment: profile.age_years,
        provider: 'demo',
        provider_model_version: 'demo-engine-1',
        is_demo: true,
        capture_quality: { passed: true, areas: { geometry: AREA_GEOMETRY, shapes } },
      })
      .select()
      .single()
    expect(error).toBeNull()

    const { data: rows } = await c.client.from('face_areas').select('area, geometry, outline').eq('assessment_id', a!.id)
    expect(rows!.map((r) => r.area).sort()).toEqual(Object.keys(shapes).sort())
    expect(rows!.every((r) => r.geometry === AREA_GEOMETRY)).toBe(true)
    expect(rows).toHaveLength(12)
    expect(rows!.find((r) => r.area === 'jawline')!.outline).toHaveLength(2)

    const edit = await admin.from('face_areas').update({ geometry: 'landmarks-v9' }).eq('assessment_id', a!.id)
    expect(edit.error?.message).toMatch(/permanent/)
    const remove = await admin.from('face_areas').delete().eq('assessment_id', a!.id)
    expect(remove.error?.message).toMatch(/deletion request/)

    // Other customers see nothing.
    const other = await registeredCustomer('areas-other')
    const { data: none } = await other.client.from('face_areas').select('id').eq('assessment_id', a!.id)
    expect(none).toEqual([])
  })

  it('leaves assessments without areas (all older ones) exactly as they were', async () => {
    const c = await registeredCustomer('areas-old')
    const a = await startAssessment(c.id)
    await completeAssessment(a.id)
    const { data } = await admin.from('face_areas').select('id').eq('assessment_id', a.id)
    expect(data).toEqual([])
  })

  it('area findings are permanent, use the fixed grade scale, and are private to the customer', async () => {
    const c = await registeredCustomer('findings')
    const a = await startAssessment(c.id)
    const row = { assessment_id: a.id, customer_id: c.id, area: 'forehead', concern: 'fine_lines', confidence: 'medium', is_demo: true, engine: 'demo', engine_version: 'demo-1' }
    expect((await admin.from('area_findings').insert({ ...row, grade: 5 })).error).not.toBeNull()
    expect((await admin.from('area_findings').insert({ ...row, area: 'temple', grade: 2 })).error).not.toBeNull()
    expect((await admin.from('area_findings').insert({ ...row, grade: null })).error).not.toBeNull()
    expect((await admin.from('area_findings').insert({ ...row, grade: 2 })).error).toBeNull()
    expect((await admin.from('area_findings').update({ grade: 1 }).eq('assessment_id', a.id)).error?.message).toMatch(/permanent/)
    // Customers can't write findings themselves.
    expect((await c.client.from('area_findings').insert({ ...row, concern: 'redness', grade: 1 })).error).not.toBeNull()
    const { data } = await c.client.from('area_findings').select('grade').eq('assessment_id', a.id)
    expect(data).toEqual([{ grade: 2 }])
    // A sign that isn't visible has no spread.
    expect((await admin.from('area_findings').insert({ ...row, concern: 'pores', grade: 0, spread: 'scattered' })).error).not.toBeNull()
  })

  it('copies region findings and referral flags from the engine result, skipping anything off-scale', async () => {
    const c = await registeredCustomer('region-findings')
    const profile = await latestProfile(c.id)
    const f = (area: string, concern: string, grade: number | null, extra: Record<string, unknown> = {}) => ({
      area, concern, grade, spread: grade ? 'scattered' : 'none', features: grade ? ['diffuse'] : [], visibility: 'full', confidence: grade === null ? 'low' : 'high', ...extra,
    })
    const { data: a } = await admin
      .from('skin_assessments')
      .insert({ customer_id: c.id, profile_id: profile.id, age_at_assessment: profile.age_years, provider: 'claude', provider_model_version: 'claude-haiku-5-5', is_demo: false })
      .select()
      .single()
    const { error } = await admin
      .from('skin_assessments')
      .update({
        status: 'completed',
        provider_result: {
          region_findings: [
            f('right_cheek', 'redness', 3),
            f('left_temple', 'lines', 2, { features: ['fanning'] }),
            f('jawline', 'breakouts', 0),
            f('left_under_eye', 'dark_circles', null),
            // Skipped: grade off the scale, unknown region, spread on an unseen sign, unclear but sure.
            f('nose', 'pores', 7),
            f('ear', 'redness', 2),
            f('chin', 'texture', 0, { spread: 'widespread' }),
            f('forehead', 'lines', null, { confidence: 'high' }),
          ],
          referrals: [{ area: 'left_cheek', reason: 'mark_unlike_others' }, { area: 'nose', reason: 'melanoma' }],
        },
      })
      .eq('id', a!.id)
    expect(error).toBeNull()

    const { data: rows } = await c.client.from('area_findings').select('area, concern, grade, spread, features, visibility, confidence, is_demo, engine').eq('assessment_id', a!.id).order('area')
    expect(rows!.map((r) => `${r.area}:${r.concern}:${r.grade}`)).toEqual(['jawline:breakouts:0', 'left_temple:lines:2', 'left_under_eye:dark_circles:null', 'right_cheek:redness:3'])
    expect(rows!.find((r) => r.area === 'right_cheek')).toMatchObject({ spread: 'scattered', features: ['diffuse'], confidence: 'high', is_demo: false, engine: 'claude' })
    const { data: flags } = await c.client.from('referral_flags').select('area, reason, is_demo').eq('assessment_id', a!.id)
    expect(flags).toEqual([{ area: 'left_cheek', reason: 'mark_unlike_others', is_demo: false }])
    expect((await admin.from('referral_flags').delete().eq('assessment_id', a!.id)).error?.message).toMatch(/deletion request/)

    const other = await registeredCustomer('region-findings-other')
    expect((await other.client.from('referral_flags').select('id').eq('assessment_id', a!.id)).data).toEqual([])
  })
})

describe('Consultation answers', () => {
  it('health answers are refused until the customer consents to health information', async () => {
    const c = await registeredCustomer('consult')
    const { data: consult, error } = await c.client
      .from('consultations')
      .insert({ customer_id: c.id, form_version: 'consult-v1', started_by: c.id })
      .select()
      .single()
    expect(error).toBeNull()
    const answer = { consultation_id: consult!.id, customer_id: c.id, answered_by: c.id }

    expect((await c.client.rpc('set_consent', { p_type: 'lifestyle_questionnaire', p_granted: true, p_notice_version: NOTICE })).error).toBeNull()
    const plain = await c.client.from('consultation_answers').insert({ ...answer, question_key: 'skin_goal', answer: { text: 'Even tone' }, is_health: false })
    expect(plain.error).toBeNull()
    const health = { ...answer, question_key: 'pregnant_or_breastfeeding', answer: { value: false }, is_health: true }
    expect((await c.client.from('consultation_answers').insert(health)).error?.message).toMatch(/consent to health information/)

    const consent = await c.client.rpc('set_consent', { p_type: 'health_information', p_granted: true, p_notice_version: NOTICE })
    expect(consent.error).toBeNull()
    expect((await c.client.from('consultation_answers').insert(health)).error).toBeNull()

    // Withdrawn consent stops new health answers and deletes the stored ones.
    await c.client.rpc('set_consent', { p_type: 'health_information', p_granted: false, p_notice_version: NOTICE })
    expect((await c.client.from('consultation_answers').insert(health)).error?.message).toMatch(/consent/)

    // Answers never change; a new answer is a new row.
    const { data: rows } = await c.client.from('consultation_answers').select('id').eq('consultation_id', consult!.id)
    expect(rows).toHaveLength(1)
    expect((await admin.from('consultation_answers').update({ answer: {} }).eq('id', rows![0].id)).error?.message).toMatch(/permanent/)
  })

  it('a customer cannot answer for someone else, and strangers see nothing', async () => {
    const c = await registeredCustomer('consult-a')
    const other = await registeredCustomer('consult-b')
    const { data: consult } = await c.client.from('consultations').insert({ customer_id: c.id, form_version: 'consult-v1', started_by: c.id }).select().single()
    const forged = await other.client.from('consultations').insert({ customer_id: c.id, form_version: 'consult-v1', started_by: other.id })
    expect(forged.error).not.toBeNull()
    const { data } = await other.client.from('consultations').select('id').eq('id', consult!.id)
    expect(data).toEqual([])
  })
})

describe('Knowledge modules', () => {
  it('need a reference for every statement before approval, and never change after it', async () => {
    const ref = await reference()
    const { data: m } = await admin.from('knowledge_modules').insert({ module_key: `uneven_tone_${Date.now()}`, version: 1, title: 'Uneven tone' }).select().single()
    const { data: s, error } = await admin
      .from('knowledge_statements')
      .insert({ module_id: m!.id, statement_key: 'what_it_is', audience: 'client', kind: 'definition', body: 'Uneven tone means some areas look darker than others.', evidence_level: 'reference_text' })
      .select()
      .single()
    expect(error).toBeNull()

    const early = await admin.from('knowledge_modules').update({ status: 'approved', approved_by: 'Dr Test', approved_at: new Date().toISOString() }).eq('id', m!.id)
    expect(early.error?.message).toMatch(/needs a reference/)

    await admin.from('knowledge_statement_references').insert({ statement_id: s!.id, reference_id: ref.id })
    const ok = await admin.from('knowledge_modules').update({ status: 'approved', approved_by: 'Dr Test', approved_at: new Date().toISOString() }).eq('id', m!.id)
    expect(ok.error).toBeNull()

    expect((await admin.from('knowledge_statements').update({ body: 'Changed wording for the client here.' }).eq('id', s!.id)).error?.message).toMatch(/new version/)
    expect((await admin.from('knowledge_modules').update({ title: 'Changed' }).eq('id', m!.id)).error?.message).toMatch(/new version/)
    expect((await admin.from('knowledge_modules').update({ status: 'retired' }).eq('id', m!.id)).error).toBeNull()
  })

  it('client wording never names a condition; differentials stay staff-only', async () => {
    const { data: m } = await admin.from('knowledge_modules').insert({ module_key: `pigment_${Date.now()}`, version: 1, title: 'Pigment' }).select().single()
    const base = { module_id: m!.id, evidence_level: 'reference_text' }
    const named = await admin.from('knowledge_statements').insert({ ...base, statement_key: 'named', audience: 'client', kind: 'definition', body: 'This may be melasma, which is common.' })
    expect(named.error).not.toBeNull()
    const diff = await admin.from('knowledge_statements').insert({ ...base, statement_key: 'diff', audience: 'client', kind: 'differentials', body: 'Other causes of darker patches exist.' })
    expect(diff.error).not.toBeNull()
    const staff = await admin.from('knowledge_statements').insert({ ...base, statement_key: 'staff_diff', audience: 'staff', kind: 'differentials', body: 'Consider melasma; refer if a patch changes.' })
    expect(staff.error).toBeNull()
  })

  it('customers read only approved client wording; only a super admin writes', async () => {
    const c = await registeredCustomer('knowledge-reader')
    const { data: m } = await admin.from('knowledge_modules').insert({ module_key: `draft_${Date.now()}`, version: 1, title: 'Draft' }).select().single()
    const { data } = await c.client.from('knowledge_modules').select('id').eq('id', m!.id)
    expect(data).toEqual([])
    const write = await c.client.from('knowledge_modules').insert({ module_key: 'sneaky_module', version: 1, title: 'Sneaky' })
    expect(write.error).not.toBeNull()
    const boss = await newStaff('kb-boss', 'super_admin')
    const ok = await boss.client.from('knowledge_modules').insert({ module_key: `boss_${Date.now()}`, version: 1, title: 'By the admin' })
    expect(ok.error).toBeNull()
  })
})

describe('Catalogue and prices', () => {
  it('ingredient functions need a reference; live products keep their ingredient list', async () => {
    const ref = await reference()
    const { data: ing } = await admin.from('ingredients').insert({ inci_name: `Niacinamide ${Date.now()}` }).select().single()
    const noRef = await admin.from('ingredient_functions').insert({ ingredient_id: ing!.id, function_key: 'tone_evening', evidence_level: 'rct', approved_by: 'Dr Test', approved_at: new Date().toISOString() })
    expect(noRef.error).not.toBeNull()
    const fn = await admin.from('ingredient_functions').insert({ ingredient_id: ing!.id, function_key: 'tone_evening', evidence_level: 'rct', reference_id: ref.id, approved_by: 'Dr Test', approved_at: new Date().toISOString() }).select().single()
    expect(fn.error).toBeNull()
    expect((await admin.from('ingredient_functions').update({ evidence_level: 'guideline' }).eq('id', fn.data!.id)).error?.message).toMatch(/cannot be edited/)
    expect((await admin.from('ingredient_functions').update({ active: false }).eq('id', fn.data!.id)).error).toBeNull()

    const { data: p } = await admin.from('products').insert({ sku: `SER-${Date.now()}`, name: 'Test serum', category: 'serum' }).select().single()
    expect((await admin.from('product_ingredients').insert({ product_id: p!.id, ingredient_id: ing!.id, position: 1 })).error).toBeNull()
    await admin.from('products').update({ status: 'active' }).eq('id', p!.id)
    expect((await admin.from('product_ingredients').delete().eq('product_id', p!.id)).error?.message).toMatch(/live/)
  })

  it('a price never changes; it is ended and replaced', async () => {
    const { data: price } = await admin.from('price_items').insert({ item_key: `consult_${Date.now()}`, kind: 'consultation', name: 'Consultation', unit_price: 80 }).select().single()
    expect((await admin.from('price_items').update({ unit_price: 60 }).eq('id', price!.id)).error?.message).toMatch(/cannot be edited/)
    expect((await admin.from('price_items').update({ active: false, valid_to: '2026-12-31' }).eq('id', price!.id)).error).toBeNull()
  })
})

describe('Quotations', () => {
  async function setup(label: string) {
    const c = await linkedCustomer(label)
    const pro = await newStaff(`${label}-pro`, 'clinic_professional', '00000000-0000-4000-8000-000000000001')
    const { data: price } = await admin.from('price_items').insert({ item_key: `facial_${Date.now()}`, kind: 'consultation', name: 'Skin consultation', unit_price: 120 }).select().single()
    const { data: q, error } = await pro.client.from('quotations').insert({ customer_id: c.id, prepared_by: pro.id, quote_number: 'ignored' }).select().single()
    expect(error).toBeNull()
    return { c, pro, price: price!, q: q! }
  }
  const valid = () => new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10)

  it('is numbered, refused without a price or confirmed suitability, and frozen once issued', async () => {
    const { c, pro, price, q } = await setup('quote')
    expect(q.quote_number).toMatch(/^AEVORO-Q-\d{6}$/)
    expect(q.status).toBe('draft')

    // The customer doesn't see drafts.
    expect((await c.client.from('quotations').select('id').eq('id', q.id)).data).toEqual([])

    const issue = () => pro.client.from('quotations').update({ status: 'issued', valid_until: valid() }).eq('id', q.id)
    expect((await issue()).error?.message).toMatch(/at least one item/)

    const { data: line } = await pro.client.from('quotation_items').insert({ quotation_id: q.id, line_no: 1, description: 'Custom item', quantity: 1, unit_price: 99 }).select().single()
    expect((await issue()).error?.message).toMatch(/current price/)

    await pro.client.from('quotation_items').update({ price_item_id: price.id, unit_price: 100 }).eq('id', line!.id)
    expect((await issue()).error?.message).toMatch(/current price/)

    await pro.client.from('quotation_items').update({ unit_price: 120, quantity: 2 }).eq('id', line!.id)
    expect((await issue()).error?.message).toMatch(/suits this client/)

    await pro.client.from('quotation_items').update({ suitability_confirmed: true }).eq('id', line!.id)
    expect((await issue()).error).toBeNull()

    const { data: issued } = await c.client.from('quotations').select('status, subtotal, total').eq('id', q.id).single()
    expect(issued).toEqual({ status: 'issued', subtotal: 240, total: 240 })

    expect((await pro.client.from('quotation_items').update({ quantity: 1 }).eq('id', line!.id)).error?.message).toMatch(/issued/)
    expect((await pro.client.from('quotations').update({ discount: 50 }).eq('id', q.id)).error?.message).toMatch(/new version/)
    expect((await pro.client.from('quotations').update({ status: 'accepted' }).eq('id', q.id)).error).toBeNull()
  })

  it('a new version keeps the number and replaces the issued one', async () => {
    const { pro, price, q, c } = await setup('quote-v2')
    await pro.client.from('quotation_items').insert({ quotation_id: q.id, line_no: 1, price_item_id: price.id, description: 'Skin consultation', quantity: 1, unit_price: 120, suitability_confirmed: true })
    expect((await pro.client.from('quotations').update({ status: 'issued', valid_until: valid() }).eq('id', q.id)).error).toBeNull()

    const { data: v2, error } = await pro.client.from('quotations').insert({ customer_id: c.id, prepared_by: pro.id, quote_number: 'x', supersedes: q.id }).select().single()
    expect(error).toBeNull()
    expect(v2!.quote_number).toBe(q.quote_number)
    expect(v2!.version).toBe(2)
    await pro.client.from('quotation_items').insert({ quotation_id: v2!.id, line_no: 1, price_item_id: price.id, description: 'Skin consultation', quantity: 1, unit_price: 120, suitability_confirmed: true })
    expect((await pro.client.from('quotations').update({ status: 'issued', discount: 20, valid_until: valid() }).eq('id', v2!.id)).error).toBeNull()
    const { data } = await admin.from('quotations').select('version, status, total').eq('quote_number', q.quote_number).order('version')
    expect(data).toEqual([{ version: 1, status: 'withdrawn', total: 120 }, { version: 2, status: 'issued', total: 100 }])
  })

  it('a customer cannot make a quotation, and an unlinked clinic sees none', async () => {
    const { c, q } = await setup('quote-rls')
    expect((await c.client.from('quotations').insert({ customer_id: c.id, prepared_by: c.id, quote_number: 'x' })).error).not.toBeNull()
    expect((await c.client.rpc('unlink_clinic', { p_notice_version: NOTICE })).error).toBeNull()
    await c.client.rpc('set_consent', { p_type: 'clinic_sharing', p_granted: false, p_notice_version: NOTICE })
    const pro2 = await newStaff('quote-rls-pro2', 'clinic_professional', '00000000-0000-4000-8000-000000000001')
    expect((await pro2.client.from('quotations').select('id').eq('id', q.id)).data).toEqual([])
  })
})

describe('Top 5 actions (phase 6)', () => {
  it('lets the professional save versions, the client read them, and nobody change them', async () => {
    const c = await linkedCustomer('top5')
    const pro = await newStaff('top5-pro', 'clinic_professional', '00000000-0000-4000-8000-000000000001')
    const a = await startAssessment(c.id)
    const pending = { assessment_id: a.id, customer_id: c.id, items: ['Use sunscreen every morning'], suggested_from: 'plan-draft-1', edited_by: pro.id }
    expect((await pro.client.from('action_plans').insert(pending)).error?.message).toMatch(/completed assessment/)
    await completeAssessment(a.id)

    const row = pending
    expect((await c.client.from('action_plans').insert({ ...row, edited_by: c.id })).error).not.toBeNull()
    expect((await pro.client.from('action_plans').insert({ ...row, items: [] })).error?.message).toMatch(/1 to 5 actions/)
    expect((await pro.client.from('action_plans').insert({ ...row, items: Array(6).fill('Use sunscreen') })).error?.message).toMatch(/1 to 5 actions/)
    expect((await pro.client.from('action_plans').insert({ ...row, items: ['ok'] })).error?.message).toMatch(/1 to 5 actions/)
    expect((await pro.client.from('action_plans').insert({ ...row, items: 'Use sunscreen' })).error?.message).toMatch(/1 to 5 actions/)

    expect((await pro.client.from('action_plans').insert(row)).error).toBeNull()
    expect((await pro.client.from('action_plans').insert({ ...row, items: ['Use sunscreen every morning', 'Book a consultation'] })).error).toBeNull()
    const { data: mine } = await c.client.from('action_plans').select('version, items').eq('assessment_id', a.id).order('version')
    expect(mine!.map((r) => r.version)).toEqual([1, 2])
    expect(mine![1].items).toHaveLength(2)
    expect((await admin.from('action_plans').update({ items: ['Changed later'] }).eq('assessment_id', a.id)).error).not.toBeNull()

    const stranger = await registeredCustomer('top5-stranger')
    expect((await stranger.client.from('action_plans').select('id').eq('assessment_id', a.id)).data).toEqual([])
  })
})

describe('Account deletion still removes everything', () => {
  it('removes face areas, findings, consultations and quotations with the account', async () => {
    const { c, pro, price, q } = await (async () => {
      const c = await linkedCustomer('derm-delete')
      const pro = await newStaff('derm-delete-pro', 'clinic_professional', '00000000-0000-4000-8000-000000000001')
      const { data: price } = await admin.from('price_items').insert({ item_key: `del_${Date.now()}`, kind: 'consultation', name: 'Consultation', unit_price: 50 }).select().single()
      const { data: q } = await pro.client.from('quotations').insert({ customer_id: c.id, prepared_by: pro.id, quote_number: 'x' }).select().single()
      return { c, pro, price: price!, q: q! }
    })()
    await pro.client.from('quotation_items').insert({ quotation_id: q.id, line_no: 1, price_item_id: price.id, description: 'Consultation', quantity: 1, unit_price: 50, suitability_confirmed: true })
    await pro.client.from('quotations').update({ status: 'issued', valid_until: new Date(Date.now() + 864e6).toISOString().slice(0, 10) }).eq('id', q.id)
    const profile = await latestProfile(c.id)
    const { data: a } = await admin.from('skin_assessments').insert({ customer_id: c.id, profile_id: profile.id, age_at_assessment: profile.age_years, provider: 'demo', provider_model_version: 'demo-1', is_demo: true, capture_quality: { areas: { geometry: AREA_GEOMETRY, shapes } } }).select().single()
    await admin.from('area_findings').insert({ assessment_id: a!.id, customer_id: c.id, area: 'chin', concern: 'texture', grade: 1, confidence: 'high', is_demo: true, engine: 'demo', engine_version: 'demo-1' })
    await admin.from('referral_flags').insert({ assessment_id: a!.id, customer_id: c.id, area: 'chin', reason: 'open_or_sore_skin', is_demo: true })
    const { data: consult } = await c.client.from('consultations').insert({ customer_id: c.id, form_version: 'consult-v1', started_by: c.id }).select().single()
    await c.client.from('consultation_answers').insert({ consultation_id: consult!.id, customer_id: c.id, answered_by: c.id, question_key: 'skin_goal', answer: { text: 'Glow' }, is_health: false })

    const done = await startAssessment(c.id)
    await completeAssessment(done.id)
    expect((await pro.client.from('action_plans').insert({ assessment_id: done.id, customer_id: c.id, items: ['Use sunscreen daily'], suggested_from: 'plan-draft-1', edited_by: pro.id })).error).toBeNull()

    const { data: requestId } = await c.client.rpc('request_deletion', { p_scope: 'account' })
    const run = await admin.rpc('execute_deletion', { p_request: requestId })
    expect(run.error).toBeNull()
    for (const table of ['face_areas', 'area_findings', 'referral_flags', 'consultations', 'consultation_answers', 'quotations', 'action_plans']) {
      const { data } = await admin.from(table).select('id').eq('customer_id', c.id)
      expect(data, table).toEqual([])
    }
    expect((await admin.from('quotation_items').select('id').eq('quotation_id', q.id)).data).toEqual([])
  })
})
