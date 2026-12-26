// Each simulated fixture owns its own scoreboard. Use calendar periods in India.
export function rankingScope(period, game, now = Date.now()) {
  if (period === 'all') return ['1', []]
  if (period === 'season') {
    const first = Math.floor((game - 1) / 10) * 10 + 1
    return ['p.game BETWEEN ? AND ?', [first, first + 9]]
  }
  if (period === 'week' || period === 'month') {
    const offset = 330 * 60000
    const start = new Date(now + offset)
    start.setUTCHours(0, 0, 0, 0)
    start.setUTCDate(period === 'month' ? 1 : start.getUTCDate() - (start.getUTCDay() + 6) % 7)
    return ['s.at >= ?', [start.getTime() - offset]]
  }
  return ['p.game=?', [game]]
}
