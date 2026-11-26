import layout from '../homeLayout.module.css'
import ImageOrPlaceholder from './ImageOrPlaceholder'
import styles from './GallerySection.module.css'

export default function GallerySection({ gallery }) {
  return (
    <section id="gallery" className={layout.section}>
      <div className={layout.container}>
        <h2 className={layout.sectionTitle}>{gallery.title}</h2>
        <p className={layout.sectionSubtitle}>{gallery.subtitle}</p>
        <div className={styles.grid}>
          {gallery.items.map((item) => (
            <div
              key={item.image.alt}
              data-featured={item.featured ? 'true' : 'false'}
              className={`${styles.cell} ${item.featured ? styles.featured : ''}`}
            >
              <ImageOrPlaceholder image={item.image} />
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}
