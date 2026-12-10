// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { maskName, maskRows } from './security.js'

describe('maskName', () => {
  it.each([
    [null, null],
    [undefined, undefined],
    ['', ''],
    ['김', '김'],
    ['김수', '김*'],
    ['김민수', '김*수'],
    ['남궁민호', '남**호'],
    ['Tom Lee', 'T*****e'],
  ])('%s → %s', (input, expected) => {
    expect(maskName(input)).toBe(expected)
  })

  it('앞뒤 공백은 지우고 마스킹한다', () => {
    expect(maskName(' 김민수 ')).toBe('김*수')
  })
})

describe('maskRows', () => {
  it('지정한 필드만 마스킹하고 나머지는 그대로 둔다', () => {
    const rows = [{ name: '김민수', affiliation: '서울중', totalAssets: 100 }]
    expect(maskRows(rows, 'name')).toEqual([{ name: '김*수', affiliation: '서울중', totalAssets: 100 }])
  })

  it('원본 배열을 바꾸지 않는다', () => {
    const rows = [{ name: '김민수' }]
    maskRows(rows, 'name')
    expect(rows[0].name).toBe('김민수')
  })

  it('배열이 아니면 그대로 돌려준다', () => {
    expect(maskRows(undefined, 'name')).toBeUndefined()
  })
})
