import { t } from '../i18n/t'
import LanguageChoice from './LanguageChoice'
import ThemeSwitch from './ThemeSwitch'

export default function AppearancePanel() {
  return (
    <section className="panel">
      <h2>{t('settings.appearance')}</h2>
      <ThemeSwitch className="setting-row" />
      <div className="setting-row">
        <span>{t('lang.title')}</span>
        <LanguageChoice />
      </div>
    </section>
  )
}
