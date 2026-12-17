const RenewalLost = require('../models/RenewalLost')
const { STATUSES, SORTERS, buildRenewals, inPeriod } = require('../utils/renewals')

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

// The client sends its local date so "today" matches the user's calendar, not the server's.
const resolveToday = (value) => (DATE_RE.test(value || '') ? value : new Date().toISOString().slice(0, 10))

/**
 * One page of renewals plus the count of every status.
 * Query: status, types (comma separated), days (a number or 'any'), search, page, limit, today.
 */
exports.getRenewals = async (req, res) => {
  try {
    const today = resolveToday(req.query.today)
    const status = STATUSES.includes(req.query.status) ? req.query.status : 'soon'
    const days = req.query.days === 'any' ? null : Math.max(1, parseInt(req.query.days, 10) || 30)
    const types = req.query.types === undefined ? null : new Set(String(req.query.types).split(','))
    const search = String(req.query.search || '').replace(/[\s-]/g, '').toLowerCase()
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10))

    const rows = (await buildRenewals(req.user.id, today)).filter((row) => {
      if (types && !types.has(row.type)) return false
      if (!inPeriod(row, days, today)) return false
      return !search || [row.vehicleNumber, row.name, row.mobile]
        .some((value) => String(value).replace(/[\s-]/g, '').toLowerCase().includes(search))
    })

    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]))
    rows.forEach((row) => { counts[row.status]++ })

    const list = rows.filter((row) => row.status === status).sort(SORTERS[status])
    const pages = Math.max(1, Math.ceil(list.length / limit))
    const page = Math.min(pages, Math.max(1, parseInt(req.query.page, 10) || 1))

    res.status(200).json({
      success: true,
      data: list.slice((page - 1) * limit, page * limit),
      counts,
      pagination: { page, pages, total: list.length, limit }
    })
  } catch (error) {
    console.error('Error fetching renewals:', error)
    res.status(500).json({ success: false, message: 'Failed to fetch renewals' })
  }
}

// Mark a renewal lost. Body: { key, reason, today }
exports.markLost = async (req, res) => {
  try {
    const today = resolveToday(req.body.today)
    const key = String(req.body.key || '')
    const row = (await buildRenewals(req.user.id, today)).find((r) => r.key === key)
    if (!row) return res.status(404).json({ success: false, message: 'Renewal not found' })
    if (row.status === 'renewed') return res.status(400).json({ success: false, message: 'This document is already renewed' })
    if (row.source === 'lead') return res.status(400).json({ success: false, message: 'Change this lead in Lead Management' })

    await RenewalLost.updateOne(
      { userId: req.user.id, key },
      { $set: { reason: String(req.body.reason || '').trim().slice(0, 200), lostOn: today } },
      { upsert: true }
    )
    res.status(200).json({ success: true, message: 'Marked as lost' })
  } catch (error) {
    console.error('Error marking renewal lost:', error)
    res.status(500).json({ success: false, message: 'Failed to mark as lost' })
  }
}

// Undo a lost mark. Body: { key }
exports.reopen = async (req, res) => {
  try {
    const result = await RenewalLost.deleteOne({ userId: req.user.id, key: String(req.body.key || '') })
    if (!result.deletedCount) return res.status(404).json({ success: false, message: 'Renewal not found' })
    res.status(200).json({ success: true, message: 'Renewal reopened' })
  } catch (error) {
    console.error('Error reopening renewal:', error)
    res.status(500).json({ success: false, message: 'Failed to reopen renewal' })
  }
}
