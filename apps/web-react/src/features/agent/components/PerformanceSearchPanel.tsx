import { useEffect, useRef, useState, type FormEvent } from "react"
import { Link } from "react-router-dom"
import { searchPerformances } from "../api"
import type { PerformanceSearchInput, PerformanceSearchResult } from "../types"

const regions = [
  ["", "전국"], ["11", "서울"], ["26", "부산"], ["27", "대구"], ["28", "인천"],
  ["29", "광주"], ["30", "대전"], ["31", "울산"], ["36", "세종"], ["41", "경기"],
  ["51", "강원"], ["43", "충북"], ["44", "충남"], ["52", "전북"], ["46", "전남"],
  ["47", "경북"], ["48", "경남"], ["50", "제주"],
]

const koreanDate = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" })

export default function PerformanceSearchPanel({ onNavigate }: { onNavigate: () => void }) {
  const [input, setInput] = useState<PerformanceSearchInput>(() => ({
    startDate: koreanDate.format(new Date()),
    endDate: koreanDate.format(new Date(Date.now() + 6 * 86_400_000)),
    region: "",
    title: "",
  }))
  const [submitted, setSubmitted] = useState<PerformanceSearchInput | null>(null)
  const [result, setResult] = useState<PerformanceSearchResult | null>(null)
  const [error, setError] = useState("")
  const [isLoading, setIsLoading] = useState(false)
  const currentRequest = useRef<AbortController | null>(null)

  useEffect(() => () => currentRequest.current?.abort(), [])

  async function runSearch(query: PerformanceSearchInput) {
    currentRequest.current?.abort()
    const pending = new AbortController()
    currentRequest.current = pending
    if ((query.page ?? 1) === 1) setResult(null)
    setIsLoading(true)
    setError("")
    try {
      const response = await searchPerformances(query, pending.signal)
      if (pending.signal.aborted) return
      setSubmitted(query)
      setResult((previous) => {
        if (!previous || (query.page ?? 1) === 1) return response
        const seen = new Set(previous.performances.map(({ id }) => id))
        return {
          ...response,
          performances: [...previous.performances, ...response.performances.filter(({ id }) => !seen.has(id))],
        }
      })
    } catch (cause) {
      if (!pending.signal.aborted) {
        setError(cause instanceof Error ? cause.message : "공연 정보를 불러오지 못했어요.")
      }
    } finally {
      if (!pending.signal.aborted) setIsLoading(false)
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const span = Date.parse(input.endDate) - Date.parse(input.startDate)
    if (!Number.isFinite(span) || span < 0 || span >= 31 * 86_400_000) {
      setResult(null)
      setError("종료일은 시작일 이후로 선택해 주세요. 최대 31일까지 검색할 수 있어요.")
      return
    }
    void runSearch({ ...input, title: input.title?.trim(), page: 1 })
  }

  return (
    <div className="seat-assistant-performance">
      <form onSubmit={submit}>
        <label>
          시작일
          <input type="date" required value={input.startDate}
            onChange={(event) => setInput({ ...input, startDate: event.target.value })} />
        </label>
        <label>
          종료일
          <input type="date" required min={input.startDate} value={input.endDate}
            onChange={(event) => setInput({ ...input, endDate: event.target.value })} />
        </label>
        <label>
          지역
          <select value={input.region}
            onChange={(event) => setInput({ ...input, region: event.target.value })}>
            {regions.map(([code, name]) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label>
        <label>
          작품명 (선택)
          <input type="search" value={input.title} maxLength={100}
            onChange={(event) => setInput({ ...input, title: event.target.value })} />
        </label>
        <button type="submit" disabled={isLoading}>뮤지컬 검색</button>
      </form>
      {isLoading && <p role="status">공연을 찾고 있어요.</p>}
      {error && <p role="alert">{error}</p>}
      {result?.performances.length === 0 && <p role="status">이 기간에 검색된 뮤지컬이 없어요.</p>}
      {result && result.performances.length > 0 && (
        <ul className="seat-assistant-performance-results">
          {result.performances.map((item) => {
            const target = item.reviewTarget
            return (
              <li key={item.id}>
                <strong>{item.title}</strong>
                <span>{item.theaterName}</span>
                <span>공연 기간 {item.startDate} ~ {item.endDate}</span>
                <div>
                  <a href={item.sourceUrl} target="_blank" rel="noreferrer">공연 정보 · KOPIS</a>
                  {target && (
                    <Link
                      to={"/theaters/" + target.theaterId + (target.musicalId ? "?musicalId=" + target.musicalId : "")}
                      onClick={onNavigate}
                    >
                      {target.musicalId ? "작품 후기" : "공연장 후기"}
                    </Link>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {submitted && result?.hasNext && (
        <button type="button" disabled={isLoading}
          onClick={() => void runSearch({ ...submitted, page: (submitted.page ?? 1) + 1 })}>
          공연 더 보기
        </button>
      )}
    </div>
  )
}
