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
    <div className="flex flex-1 flex-wrap items-center gap-1 border-b border-gray-200 dark:border-gray-700">
      <ToggleButton variant="tab" active={scope === 'my'} onClick={() => onSelect('my')}>
        Recipes
      </ToggleButton>
      <ToggleButton variant="tab" active={scope === 'public'} onClick={() => onSelect('public')}>
        Public
      </ToggleButton>
      <span className="ml-auto">
        <RecipeCountBadge count={count} />
      </span>
    </div>
  )
}
