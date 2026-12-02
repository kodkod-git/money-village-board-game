import { useSearchParams } from 'react-router-dom'
import HomeSection from '../components/HomeSection'
import AdoptionCards from '../components/AdoptionCards'
import EmailInquiry from '../components/EmailInquiry'
import { CONTACT_INTRO, ADOPTION_TYPES, MAIL_TEMPLATE, REPLY_NOTICE } from '../content/contact'
import { CONTACT_EMAIL } from '../content/common'

export default function ContactPage() {
  const [searchParams] = useSearchParams()
  const type = searchParams.get('type')

  return (
    <>
      <HomeSection title={CONTACT_INTRO.title} subtitle={CONTACT_INTRO.subtitle} headingLevel={1}>
        <AdoptionCards items={ADOPTION_TYPES} variant="detail" headingLevel={2} />
      </HomeSection>
      <HomeSection title="메일로 문의하기">
        <EmailInquiry email={CONTACT_EMAIL} template={MAIL_TEMPLATE} type={type} notice={REPLY_NOTICE} />
      </HomeSection>
    </>
  )
}
