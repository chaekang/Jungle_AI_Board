import { useEffect, useState, type FormEvent } from "react"
import { Link, useSearchParams } from "react-router-dom"
import { getCurrentUser, logout } from "../auth/api"
import { getPerformances, getTheaters } from "../reviews/api"
import { getCanonicalTheaterName } from "../reviews/theater-seat-map-index"
import { searchCatalog, type SearchCatalog } from "./catalog-search"
import "./search-page.css"

function SearchResults({ query }: { query: string }) {
  const [catalog, setCatalog] = useState<SearchCatalog | "error" | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true

    Promise.all([getTheaters(), getPerformances()]).then(
      ([theaters, performances]) => {
        if (active) setCatalog({ theaters, performances })
      },
      () => {
        if (active) setCatalog("error")
      },
    )

    return () => { active = false }
  }, [attempt])

  if (catalog === null) return <p className="home-search-message" role="status">검색 중입니다.</p>

  if (catalog === "error") {
    return (
      <div className="home-search-message">
        <p role="alert">공연과 극장 정보를 불러오지 못했습니다.</p>
        <button type="button" onClick={() => {
          setCatalog(null)
          setAttempt(attempt + 1)
        }}>
          다시 시도
        </button>
      </div>
    )
  }

  const { theaters, performances } = searchCatalog(catalog, query)
  const resultCount = theaters.length + performances.length

  if (!resultCount) {
    return <p className="home-search-message" role="status">‘{query}’에 해당하는 공연이나 극장이 없습니다.</p>
  }

  return (
    <div className="home-search-results">
      <p className="home-search-summary" role="status">‘{query}’ 검색 결과 {resultCount}건</p>
      {performances.length > 0 && (
        <section aria-labelledby="home-performance-results">
          <h2 id="home-performance-results">공연</h2>
          <ul>
            {performances.map((performance) => (
              <li key={performance.id}>
                <Link to={`/theaters/${performance.theaterId}?musicalId=${performance.musicalId}`}>
                  <span>
                    <strong>{performance.musicalTitle}</strong>
                    <span className="home-search-result-detail">{getCanonicalTheaterName(performance.theaterName)}</span>
                  </span>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {theaters.length > 0 && (
        <section aria-labelledby="home-theater-results">
          <h2 id="home-theater-results">극장</h2>
          <ul>
            {theaters.map((theater) => (
              <li key={theater.id}>
                <Link to={`/theaters/${theater.id}`}>
                  <strong>{theater.name}</strong>
                  <span aria-hidden="true">→</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const query = searchParams.get("q")?.trim() ?? ""
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isLoggingOut, setIsLoggingOut] = useState(false)
  const [accountError, setAccountError] = useState("")

  useEffect(() => {
    let active = true

    void getCurrentUser().then(() => {
      if (active) setIsAuthenticated(true)
    }).catch(() => undefined)

    return () => { active = false }
  }, [])

  async function handleLogout() {
    setAccountError("")
    setIsLoggingOut(true)

    try {
      await logout()
      setIsAuthenticated(false)
    } catch {
      setAccountError("로그아웃하지 못했습니다. 다시 시도해 주세요.")
    } finally {
      setIsLoggingOut(false)
    }
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const term = String(new FormData(event.currentTarget).get("q") ?? "").trim()

    if (term !== query) setSearchParams(term ? { q: term } : {})
  }

  return (
    <main className="home-search-page">
      <header className="home-search-header">
        <Link className="home-search-brand" to="/">커튼콜 시트</Link>
        <nav aria-label="계정 및 후기 작성">
          <Link to="/reviews/new">후기 작성</Link>
          {isAuthenticated ? (
            <button type="button" onClick={handleLogout} disabled={isLoggingOut}>로그아웃</button>
          ) : (
            <Link to="/auth" state={{ redirectTo: `/${query ? `?${searchParams.toString()}` : ""}` }}>로그인</Link>
          )}
        </nav>
      </header>
      {accountError && <p className="home-search-account-error" role="alert">{accountError}</p>}

      <section className={`home-search-content${query ? " home-search-content--results" : ""}`}>
        <h1>공연과 극장 검색</h1>
        <form key={query} className="home-search-form" role="search" onSubmit={handleSearch}>
          <input
            type="search"
            name="q"
            aria-label="공연명 또는 극장명"
            placeholder="공연명 또는 극장명을 입력하세요"
            defaultValue={query}
          />
          <button type="submit">검색</button>
        </form>
        {query && <SearchResults query={query} />}
      </section>
    </main>
  )
}
