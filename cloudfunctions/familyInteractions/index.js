const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const TARGETS = {
  report: 'reports',
  post: 'posts'
}

async function ensurePrivateLikeCollection() {
  try {
    await db.createCollection('user_likes')
  } catch (error) {
    const message = String(error && error.message || '')
    if (!/exist|already|重复|已存在/i.test(message)) throw error
  }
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
    await ensurePrivateLikeCollection()
    await updatePrivateLike(openid, familyId, event.targetType, targetId, false)
    return { success: true, likes: 0 }
  }

  const likes = currentLikes + delta
  await db.collection(collectionName).doc(record._id).update({
    data: { likes }
  })
  await updatePrivateLike(openid, familyId, event.targetType, targetId, delta > 0)
  return { success: true, likes }
}

// A private index of the current user's likes. All reads are scoped to the
// authenticated OPENID inside this cloud function; clients cannot choose it.
async function updatePrivateLike(openid, familyId, targetType, targetId, liked) {
  await ensurePrivateLikeCollection()
  const existing = await db.collection('user_likes').where({ actorOpenid: openid }).limit(1000).get()
  const rows = (existing.data || []).filter(item => item.familyId === familyId && item.targetType === targetType && item.targetId === targetId)

  if (liked && !rows.length) {
    await db.collection('user_likes').add({ data: {
      actorOpenid: openid,
      familyId,
      targetType,
      targetId,
      _openid: openid,
      createTime: db.serverDate()
    } })
  } else if (!liked && rows.length) {
    await Promise.all(rows.map(item => db.collection('user_likes').doc(item._id).remove()))
  }
}

async function listMyLikes(openid) {
  await ensurePrivateLikeCollection()
  const familyId = await getFamilyId(openid)
  const result = await db.collection('user_likes').where({ actorOpenid: openid }).limit(1000).get()
  const likes = (result.data || []).filter(item => item.familyId === familyId)
    .sort((a, b) => new Date(b.createTime || 0).getTime() - new Date(a.createTime || 0).getTime()).slice(0, 100)
  const groups = { post: [], report: [] }
  likes.forEach(item => {
    if (groups[item.targetType] && item.targetId) groups[item.targetType].push(item)
  })

  const contentById = { post: {}, report: {} }
  await Promise.all(['post', 'report'].map(async type => {
    const ids = Array.from(new Set(groups[type].map(item => item.targetId))).slice(0, 100)
    if (!ids.length) return
    const collectionName = TARGETS[type]
    const items = await db.collection(collectionName).where({
      familyId,
      _id: db.command.in(ids)
    }).limit(100).get()
    ;(items.data || []).forEach(item => { contentById[type][item._id] = item })
  }))

  return {
    success: true,
    items: likes.map(item => {
      const content = contentById[item.targetType] && contentById[item.targetType][item.targetId]
      return content ? Object.assign({}, content, { kind: item.targetType, likedAt: item.createTime }) : null
    }).filter(Boolean)
  }
}

async function createLikeNotice(openid, event) {
  const collectionName = TARGETS[event.targetType]
  const targetId = String(event.targetId || '').trim()
  if (!collectionName || !targetId) throw new Error('点赞提醒目标无效')

  const familyId = await getFamilyId(openid)
  const result = await db.collection(collectionName).where({ _id: targetId, familyId }).limit(1).get()
  const target = result.data && result.data[0]
  if (!target) throw new Error('提醒目标不存在或不属于当前家庭')
  const recipientOpenid = target._openid || ''
  if (!recipientOpenid || recipientOpenid === openid) return { success: true, skipped: true }

  await db.collection('message_likes').add({ data: {
    targetType: event.targetType,
    targetId,
    recipientOpenid,
    nickName: String(event.nickName || '家人').trim().slice(0, 40) || '家人',
    actionType: 'like',
    content: '觉得很赞',
    isRead: false,
    _openid: openid,
    createTime: db.serverDate()
  } })
  return { success: true }
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, message: '无法识别当前用户' }

  try {
    if (event.action === 'changeLike') return await changeLike(openid, event)
    if (event.action === 'listMyLikes') return await listMyLikes(openid)
    if (event.action === 'createLikeNotice') return await createLikeNotice(openid, event)
    return { success: false, message: '未知的互动操作' }
  } catch (error) {
    console.error('familyInteractions failed:', error)
    return { success: false, message: error.message || '操作失败，请稍后重试' }
  }
}
