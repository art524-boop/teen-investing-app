import { useInvest, useTick } from '../lib/investData'

/** The market clock, ticking once a second (server time offset applied). */
export function useMarketNow() {
  const { market } = useInvest()
  useTick(1000)
  const now = Date.now() + market.offset
  const open = market.open ? !market.closesAt || now < market.closesAt : now >= market.nextOpen
  return { now, open, untilOpen: Math.max(0, market.nextOpen - now), nextOpen: market.nextOpen }
}
