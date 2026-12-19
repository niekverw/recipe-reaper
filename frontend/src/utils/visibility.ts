import type { Visibility } from '../services/api'

/** What each visibility level is called in the UI ("household" is always shown as "Private"). */
export const VISIBILITY_LABEL: Record<Visibility, string> = {
  household: 'Private',
  friends: 'Friends',
  public: 'Public'
}

export const visibilityLabel = (v: Visibility): string => VISIBILITY_LABEL[v]
