import { useState } from 'react'
import { useAuth } from '../../contexts/AuthContext'
import { apiService } from '../../services/api'
import { SUPPORTED_LANGUAGES, getLanguageName } from '../../constants/languages'
import { useToast } from '../ui/Toast'
import { FIELD, FIELD_H } from '../ui/fieldStyles'
import { FieldError, HINT, INVALID, RowForm, SettingRow } from './SettingRow'

const FIELD_ID = 'translationLanguage'

function LanguageForm({ close }: { close: () => void }) {
  const { user, refreshUser } = useAuth()
  const { toast } = useToast()
  const current = user?.defaultTranslationLanguage || ''
  const [value, setValue] = useState(current)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    if (value === current) return close()
    setSaving(true)
    setError(null)
    try {
      await apiService.updateTranslationPreference(value || null)
      await refreshUser()
      toast({ variant: 'success', message: 'Translation preference saved' })
      close()
    } catch (err) {
      setSaving(false)
      setError(err instanceof Error ? err.message : 'Failed to update translation preference')
    }
  }

  return (
    <RowForm onSubmit={save} onCancel={close} saving={saving}>
      <div>
        <select
          id={FIELD_ID}
          value={value}
          onChange={(e) => { setValue(e.target.value); setError(null) }}
          className={`${FIELD} ${FIELD_H} ${INVALID}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${FIELD_ID}-error` : `${FIELD_ID}-hint`}
        >
          <option value="">Don't translate</option>
          {SUPPORTED_LANGUAGES.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {lang.name} ({lang.nativeName})
            </option>
          ))}
        </select>
        {error
          ? <FieldError id={`${FIELD_ID}-error`}>{error}</FieldError>
          : <p id={`${FIELD_ID}-hint`} className={HINT}>
              Recipes you import from a link, text or photo are translated into this language. You can still change it per import.
            </p>}
      </div>
    </RowForm>
  )
}

function LanguageRow() {
  const { user } = useAuth()
  const code = user?.defaultTranslationLanguage
  return (
    <SettingRow
      label="Translate imports"
      value={code ? getLanguageName(code) : <span className="text-stone-500 dark:text-stone-400">Off</span>}
      actionLabel="Edit translation language"
      fieldId={FIELD_ID}
      editor={(close) => <LanguageForm close={close} />}
    />
  )
}

export default LanguageRow
