const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const COLLECTIONS = { report: 'reports', post: 'posts', comment: 'comments', supplySuggestion: 'supply_suggestions' }

async function getRecord(type, id) {
  const collection = COLLECTIONS[type]
  if (!collection) return null
  try {
    const result = await db.collection(collection).doc(id).get()
    return result.data || null
  } catch (error) {
    return null
  }
}

async function getParentFamilyId(comment) {
  if (comment.reportId) {
    const report = await getRecord('report', comment.reportId)
    return report && report.familyId || ''
  }
  if (comment.postId) {
    const post = await getRecord('post', comment.postId)
    return post && post.familyId || ''
  }
  return ''
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, urls: {} }

  try {
    const membershipResult = await db.collection('family_members').where({ openid }).limit(100).get()
    const familyIds = new Set((membershipResult.data || []).map(item => item.familyId).filter(Boolean))
    if (!familyIds.size) return { success: true, urls: {} }

    const records = Array.isArray(event.records) ? event.records.slice(0, 100) : []
    const fileIDs = new Set()

    for (const ref of records) {
      if (ref && ref.type === 'member' && typeof ref.id === 'string') {
        const memberResult = await db.collection('family_members').where({ openid: ref.id }).limit(100).get()
        const member = (memberResult.data || []).find(item => familyIds.has(item.familyId))
        const avatar = member && member.avatarUrl
        if (typeof avatar === 'string' && avatar.indexOf('cloud://') === 0) fileIDs.add(avatar)
        continue
      }
      if (!ref || !COLLECTIONS[ref.type] || !ref.id || typeof ref.id !== 'string') continue
      const row = await getRecord(ref.type, ref.id)
      if (!row) continue

      let familyId = row.familyId || ''
      if (ref.type === 'comment') familyId = await getParentFamilyId(row)
      if (!familyIds.has(familyId)) continue

      const images = Array.isArray(row.images) ? row.images : []
      images.forEach(id => { if (typeof id === 'string' && id.indexOf('cloud://') === 0) fileIDs.add(id) })
      if (typeof row.image === 'string' && row.image.indexOf('cloud://') === 0) fileIDs.add(row.image)
      if (typeof row.avatarUrl === 'string' && row.avatarUrl.indexOf('cloud://') === 0) fileIDs.add(row.avatarUrl)
    }

    const urls = {}
    const allFileIDs = Array.from(fileIDs).slice(0, 200)
    for (let index = 0; index < allFileIDs.length; index += 50) {
      const result = await cloud.getTempFileURL({ fileList: allFileIDs.slice(index, index + 50) })
      ;(result.fileList || []).forEach(file => {
        if (file.status === 0 && file.tempFileURL) urls[file.fileID] = file.tempFileURL
      })
    }
    return { success: true, urls }
  } catch (error) {
    console.error('getFamilyMedia failed:', error)
    return { success: false, urls: {} }
  }
}
