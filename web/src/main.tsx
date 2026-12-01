import { createRoot } from 'react-dom/client'
import { Component, useEffect, useRef, useState, type ReactNode } from 'react'
import { BrowserRouter, Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router'
import './styles.css'
import { api, ApiError, App, useApp, type State } from './api.ts'
import { CirclesIcon, Empty, Icon, Loading } from './ui.tsx'
import { Landing } from './screens/Landing.tsx'
import { Auth, Onboarding, Welcome } from './screens/Start.tsx'
import { Home, Events } from './screens/Home.tsx'
import { CircleList, PersonPage } from './screens/Circles.tsx'
import { Create } from './screens/Create.tsx'
import { EventPage } from './screens/Event.tsx'
import { Invite } from './screens/Invite.tsx'
import { Plans, Profile } from './screens/Profile.tsx'

const Nav = () => <nav className="nav" aria-label="Main">
  <NavLink to="/home"><Icon n="home" />Home</NavLink><NavLink to="/circles"><CirclesIcon />Circles</NavLink>
  <NavLink to="/create" className="make"><span><Icon n="plus" /></span>Create</NavLink>
  <NavLink to="/events"><Icon n="events" />Events</NavLink><NavLink to="/profile"><Icon n="user" />Profile</NavLink>
</nav>
function Private({ children }: { children: ReactNode }) {
  const { state } = useApp(), { pathname } = useLocation()
  if (!state) return <Navigate to="/auth" replace />
  if (!state.me.onboarded) return <Navigate to="/onboarding" replace />
  return <><main className="app fade" key={pathname}>{children}</main><Nav /></>
}
const Toast = ({ m }: { m: string }) => <div className="toast" role="status">{m}</div>
function Root() {
  const [state, set] = useState<State | null | undefined>(), [error, setError] = useState(''), [msg, setMsg] = useState(''), t = useRef(0)
  const refresh = async () => { const s = await api<State | null>('/state'); set(s); return s }
  const load = () => { setError(''); refresh().catch(e => setError(e.message)) }
  useEffect(load, [])
  const toast = (m: string) => { setMsg(m); clearTimeout(t.current); t.current = window.setTimeout(() => setMsg(''), 4200) }
  const attempt = async <T,>(f: () => Promise<T>) => { try { return await f() } catch (e: any) { if (e instanceof ApiError && e.status === 401) set(null); toast(e.message); return undefined } }
  if (state === undefined) return <main className="app bare"><Loading error={error} retry={load} /></main>
  const P = (el: ReactNode) => <Private>{el}</Private>
  return <App.Provider value={{ state, set, refresh, toast, attempt }}><BrowserRouter><Scroll /><Routes>
    <Route path="/" element={state ? <Navigate to="/home" replace /> : <Landing />} />
    <Route path="/welcome" element={<Welcome />} /><Route path="/auth" element={<Auth />} /><Route path="/onboarding" element={<Onboarding />} />
    <Route path="/home" element={P(<Home />)} /><Route path="/circles" element={P(<CircleList />)} /><Route path="/people/:id" element={P(<PersonPage />)} />
    <Route path="/create" element={P(<Create />)} /><Route path="/events" element={P(<Events />)} /><Route path="/events/:id" element={P(<EventPage />)} />
    <Route path="/profile" element={P(<Profile />)} /><Route path="/plans" element={P(<Plans />)} />
    <Route path="/i/:token" element={<main className="app bare"><Invite /></main>} />
    <Route path="*" element={<main className="app bare"><Empty title="Wrong door"><p>There’s no page here.</p><Link className="btn" to="/">Take me home</Link></Empty></main>} />
  </Routes></BrowserRouter>{msg && <Toast m={msg} />}</App.Provider>
}
function Scroll() { const { pathname } = useLocation(); useEffect(() => { void scrollTo(0, 0) }, [pathname]); return null }
class Boundary extends Component<{ children: ReactNode }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  render() { return this.state.bad ? <main className="app bare"><Empty title="Well, that’s awkward"><p>Something broke on this page. Your hangouts are safe.</p><a className="btn" href="/">Start over</a></Empty></main> : this.props.children }
}
createRoot(document.getElementById('root')!).render(<Boundary><Root /></Boundary>)
