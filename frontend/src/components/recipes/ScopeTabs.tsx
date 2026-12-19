import { ToggleButton } from '../ui/ToggleButton'
import { RecipeCountBadge } from './RecipeCountBadge'

export type RecipeTab = 'my' | 'friends' | 'public'

interface ScopeTabsProps {
  scope: RecipeTab
  count: number
  /** The Friends tab only shows once the household has a friend. */
  showFriends: boolean
  onSelect: (scope: RecipeTab) => void
}

export function ScopeTabs({ scope, count, showFriends, onSelect }: ScopeTabsProps) {
  const tabs: { id: RecipeTab; label: string }[] = [
    { id: 'my', label: 'My recipes' },
    ...(showFriends || scope === 'friends' ? [{ id: 'friends' as const, label: 'Friends' }] : []),
    { id: 'public', label: 'Public' }
  ]
  return (
    <div role="tablist" aria-label="Recipe scope" className="flex flex-1 items-end gap-4 sm:gap-6 border-b border-stone-200 dark:border-stone-800">
      {tabs.map(({ id, label }) => (
        <ToggleButton key={id} variant="tab" role="tab" aria-selected={scope === id} active={scope === id} onClick={() => onSelect(id)}>
          {label}
        </ToggleButton>
      ))}
      <span className="ml-auto hidden pb-3 min-[480px]:block">
        <RecipeCountBadge count={count} />
      </span>
    </div>
  )
}
