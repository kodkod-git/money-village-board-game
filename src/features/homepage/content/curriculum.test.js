import { describe, it, expect } from 'vitest'
import { STAGES, OVERVIEW, DETAIL_CTA } from './curriculum'

// CUR-06: 회차별 인물·장소·경제용어와 보드게임 이름은 어디에도 넣지 않는다.
// 금지어 목록 자체도 저장소에 둘 수 없으므로, 데이터 구조를 "4단계 + 단원 이름"으로
// 고정해 회차 단위 데이터가 들어오면 이 테스트가 실패하게 한다.
describe('커리큘럼 데이터 (CUR-06)', () => {
  it('과정은 기본·심화·응용·마스터 정확히 4단계다', () => {
    expect(STAGES.map((s) => s.key)).toEqual(['basic', 'advanced', 'applied', 'master'])
    expect(STAGES.map((s) => s.name)).toEqual(['기본', '심화', '응용', '마스터'])
  })

  it('각 단계는 key·name·summary·units 외의 필드를 갖지 않는다', () => {
    for (const stage of STAGES) {
      expect(Object.keys(stage).sort()).toEqual(['key', 'name', 'summary', 'units'])
    }
  })

  it('units는 비어 있지 않은 문자열 배열이다', () => {
    for (const stage of STAGES) {
      expect(Array.isArray(stage.units)).toBe(true)
      expect(stage.units.length).toBeGreaterThan(0)
      for (const unit of stage.units) {
        expect(typeof unit).toBe('string')
        expect(unit.trim()).not.toBe('')
      }
    }
  })

  it('대상과 운영 4항목을 갖고, 상세 요청 버튼은 커리큘럼 요청 문의로 간다', () => {
    expect(OVERVIEW).toHaveLength(4)
    expect(DETAIL_CTA).toEqual({ label: '회차별 상세 커리큘럼 받기', to: '/contact?type=curriculum' })
  })
})
