import { describe, it, expect } from 'vitest'
import { buildInquiryMail, buildMailtoHref } from './mailto'
import { MAIL_TEMPLATE } from './content/contact'

describe('buildInquiryMail', () => {
  it('기본 문의는 [도입 문의] 제목과 문의 유형을 채운다', () => {
    const mail = buildInquiryMail(MAIL_TEMPLATE)
    expect(mail.subject).toBe('[도입 문의]')
    expect(mail.body.split('\r\n')).toEqual([
      '문의 유형: 도입 문의',
      '기관명: ',
      '담당자 이름: ',
      '연락처: ',
      '지역: ',
      '수강생 수: ',
      '희망 시작 시기: ',
      '문의 내용: ',
    ])
  })

  it('type이 curriculum이면 상세 커리큘럼 요청으로 채운다', () => {
    const mail = buildInquiryMail(MAIL_TEMPLATE, 'curriculum')
    expect(mail.subject).toBe('[상세 커리큘럼 요청]')
    expect(mail.body.startsWith('문의 유형: 상세 커리큘럼 요청\r\n')).toBe(true)
  })

  it('모르는 type은 기본 문의로 처리한다', () => {
    expect(buildInquiryMail(MAIL_TEMPLATE, 'unknown').subject).toBe('[도입 문의]')
    expect(buildInquiryMail(MAIL_TEMPLATE, null).subject).toBe('[도입 문의]')
  })
})

describe('buildMailtoHref', () => {
  it('제목과 본문을 인코딩해 mailto 주소를 만든다', () => {
    const href = buildMailtoHref('team@example.com', { subject: '[도입 문의]', body: '기관명: \r\n지역: ' })
    expect(href).toBe(
      'mailto:team@example.com?subject=' + encodeURIComponent('[도입 문의]') +
      '&body=' + encodeURIComponent('기관명: \r\n지역: ')
    )
    const url = new URL(href)
    expect(url.searchParams.get('subject')).toBe('[도입 문의]')
    expect(url.searchParams.get('body')).toBe('기관명: \r\n지역: ')
  })
})
