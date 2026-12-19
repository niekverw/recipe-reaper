import { ToggleButton } from '../ui/ToggleButton'
import { RecipeCountBadge } from './RecipeCountBadge'
import type { RecipeScope } from '../../hooks/useRecipes'

interface ScopeTabsProps {
  scope: RecipeScope
  count: number
  onSelect: (scope: 'my' | 'public') => void
}

export function ScopeTabs({ scope, count, onSelect }: ScopeTabsProps) {
  return (
    <div role="tablist" aria-label="Recipe scope" className="flex flex-1 items-end gap-6 border-b border-stone-200 dark:border-stone-800">
      <ToggleButton variant="tab" role="tab" aria-selected={scope === 'my'} active={scope === 'my'} onClick={() => onSelect('my')}>
        Recipes
      </ToggleButton>
      <ToggleButton variant="tab" role="tab" aria-selected={scope === 'public'} active={scope === 'public'} onClick={() => onSelect('public')}>
        Public
      </ToggleButton>
      <span className="ml-auto pb-3">
        <RecipeCountBadge count={count} />
      </span>
    </div>
  )
}
