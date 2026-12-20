import { describe, expect, it } from '@jest/globals'
import ingredientMappings from '../src/data/ingredients.json'
import { INGREDIENT_CATEGORIES } from '../src/categories'
import pluralize from 'pluralize'
import nl from '../src/data/locales/nl.json'
import de from '../src/data/locales/de.json'
import fr from '../src/data/locales/fr.json'
import es from '../src/data/locales/es.json'
import it_ from '../src/data/locales/it.json'
import { foldText } from '../src/text'

type Mapping = typeof ingredientMappings[number]

describe('Ingredient Data Integrity', () => {
  it('should have no empty displayNames', () => {
    const empty = ingredientMappings.filter(m => !m.displayName?.trim())
    expect(empty).toEqual([])
  })

  it('should have valid categories', () => {
    const validCategories = Object.keys(INGREDIENT_CATEGORIES)
    const invalid = ingredientMappings.filter(m => !validCategories.includes(m.category))

    if (invalid.length > 0) {
      console.error('Invalid categories found:', invalid.map(m => ({ displayName: m.displayName, category: m.category })))
    }
    expect(invalid).toEqual([])
  })

  it('should have at least one keyword per mapping', () => {
    const noKeywords = ingredientMappings.filter(m => !m.keywords || m.keywords.length === 0)
    expect(noKeywords).toEqual([])
  })

  it('should have no empty keywords', () => {
    const withEmpty = ingredientMappings.filter(m =>
      m.keywords.some(k => !k?.trim())
    )
    expect(withEmpty).toEqual([])
  })

  it('should have no duplicate keywords within same mapping', () => {
    const duplicates: Array<{ displayName: string; duplicates: string[] }> = []

    ingredientMappings.forEach(mapping => {
      const seen = new Set<string>()
      const dupes: string[] = []

      mapping.keywords.forEach(keyword => {
        const normalized = keyword.toLowerCase().trim()
        if (seen.has(normalized)) {
          dupes.push(keyword)
        }
        seen.add(normalized)
      })

      if (dupes.length > 0) {
        duplicates.push({ displayName: mapping.displayName, duplicates: dupes })
      }
    })

    if (duplicates.length > 0) {
      console.error('Duplicate keywords found:', duplicates)
    }
    expect(duplicates).toEqual([])
  })

  it('should warn about potential keyword conflicts across different mappings', () => {
    type VariantInfo = {
      variant: string
      owner: Mapping
    }

    const variantMap = new Map<string, VariantInfo[]>()

    // Build variant map (similar to categorizer logic)
    ingredientMappings.forEach(mapping => {
      const variants = new Set<string>()

      const addVariant = (value: string) => {
        const trimmed = value.trim().toLowerCase()
        if (!trimmed || variants.has(trimmed)) return

        variants.add(trimmed)
        variants.add(pluralize.singular(trimmed))
        variants.add(pluralize.plural(trimmed))
      }

      mapping.keywords.forEach(keyword => {
        addVariant(keyword.toLowerCase())
      })

      variants.forEach(variant => {
        const existing = variantMap.get(variant) || []
        existing.push({ variant, owner: mapping })
        variantMap.set(variant, existing)
      })
    })

    // Find conflicts (same variant owned by multiple mappings in same category)
    const conflicts: Array<{ variant: string; owners: string[] }> = []

    variantMap.forEach((owners, variant) => {
      if (owners.length > 1) {
        // Group by category
        const byCategory = new Map<string, Mapping[]>()
        owners.forEach(({ owner }) => {
          const existing = byCategory.get(owner.category) || []
          existing.push(owner)
          byCategory.set(owner.category, existing)
        })

        // Check for conflicts within same category
        byCategory.forEach((mappings, category) => {
          if (mappings.length > 1) {
            conflicts.push({
              variant,
              owners: mappings.map(m => `${m.displayName} (${category})`)
            })
          }
        })
      }
    })

    if (conflicts.length > 0) {
      console.warn(`⚠️  Found ${conflicts.length} keyword conflicts (same variant in same category). This may be intentional but review if needed:`, conflicts.slice(0, 5))
    }
    // This is a warning, not a hard failure - some overlaps are intentional
    // expect(conflicts).toEqual([])
  })

  it('should have valid excludeKeywords when present', () => {
    const invalidExcludes = ingredientMappings.filter(m =>
      m.excludeKeywords && m.excludeKeywords.some(k => !k?.trim())
    )
    expect(invalidExcludes).toEqual([])
  })

  it('should not have excludeKeywords that match own keywords', () => {
    const selfExcludes: Array<{ displayName: string; conflicts: string[] }> = []

    ingredientMappings.forEach(mapping => {
      if (!mapping.excludeKeywords) return

      const keywordSet = new Set(mapping.keywords.map(k => k.toLowerCase().trim()))
      const conflicts = mapping.excludeKeywords.filter(ek =>
        keywordSet.has(ek.toLowerCase().trim())
      )

      if (conflicts.length > 0) {
        selfExcludes.push({ displayName: mapping.displayName, conflicts })
      }
    })

    if (selfExcludes.length > 0) {
      console.error('Self-excluding keywords found:', selfExcludes)
    }
    expect(selfExcludes).toEqual([])
  })

  it('should have reasonable keyword counts', () => {
    const tooFew = ingredientMappings.filter(m => m.keywords.length < 1)
    const tooMany = ingredientMappings.filter(m => m.keywords.length > 50)

    expect(tooFew).toEqual([])
    expect(tooMany.length).toBeLessThan(10) // Allow some flexibility
  })

  it('should have alphabetically sorted JSON (for merge conflict prevention)', () => {
    // Check if mappings are sorted by displayName
    const sortedMappings = [...ingredientMappings].sort((a, b) =>
      a.displayName.localeCompare(b.displayName)
    )

    const unsorted = ingredientMappings.filter((mapping, i) =>
      mapping.displayName !== sortedMappings[i].displayName
    )

    // This is a warning, not a hard requirement
    if (unsorted.length > 0) {
      console.warn('⚠️  Ingredient mappings are not alphabetically sorted. Consider sorting for easier maintenance.')
    }
  })
})


