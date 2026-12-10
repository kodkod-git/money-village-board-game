// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockFrom = vi.fn()

vi.mock('./supabase.js', () => ({
  supabase: { from: (...args) => mockFrom(...args) },
}))

import { createAdmin, verifyAdminPassword, seedMasterAdmin, updateAdminPassword } from './admins.js'

beforeEach(() => mockFrom.mockReset())

describe('createAdmin', () => {
  it('비밀번호를 해시해서 저장하고 평문 비밀번호는 반환하지 않는다', async () => {
    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: 'a1', username: 'coach1', is_super: false },
      error: null,
    })
    const mockSelect = vi.fn().mockReturnValue({ single: mockSingle })
    const mockInsert = vi.fn().mockReturnValue({ select: mockSelect })
    mockFrom.mockReturnValue({ insert: mockInsert })

    const admin = await createAdmin('coach1', 'hunter2')

    expect(admin).toEqual({ id: 'a1', username: 'coach1', isSuper: false })
    const insertedRow = mockInsert.mock.calls[0][0]
    expect(insertedRow.username).toBe('coach1')
    expect(insertedRow.password_hash).not.toBe('hunter2')
  })
})

describe('verifyAdminPassword', () => {
  it('비밀번호가 맞으면 admin 정보를 반환한다', async () => {
    const bcrypt = await import('bcryptjs')
    const passwordHash = await bcrypt.hash('hunter2', 10)
    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: 'a1', username: 'coach1', password_hash: passwordHash, is_super: false },
      error: null,
    })
    const mockEq = vi.fn().mockReturnValue({ single: mockSingle })
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq })
    mockFrom.mockReturnValue({ select: mockSelect })

    const result = await verifyAdminPassword('coach1', 'hunter2')

    expect(result).toEqual({ id: 'a1', username: 'coach1', isSuper: false })
  })

  it('비밀번호가 틀리면 null을 반환한다', async () => {
    const bcrypt = await import('bcryptjs')
    const passwordHash = await bcrypt.hash('hunter2', 10)
    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: 'a1', username: 'coach1', password_hash: passwordHash, is_super: false },
      error: null,
    })
    const mockEq = vi.fn().mockReturnValue({ single: mockSingle })
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq })
    mockFrom.mockReturnValue({ select: mockSelect })

    const result = await verifyAdminPassword('coach1', 'wrong-password')

    expect(result).toBeNull()
  })

  it('존재하지 않는 아이디면 null을 반환한다', async () => {
    const mockSingle = vi.fn().mockResolvedValue({ data: null, error: { message: 'not found' } })
    const mockEq = vi.fn().mockReturnValue({ single: mockSingle })
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq })
    mockFrom.mockReturnValue({ select: mockSelect })

    const result = await verifyAdminPassword('nobody', 'anything')

    expect(result).toBeNull()
  })

  it('존재하지 않는 아이디여도 bcrypt 비교를 한다 (응답 시간 차이 방지)', async () => {
    const bcrypt = await import('bcryptjs')
    const spy = vi.spyOn(bcrypt.default, 'compare')
    const mockSingle = vi.fn().mockResolvedValue({ data: null, error: { message: 'not found' } })
    mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ single: mockSingle }) }) })

    await verifyAdminPassword('nobody', 'anything')

    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })
})

describe('seedMasterAdmin', () => {
  it('비밀번호가 주어지지 않으면 DB를 건드리지 않는다', async () => {
    // 빈 문자열을 넘겨 환경변수 기본값이 끼어들지 않게 한다.
    await seedMasterAdmin({ password: '' })
    expect(mockFrom).not.toHaveBeenCalled()
  })

  it('admin 계정이 이미 있으면 새로 만들지 않는다', async () => {
    const mockSingle = vi.fn().mockResolvedValue({
      data: { id: 'a1', username: 'admin', password_hash: 'x', is_super: true },
      error: null,
    })
    const mockEq = vi.fn().mockReturnValue({ single: mockSingle })
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq })
    const mockInsert = vi.fn()
    mockFrom.mockReturnValue({ select: mockSelect, insert: mockInsert })

    await seedMasterAdmin({ password: 'strong-password-1' })

    expect(mockInsert).not.toHaveBeenCalled()
  })

  it('admin 계정이 없으면 주어진 비밀번호의 해시로 is_super=true 계정을 만든다', async () => {
    const bcrypt = await import('bcryptjs')
    const mockSingle = vi.fn().mockResolvedValue({ data: null, error: { message: 'not found' } })
    const mockEq = vi.fn().mockReturnValue({ single: mockSingle })
    const mockSelect = vi.fn().mockReturnValue({ eq: mockEq })
    const mockInsert = vi.fn().mockResolvedValue({ error: null })
    mockFrom.mockReturnValue({ select: mockSelect, insert: mockInsert })

    await seedMasterAdmin({ password: 'strong-password-1' })

    const row = mockInsert.mock.calls[0][0]
    expect(row).toMatchObject({ username: 'admin', is_super: true })
    expect(await bcrypt.compare('strong-password-1', row.password_hash)).toBe(true)
    expect(await bcrypt.compare('0000', row.password_hash)).toBe(false)
  })
})

describe('updateAdminPassword', () => {
  it('새 비밀번호를 해시해 해당 id의 행을 갱신한다', async () => {
    const bcrypt = await import('bcryptjs')
    const mockEq = vi.fn().mockResolvedValue({ error: null })
    const mockUpdate = vi.fn().mockReturnValue({ eq: mockEq })
    mockFrom.mockReturnValue({ update: mockUpdate })

    await updateAdminPassword('a1', 'new-password-1')

    expect(mockFrom).toHaveBeenCalledWith('admins')
    expect(mockEq).toHaveBeenCalledWith('id', 'a1')
    const { password_hash } = mockUpdate.mock.calls[0][0]
    expect(await bcrypt.compare('new-password-1', password_hash)).toBe(true)
  })

  it('DB 오류면 throw 한다', async () => {
    const mockEq = vi.fn().mockResolvedValue({ error: { message: 'boom' } })
    mockFrom.mockReturnValue({ update: vi.fn().mockReturnValue({ eq: mockEq }) })
    await expect(updateAdminPassword('a1', 'new-password-1')).rejects.toBeTruthy()
  })
})
