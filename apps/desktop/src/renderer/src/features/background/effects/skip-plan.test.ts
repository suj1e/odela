import { describe, expect, it } from 'vitest'
import { createSkipPlan } from './skip-plan'

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 4294967296
  }
}

describe('createSkipPlan', () => {
  it('creates an initial contact plus 3-5 decreasing hops', () => {
    const plan = createSkipPlan(1000, 700, 500, 400, seededRandom(7))
    expect(plan.contacts.length).toBeGreaterThanOrEqual(4)
    expect(plan.contacts.length).toBeLessThanOrEqual(6)
    expect(plan.contacts[0]).toMatchObject({ x: 500, y: 400, final: false })
    const contacts = plan.contacts.slice(1)
    for (let index = 1; index < contacts.length; index += 1) {
      expect(contacts[index].at).toBeGreaterThan(contacts[index - 1].at)
    }
    expect(contacts.at(-1)?.final).toBe(true)
    for (const contact of plan.contacts) {
      expect(contact.x).toBeGreaterThanOrEqual(18)
      expect(contact.x).toBeLessThanOrEqual(982)
      expect(contact.y).toBeGreaterThanOrEqual(30)
      expect(contact.y).toBeLessThanOrEqual(670)
    }
  })

  it('keeps edge clicks inside the surface', () => {
    const plan = createSkipPlan(320, 240, 2, 238, seededRandom(3))
    for (const contact of plan.contacts) {
      expect(contact.x).toBeGreaterThanOrEqual(18)
      expect(contact.x).toBeLessThanOrEqual(302)
      expect(contact.y).toBeGreaterThanOrEqual(30)
      expect(contact.y).toBeLessThanOrEqual(210)
    }
  })
})
