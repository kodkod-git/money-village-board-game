import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import EmailInquiry from './EmailInquiry'
import { MAIL_TEMPLATE, REPLY_NOTICE } from '../content/contact'
import { CONTACT_EMAIL } from '../content/common'
import { toast } from '../../../utils/toast'

vi.mock('../../../utils/toast', () => ({ toast: vi.fn() }))

function renderInquiry(type) {
  return render(
    <EmailInquiry email={CONTACT_EMAIL} template={MAIL_TEMPLATE} type={type} notice={REPLY_NOTICE} />
  )
}

function mailtoParams() {
  const href = screen.getByRole('link', { name: '메일 보내기' }).getAttribute('href')
  expect(href.startsWith(`mailto:${CONTACT_EMAIL}?`)).toBe(true)
  return new URL(href).searchParams
}

const originalClipboard = navigator.clipboard

beforeEach(() => {
  toast.mockClear()
})

afterEach(() => {
  Object.defineProperty(navigator, 'clipboard', { value: originalClipboard, configurable: true })
})

describe('EmailInquiry', () => {
  it('이메일 주소와 답장 안내를 보여준다', () => {
    renderInquiry()
    expect(screen.getByText(CONTACT_EMAIL)).toBeInTheDocument()
    expect(screen.getByText(REPLY_NOTICE)).toBeInTheDocument()
  })

  it('기본 문의 메일은 [도입 문의] 제목과 8개 항목 양식을 채운다', () => {
    renderInquiry()
    const params = mailtoParams()
    expect(params.get('subject')).toBe('[도입 문의]')
    const lines = params.get('body').split('\r\n')
    expect(lines).toHaveLength(8)
    expect(lines[0]).toBe('문의 유형: 도입 문의')
  })

  it('커리큘럼 요청이면 [상세 커리큘럼 요청] 제목으로 채운다', () => {
    renderInquiry('curriculum')
    const params = mailtoParams()
    expect(params.get('subject')).toBe('[상세 커리큘럼 요청]')
    expect(params.get('body').split('\r\n')[0]).toBe('문의 유형: 상세 커리큘럼 요청')
  })

  it('주소 복사에 성공하면 복사 완료 토스트를 띄운다', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderInquiry()
    fireEvent.click(screen.getByRole('button', { name: '주소 복사' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('이메일 주소를 복사했어요.'))
    expect(writeText).toHaveBeenCalledWith(CONTACT_EMAIL)
  })

  it('복사에 실패하면 직접 복사 안내 토스트를 띄운다', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'))
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    renderInquiry()
    fireEvent.click(screen.getByRole('button', { name: '주소 복사' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('주소를 길게 눌러 복사해 주세요.'))
  })

  it('클립보드 API가 없으면 직접 복사 안내 토스트를 띄운다', async () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    renderInquiry()
    fireEvent.click(screen.getByRole('button', { name: '주소 복사' }))
    await waitFor(() => expect(toast).toHaveBeenCalledWith('주소를 길게 눌러 복사해 주세요.'))
  })
})
