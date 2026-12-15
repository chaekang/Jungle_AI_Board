import { useEffect, useState } from "react"
import type { SubmitEvent } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { checkEmail, getCurrentUser, getGoogleLoginUrl, login, logout, register } from "./api"
import LoginPanel from "./components/LoginPanel"
import SignupPanel from "./components/SignupPanel"
import "./styles/auth-page.css"
import type { PublicUser } from "./types"

type AuthLocationState = {
  redirectTo?: string
}

function getSafeRedirectPath(redirectTo?: string) {
  if (!redirectTo || !/^\/(?![/\\])/.test(redirectTo) || /[\n\r\t]/.test(redirectTo)) {
    return "/"
  }

  return redirectTo
}

function getGoogleLoginFeedback(reason: string | null) {
  switch (reason) {
    case "google-unconfigured":
      return "이 서버에 Google 로그인 설정이 아직 없습니다. 이메일로 로그인할 수 있습니다."
    case "google-cancelled":
      return "Google 로그인을 취소했습니다."
    case "google":
      return "Google 로그인에 실패했습니다. 처음부터 다시 시도해 주세요."
    default:
      return ""
  }
}

export default function AuthPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const params = new URLSearchParams(location.search)
  const redirectPath = getSafeRedirectPath(
    (location.state as AuthLocationState | null)?.redirectTo ?? params.get("redirectTo") ?? undefined,
  )
  const googleLoginFeedback = getGoogleLoginFeedback(params.get("oauthError"))
  const [mode, setMode] = useState<"login" | "signup">("login")
  const [registerName, setRegisterName] = useState("")
  const [registerEmail, setRegisterEmail] = useState("")
  const [registerPassword, setRegisterPassword] = useState("")
  const [registerPasswordConfirm, setRegisterPasswordConfirm] = useState("")
  const [loginEmail, setLoginEmail] = useState("")
  const [loginPassword, setLoginPassword] = useState("")
  const [checkedEmail, setCheckedEmail] = useState("")
  const [isEmailChecked, setIsEmailChecked] = useState(false)
  const [isEmailAvailable, setIsEmailAvailable] = useState(false)
  const [currentUser, setCurrentUser] = useState<PublicUser | null>(null)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    let isMounted = true

    async function loadCurrentUser() {
      try {
        const user = await getCurrentUser()

        if (isMounted) {
          setCurrentUser(user)
        }
      } catch {
        if (isMounted) {
          setCurrentUser(null)
        }
      }
    }

    void loadCurrentUser()

    return () => {
      isMounted = false
    }
  }, [])

  async function handleRegister(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage("")
    setError("")

    if (registerPassword !== registerPasswordConfirm) {
      setError("Passwords do not match.")
      return
    }

    const normalizedEmail = registerEmail.trim()
    if (!isEmailChecked || checkedEmail !== normalizedEmail) {
      setError("Check email availability before signing up.")
      return
    }

    if (!isEmailAvailable) {
      setError("This email is already in use.")
      return
    }

    try {
      const user = await register({
        email: normalizedEmail,
        password: registerPassword,
        nickname: registerName,
      })

      setMessage(`Account created for ${user.nickname}. Please log in.`)
      setLoginEmail(normalizedEmail)
      setRegisterName("")
      setRegisterEmail("")
      setRegisterPassword("")
      setRegisterPasswordConfirm("")
      setCheckedEmail("")
      setIsEmailChecked(false)
      setIsEmailAvailable(false)
      setMode("login")
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed.")
    }
  }

  async function handleLogin(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault()
    setMessage("")
    setError("")

    try {
      const result = await login({
        email: loginEmail,
        password: loginPassword,
      })

      setCurrentUser(result.user)
      setMessage(`Signed in as ${result.user.nickname}.`)
      setLoginPassword("")
      navigate(redirectPath, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed.")
    }
  }

  async function handleDuplicateCheck() {
    setMessage("")
    setError("")
    const email = registerEmail.trim()

    if (!email) {
      setError("Enter an email before checking availability.")
      setCheckedEmail("")
      setIsEmailChecked(false)
      setIsEmailAvailable(false)
      return
    }

    try {
      const result = await checkEmail(email)
      setCheckedEmail(email)
      setIsEmailChecked(true)

      if (result.available) {
        setIsEmailAvailable(true)
        setMessage("This email is available.")
      } else {
        setIsEmailAvailable(false)
        setError("This email is already in use.")
      }
    } catch (err) {
      setCheckedEmail("")
      setIsEmailChecked(false)
      setIsEmailAvailable(false)
      setError(err instanceof Error ? err.message : "Email check failed.")
    }
  }

  function handleRegisterEmailChange(value: string) {
    setRegisterEmail(value)
    setCheckedEmail("")
    setIsEmailAvailable(false)
    setMessage("")
    setError("")
  }

  async function handleLogout() {
    try {
      await logout()
    } finally {
      setCurrentUser(null)
      setMessage("Signed out.")
      setError("")
    }
  }

  function handleGoogleLogin() {
    window.location.assign(getGoogleLoginUrl(redirectPath))
  }

  const feedbackError = error || (!message && mode === "login" ? googleLoginFeedback : "")

  return (
    <main className="auth-page">
      <div className="auth-layout">
        <header className="auth-brand">
          <p className="brand-kicker">뮤지컬 좌석 후기</p>
          <h1>커튼콜 시트</h1>
          <p className="brand-copy">
            좌석 후기를 기록하고 나만의 관극 경험을 이어가세요.
          </p>
          <button type="button" className="auth-home-button" onClick={() => navigate("/")}>
            Home
          </button>

          {currentUser ? (
            <div className="auth-current-user">
              <span>{currentUser.nickname} is signed in</span>
              <button type="button" className="auth-link-button logout-link" onClick={handleLogout}>
                LOG OUT
              </button>
            </div>
          ) : null}
        </header>

        <div className="auth-panel-area">
          {mode === "login" ? (
            <LoginPanel
              email={loginEmail}
              onChangeEmail={setLoginEmail}
              onChangePassword={setLoginPassword}
              onGoogleLogin={handleGoogleLogin}
              onShowSignup={() => {
                setMessage("")
                setError("")
                setMode("signup")
              }}
              onSubmit={handleLogin}
              password={loginPassword}
            />
          ) : (
            <SignupPanel
              email={registerEmail}
              name={registerName}
              onChangeEmail={handleRegisterEmailChange}
              onChangeName={setRegisterName}
              onChangePassword={setRegisterPassword}
              onChangePasswordConfirm={setRegisterPasswordConfirm}
              onCheckDuplicate={handleDuplicateCheck}
              onShowLogin={() => {
                setMessage("")
                setError("")
                setMode("login")
              }}
              onSubmit={handleRegister}
              password={registerPassword}
              passwordConfirm={registerPasswordConfirm}
            />
          )}

          {message ? <p className="feedback success-feedback">{message}</p> : null}
          {feedbackError ? <p className="feedback error-feedback" role="alert">{feedbackError}</p> : null}
        </div>
      </div>
    </main>
  )
}
