import { describe, it, expect } from 'vitest'
import { getInstallInstructions } from './installInstructions'

describe('getInstallInstructions', () => {
  it('iPhone steps mention the ⋯ button and Share', () => {
    const { steps } = getInstallInstructions('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1')
    expect(steps).toEqual(['Tap ⋯ or the Share button', 'Select "Add to Home Screen"', 'Tap "Add" to confirm'])
  })
  it('generic fallback has no empty step', () => {
    const { steps } = getInstallInstructions('SomeBrowser/1.0')
    expect(steps.length).toBeGreaterThan(0)
    expect(steps.every((s) => s.trim() !== '')).toBe(true)
  })
  it('Firefox and Chrome differ', () => {
    expect(getInstallInstructions('Firefox/120').steps[1]).toBe('Select "Install"')
    expect(getInstallInstructions('Chrome/120 Safari/537').steps[1]).toBe('Select "Add to Home screen"')
  })
})
