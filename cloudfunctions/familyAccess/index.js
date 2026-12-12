const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const TARGETS = {
  report: 'reports',
  post: 'posts'
}

async function getFamilyId(openid) {
  const result = await db.collection('family_access').doc(openid).get()
  const familyId = result.data && result.data.familyId
  if (!familyId) throw new Error('请先加入家庭后再操作')
  return familyId
}

async function changeLike(openid, event) {
  const collectionName = TARGETS[event.targetType]
  const targetId = String(event.targetId || '').trim()
  const delta = Number(event.delta)

  if (!collectionName) throw new Error('不支持的点赞类型')
  if (!targetId) throw new Error('缺少内容编号')
  if (delta !== 1 && delta !== -1) throw new Error('点赞操作无效')

  const familyId = await getFamilyId(openid)
  const result = await db.collection(collectionName).where({
    _id: targetId,
    familyId
  }).limit(1).get()
  const record = result.data && result.data[0]
  if (!record) throw new Error('内容不存在或不属于当前家庭')

  const currentLikes = Math.max(0, Number(record.likes) || 0)
  if (delta < 0 && currentLikes === 0) {
    return { success: true, likes: 0 }
  }

  const likes = currentLikes + delta
  await db.collection(collectionName).doc(record._id).update({
    data: { likes }
  })
  return { success: true, likes }
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, message: '无法识别当前用户' }

  try {
    if (event.action === 'changeLike') return await changeLike(openid, event)
    return { success: false, message: '未知的互动操作' }
  } catch (error) {
    console.error('familyInteractions failed:', error)
    return { success: false, message: error.message || '操作失败，请稍后重试' }
  }
}
