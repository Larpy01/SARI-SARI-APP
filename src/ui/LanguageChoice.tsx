import { LANGUAGES, setLanguage, t, useLanguage } from '../i18n/t'

export default function LanguageChoice() {
  const language = useLanguage()
  return (
    <div className="languages" role="group" aria-label={t('lang.title')}>
      {LANGUAGES.map(({ id, name }) => (
        <button
          key={id}
          type="button"
          lang={id}
          aria-pressed={language === id}
          onClick={() => setLanguage(id)}
        >
          {name}
        </button>
      ))}
    </div>
  )
}
