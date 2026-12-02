import layout from '../homeLayout.module.css'

/** 홈페이지 섹션 공용 틀. 제목·부제는 있을 때만 그린다. */
export default function HomeSection({ title, subtitle, headingLevel = 2, className = '', children }) {
  const Heading = `h${headingLevel}`
  return (
    <section className={`${layout.section} ${className}`}>
      <div className={layout.container}>
        {title && <Heading className={layout.sectionTitle}>{title}</Heading>}
        {subtitle && <p className={layout.sectionSubtitle}>{subtitle}</p>}
        {children && <div className={title || subtitle ? layout.sectionBody : ''}>{children}</div>}
      </div>
    </section>
  )
}
