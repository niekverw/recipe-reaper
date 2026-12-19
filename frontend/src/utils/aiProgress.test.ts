import { describe, it, expect } from 'vitest'
import { getStageText, getProgressTitle, showBackupNotice, getHost, ImportAbortedError } from './aiProgress'

describe('aiProgress stages', () => {
  it('advances URL stages by time', () => {
    expect(getStageText('url', 0)).toBe('Fetching the page…')
    expect(getStageText('url', 2)).toBe('Fetching the page…')
    expect(getStageText('url', 3)).toBe('Reading the recipe…')
    expect(getStageText('reimport', 8)).toBe('Formatting the description…')
    expect(getStageText('url', 80)).toBe('Formatting the description…')
  })
  it('has text and image stages', () => {
    expect(getStageText('text', 30)).toBe('Reading the recipe…')
    expect(getStageText('image', 1)).toBe('Uploading photo…')
    expect(getStageText('image', 2)).toBe('Reading the photo…')
  })
  it('shows the backup notice from 15 s', () => {
    expect(showBackupNotice(14)).toBe(false)
    expect(showBackupNotice(15)).toBe(true)
  })
  it('builds titles', () => {
    expect(getProgressTitle('url')).toBe('Importing recipe')
    expect(getProgressTitle('image')).toBe('Reading photo')
    expect(getProgressTitle('text')).toBe('Parsing text')
    expect(getProgressTitle('reimport', 'example.com')).toBe('Re-importing from example.com')
  })
  it('extracts hosts', () => {
    expect(getHost('https://www.example.com/a')).toBe('example.com')
    expect(getHost('nonsense')).toBeUndefined()
  })
  it('ImportAbortedError carries the reason', () => {
    expect(new ImportAbortedError('timeout').message).toBe('The import took too long. Please try again.')
    expect(new ImportAbortedError('cancelled').reason).toBe('cancelled')
  })
})
