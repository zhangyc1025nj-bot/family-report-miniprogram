// The server derives family membership from authenticated OpenID. The cached
// family ID is only a preference for accounts that have legacy memberships.
function resolveFamilyMembership(db, openid, cachedFamilyId) {
  if (!openid) return Promise.resolve({ rows: [], familyId: '', orphanRows: [] })
  return wx.cloud.callFunction({
    name: 'familyAccess',
    data: { action: 'context', familyId: cachedFamilyId || '' }
  }).then(result => {
    const context = result && result.result
    if (!context || !context.success) throw new Error((context && context.message) || '无法读取家庭成员关系')
    return {
      rows: context.ownRows || context.rows || [],
      familyId: context.familyId || '',
      orphanRows: context.orphanRows || [],
      family: context.family || null,
      members: context.rows || []
    }
  })
}

module.exports = { resolveFamilyMembership }
