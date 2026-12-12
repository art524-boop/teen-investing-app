// A small router with the same API as the parts of react-router-dom this app uses
// (BrowserRouter, Routes/Route with layout routes and :params, Outlet, Navigate, Link, NavLink,
// useLocation, useNavigate, useParams, useSearchParams). Stage 8: it saves about 20 KB of
// compressed JavaScript on the first screen.
import {
  Children, createContext, isValidElement, useCallback, useContext, useEffect, useMemo, useState,
  type AnchorHTMLAttributes, type MouseEvent, type ReactElement, type ReactNode,
} from 'react'

export interface Location { pathname: string; search: string; hash: string }
interface NavOpts { replace?: boolean }
type NavigateFn = (to: string | number, opts?: NavOpts) => void

const read = (): Location => ({ pathname: window.location.pathname, search: window.location.search, hash: window.location.hash })
const RouterCtx = createContext<{ location: Location; navigate: NavigateFn } | null>(null)
const RouteCtx = createContext<{ params: Record<string, string>; outlet: ReactNode }>({ params: {}, outlet: null })

export function BrowserRouter({ children }: { children: ReactNode }) {
  const [location, setLocation] = useState<Location>(read)
  useEffect(() => {
    const onPop = () => setLocation(read())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])
  const navigate = useCallback<NavigateFn>((to, opts) => {
    if (typeof to === 'number') { window.history.go(to); return }
    const url = new URL(to, window.location.href)
    const next = url.pathname + url.search + url.hash
    if (next === window.location.pathname + window.location.search + window.location.hash && !opts?.replace) return
    // idx: how many app screens are behind this one (Back can go back inside the app when > 0).
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (opts?.replace) window.history.replaceState({ idx }, '', next)
    else { window.history.pushState({ idx: idx + 1 }, '', next); window.scrollTo(0, 0) }
    setLocation(read())
  }, [])
  const value = useMemo(() => ({ location, navigate }), [location, navigate])
  return <RouterCtx.Provider value={value}>{children}</RouterCtx.Provider>
}

function useRouter() {
  const r = useContext(RouterCtx)
  if (!r) throw new Error('Router hooks need <BrowserRouter>')
  return r
}
export const useLocation = () => useRouter().location
export const useNavigate = () => useRouter().navigate
export const useParams = <T extends Record<string, string> = Record<string, string>>() => useContext(RouteCtx).params as Partial<T>

export function useSearchParams(): [URLSearchParams, (next: URLSearchParams | ((p: URLSearchParams) => URLSearchParams), opts?: NavOpts) => void] {
  const { location, navigate } = useRouter()
  const params = useMemo(() => new URLSearchParams(location.search), [location.search])
  const set = useCallback((next: URLSearchParams | ((p: URLSearchParams) => URLSearchParams), opts?: NavOpts) => {
    const p = typeof next === 'function' ? next(new URLSearchParams(window.location.search)) : next
    const q = p.toString()
    navigate(window.location.pathname + (q ? `?${q}` : '') + window.location.hash, opts)
  }, [navigate])
  return [params, set]
}

// ---- routes ----
interface RouteProps { path?: string; element?: ReactNode; children?: ReactNode }
export function Route(_: RouteProps): ReactElement | null { return null } // read by <Routes>

interface Flat { path: string; element: ReactNode; layouts: ReactNode[]; order: number }
function flatten(children: ReactNode, layouts: ReactNode[] = [], out: Flat[] = []): Flat[] {
  Children.forEach(children, (c) => {
    if (!isValidElement<RouteProps>(c)) return
    const { path, element, children: kids } = c.props
    if (path == null) flatten(kids, [...layouts, element], out)
    else out.push({ path, element, layouts, order: out.length })
  })
  return out
}
function match(pattern: string, pathname: string): { params: Record<string, string>; score: number } | null {
  if (pattern === '*') return { params: {}, score: 0 }
  const a = pattern.split('/').filter(Boolean)
  const b = pathname.split('/').filter(Boolean)
  if (a.length !== b.length) return null
  const params: Record<string, string> = {}
  let score = 1
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) { params[a[i].slice(1)] = decodeURIComponent(b[i]); score += 2 }
    else if (a[i] === b[i]) score += 3
    else return null
  }
  return { params, score }
}

export function Routes({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  const routes = useMemo(() => flatten(children), [children])
  let best: { r: Flat; params: Record<string, string>; score: number } | null = null
  for (const r of routes) {
    const m = match(r.path, pathname)
    if (m && (!best || m.score > best.score)) best = { r, ...m }
  }
  if (!best) return null
  const { r, params } = best
  // Layout routes wrap the page through <Outlet />; the same layout stays mounted between its pages.
  let node: ReactNode = <RouteCtx.Provider value={{ params, outlet: null }}>{r.element}</RouteCtx.Provider>
  for (let i = r.layouts.length - 1; i >= 0; i--) {
    node = <RouteCtx.Provider value={{ params, outlet: node }}>{r.layouts[i]}</RouteCtx.Provider>
  }
  return node
}
export function Outlet() { return <>{useContext(RouteCtx).outlet}</> }

export function Navigate({ to, replace }: { to: string; replace?: boolean }) {
  const navigate = useNavigate()
  useEffect(() => { navigate(to, { replace }) }, [navigate, to, replace])
  return null
}

// ---- links ----
type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { to: string; replace?: boolean }
function useLinkClick(to: string, replace: boolean | undefined, onClick: LinkProps['onClick'], target: string | undefined) {
  const navigate = useNavigate()
  return (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e)
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || (target && target !== '_self')) return
    e.preventDefault()
    navigate(to, { replace })
  }
}
export function Link({ to, replace, onClick, target, ...rest }: LinkProps) {
  const click = useLinkClick(to, replace, onClick, target)
  return <a href={to} target={target} onClick={click} {...rest} />
}
export function NavLink({ to, end, className, onClick, target, replace, ...rest }: LinkProps & { end?: boolean }) {
  const { pathname } = useLocation()
  const click = useLinkClick(to, replace, onClick, target)
  const active = pathname === to || (!end && pathname.startsWith(to.endsWith('/') ? to : `${to}/`))
  return <a href={to} target={target} onClick={click} className={[className, active ? 'active' : ''].filter(Boolean).join(' ') || undefined}
    aria-current={active ? 'page' : undefined} {...rest} />
}
