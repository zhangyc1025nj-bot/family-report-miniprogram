// Resolve this account's family membership and repair missing familyId values
// when the account owns a matching family document.
function resolveFamilyMembership(db, openid, cachedFamilyId) {
  return db.collection('family_members').where({ openid }).get().then(result => {
    const rows = result.data || []
    const validRows = rows.filter(row => row.familyId)
    if (validRows.length) {
      const matched = cachedFamilyId && validRows.find(row => row.familyId === cachedFamilyId)
      const familyId = (matched || validRows[0]).familyId
      const orphanRows = rows.filter(row => !row.familyId)
      return Promise.all(orphanRows.map(row => db.collection('family_members').doc(row._id).update({ data: { familyId } })))
        .then(() => ({ rows, familyId, orphanRows: [] }))
    }
    if (!rows.length) return { rows: [], familyId: '', orphanRows: [] }

    return db.collection('families').where({ creator: openid }).get().then(familyResult => {
      const family = (familyResult.data || []).find(item => item.familyId)
      if (!family) return { rows, familyId: '', orphanRows: rows }
      return Promise.all(rows.map(row => db.collection('family_members').doc(row._id).update({
        data: { familyId: family.familyId }
      }))).then(() => ({ rows, familyId: family.familyId, orphanRows: [] }))
    })
  })
}

module.exports = { resolveFamilyMembership }
