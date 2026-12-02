import AboutSection from '../components/AboutSection'
import HomeSection from '../components/HomeSection'
import EduSteps from '../components/EduSteps'
import TrustList from '../components/TrustList'
import PartnerCard from '../components/PartnerCard'
import GallerySection from '../components/GallerySection'
import { WHAT_IS, EDU_STEPS, TRUST, PARTNER, GALLERY } from '../content/about'

export default function AboutPage() {
  return (
    <>
      <AboutSection whatIs={WHAT_IS} />
      <HomeSection title={EDU_STEPS.title} subtitle={EDU_STEPS.subtitle}>
        <EduSteps steps={EDU_STEPS.steps} />
      </HomeSection>
      <HomeSection title={TRUST.title}>
        <TrustList patents={TRUST.patents} history={TRUST.history} />
      </HomeSection>
      <HomeSection title={PARTNER.title}>
        <PartnerCard partner={PARTNER} />
      </HomeSection>
      <GallerySection gallery={GALLERY} />
    </>
  )
}