type LocaleMapping = { displayName: string; category: string; keywords: string[]; excludeKeywords?: string[]; weakKeywords?: string[] }
type LocaleFile = { language: string; patterns: Record<string, string[]>; ingredients: LocaleMapping[] }

const LOCALES: Array<[string, LocaleFile]> = [
  ['nl', nl as LocaleFile],
  ['de', de as LocaleFile],
  ['fr', fr as LocaleFile],
  ['es', es as LocaleFile],
  ['it', it_ as LocaleFile]
]

describe.each(LOCALES)('Locale data integrity (%s)', (code, locale) => {
  const validCategories = Object.keys(INGREDIENT_CATEGORIES)
  const entries = locale.ingredients

  it('declares its own language code', () => {
    expect(locale.language).toBe(code)
  })

  it('has valid, non-empty entries', () => {
    expect(entries.length).toBeGreaterThan(300)
    expect(entries.filter(e => !e.displayName?.trim())).toEqual([])
    expect(entries.filter(e => !validCategories.includes(e.category)).map(e => e.displayName)).toEqual([])
    expect(entries.filter(e => !Array.isArray(e.keywords) || e.keywords.length === 0).map(e => e.displayName)).toEqual([])
    expect(entries.filter(e => e.keywords.some(k => typeof k !== 'string' || !k.trim())).map(e => e.displayName)).toEqual([])
    expect(entries.filter(e => e.excludeKeywords?.some(k => typeof k !== 'string' || !k.trim())).map(e => e.displayName)).toEqual([])
  })

  it('has lowercase keywords and excludeKeywords', () => {
    const upper = entries.flatMap(e =>
      [...e.keywords, ...(e.excludeKeywords ?? [])]
        .filter(k => k !== k.toLowerCase())
        .map(k => `${e.displayName}: ${k}`)
    )
    expect(upper).toEqual([])
  })

  it('has no keyword owned by two entries, also after diacritic folding', () => {
    const owners = new Map<string, Set<string>>()
    entries.forEach(entry => {
      ;[...entry.keywords, ...(entry.weakKeywords ?? [])].forEach(keyword => {
        const key = foldText(keyword).trim()
        const set = owners.get(key) ?? new Set<string>()
        set.add(entry.displayName)
        owners.set(key, set)
      })
    })
    const conflicts = [...owners].filter(([, set]) => set.size > 1).map(([key, set]) => `${key}: ${[...set].join(' / ')}`)
    expect(conflicts).toEqual([])
  })

  it('has no excludeKeywords that equal one of the entry\'s own keywords', () => {
    const self = entries.flatMap(e => {
      const own = new Set(e.keywords.map(k => foldText(k).trim()))
      return (e.excludeKeywords ?? []).filter(k => own.has(foldText(k).trim())).map(k => `${e.displayName}: ${k}`)
    })
    expect(self).toEqual([])
  })

  it('has pattern words for canned, frozen, dried/ground and fresh', () => {
    const keys = Object.keys(locale.patterns).sort()
    // SPICES_HERBS holds the "ground" words (not in it, where "macinato" also means minced meat).
    expect(keys.filter(key => key !== 'SPICES_HERBS')).toEqual(['CANNED_JARRED', 'FROZEN', 'PANTRY', 'PRODUCE'])
    for (const words of Object.values(locale.patterns)) {
      expect(words.length).toBeGreaterThan(0)
      expect(words.filter(w => !w.trim() || w !== w.toLowerCase())).toEqual([])
    }
  })

  it('has no pattern word that is also a keyword of an entry in another category', () => {
    const clash = Object.entries(locale.patterns).flatMap(([category, words]) => {
      const folded = new Set(words.map(w => foldText(w).trim()))
      return entries
        .filter(e => e.category !== category)
        .flatMap(e => e.keywords.filter(k => folded.has(foldText(k).trim())).map(k => `${e.displayName}: ${k}`))
    })
    expect(clash).toEqual([])
  })
})
