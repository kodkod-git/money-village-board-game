import { Link } from 'react-router-dom'
import layout from '../homeLayout.module.css'
import HeroSection from '../components/HeroSection'
import HomeSection from '../components/HomeSection'
import ImageOrPlaceholder from '../components/ImageOrPlaceholder'
import StageSummary from '../components/StageSummary'
import AdoptionCards from '../components/AdoptionCards'
import { HERO, INTRO, STAGE_SUMMARY, ADOPTION_SUMMARY } from '../content/main'
import { STAGES } from '../content/curriculum'
import { ADOPTION_TYPES } from '../content/contact'
import styles from './MainPage.module.css'

export default function MainPage() {
  return (
    <>
      <HeroSection hero={HERO} />

      <HomeSection>
        <div className={styles.intro}>
          <p className={styles.introText}>{INTRO.text}</p>
          <div className={styles.introPhoto}>
            <ImageOrPlaceholder image={INTRO.image} />
          </div>
        </div>
      </HomeSection>

      <HomeSection title={STAGE_SUMMARY.title} subtitle={STAGE_SUMMARY.subtitle} className={styles.soft}>
        <StageSummary stages={STAGES} to={STAGE_SUMMARY.cta.to} />
        <div className={layout.ctaRow}>
          <Link to={STAGE_SUMMARY.cta.to} className={`${layout.button} ${layout.buttonSecondary}`}>
            {STAGE_SUMMARY.cta.label}
          </Link>
        </div>
      </HomeSection>

      <HomeSection title={ADOPTION_SUMMARY.title} subtitle={ADOPTION_SUMMARY.subtitle}>
        <AdoptionCards items={ADOPTION_TYPES} />
        <div className={layout.ctaRow}>
          <Link to={ADOPTION_SUMMARY.cta.to} className={`${layout.button} ${layout.buttonPrimary}`}>
            {ADOPTION_SUMMARY.cta.label}
          </Link>
        </div>
      </HomeSection>
    </>
  )
}
