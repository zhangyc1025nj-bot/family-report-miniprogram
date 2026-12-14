const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function getFamilyId(openid) {
  const result = await db.collection('family_access').doc(openid).get()
  const familyId = result.data && result.data.familyId
  if (!familyId) throw new Error('请先加入家庭后再操作')
  return familyId
}

function cleanText(value, maxLength) {
  return String(value || '').trim().slice(0, maxLength)
}

function cleanImages(value, maxCount) {
  if (!Array.isArray(value)) return []
  return value.slice(0, maxCount).filter(item => typeof item === 'string' && item.indexOf('cloud://') === 0).slice(0, maxCount)
}

async function verifyMentionedMembers(familyId, mentions) {
  const openids = Array.from(new Set((mentions || []).map(item => item && item.openid).filter(Boolean))).slice(0, 20)
  if (!openids.length) return
  const result = await db.collection('family_members').where({ familyId, openid: db.command.in(openids) }).limit(100).get()
  const members = new Set((result.data || []).map(item => item.openid))
  if (openids.some(openid => !members.has(openid))) throw new Error('@成员不属于当前家庭，请刷新后重试')
}

async function saveReport(openid, familyId, event) {
  const content = cleanText(event.content, 3000)
  const type = ['status', 'trip', 'mood'].includes(event.type) ? event.type : 'status'
  const mentions = Array.isArray(event.mentions) ? event.mentions.slice(0, 20).map(item => ({
    start: Math.max(0, Number(item.start) || 0),
    end: Math.max(0, Number(item.end) || 0),
    openid: cleanText(item.openid, 128),
    nickName: cleanText(item.nickName, 40)
  })).filter(item => item.openid) : []
  await verifyMentionedMembers(familyId, mentions)
  const mentionedOpenids = Array.from(new Set(mentions.map(item => item.openid)))
  const data = {
    type,
    familyId,
    content,
    nickName: cleanText(event.nickName, 40) || '家人',
    location: cleanText(event.location, 200),
    latitude: Number(event.latitude) || 0,
    longitude: Number(event.longitude) || 0,
    images: cleanImages(event.images, 3),
    mentions,
    mentionedOpenids
  }
  if (!content) throw new Error('报备内容不能为空')

  const id = cleanText(event.id, 128)
  if (id) {
    const rows = await db.collection('reports').where({ _id: id, familyId }).limit(1).get()
    const record = rows.data && rows.data[0]
    if (!record || record._openid !== openid) throw new Error('只能修改自己发布且属于当前家庭的报备')
    await db.collection('reports').doc(id).update({ data })
    return { success: true, id, mode: 'update' }
  }

  data._openid = openid
  data.likes = 0
  data.createTime = db.serverDate()
  const result = await db.collection('reports').add({ data })
  return { success: true, id: result._id, mode: 'create' }
}

async function deleteReport(openid, familyId, event) {
  const id = cleanText(event.id, 128)
  if (!id) throw new Error('缺少报备编号')
  const rows = await db.collection('reports').where({ _id: id, familyId }).limit(1).get()
  const record = rows.data && rows.data[0]
  if (!record || record._openid !== openid) throw new Error('只能删除自己发布且属于当前家庭的报备')
  await db.collection('reports').doc(id).remove()
  return { success: true }
}

async function createPost(openid, familyId, event) {
  const title = cleanText(event.title, 100)
  const content = cleanText(event.content, 5000)
  if (!title || !content) throw new Error('请填写分享标题和内容')
  const data = {
    title,
    content,
    familyId,
    nickName: cleanText(event.nickName, 40) || '家人',
    images: cleanImages(event.images, 9),
    locationName: cleanText(event.locationName, 200),
    latitude: Number(event.latitude) || 0,
    longitude: Number(event.longitude) || 0,
    likes: 0,
    _openid: openid,
    createTime: db.serverDate()
  }
  const result = await db.collection('posts').add({ data })
  return { success: true, id: result._id }
}

async function createComment(openid, familyId, event) {
  const targetType = event.targetType === 'post' ? 'post' : 'report'
  const targetId = cleanText(event.targetId, 128)
  const content = cleanText(event.content, 2000)
  const image = typeof event.image === 'string' && event.image.indexOf('cloud://') === 0 ? event.image : ''
  if (!targetId || (!content && !image)) throw new Error('请填写评论内容或选择图片')
  const collectionName = targetType === 'post' ? 'posts' : 'reports'
  const result = await db.collection(collectionName).where({ _id: targetId, familyId }).limit(1).get()
  const target = result.data && result.data[0]
  if (!target) throw new Error('内容不存在或不属于当前家庭')

  const data = {
    targetId,
    targetType,
    familyId,
    recipientOpenid: target._openid || '',
    content,
    image,
    nickName: cleanText(event.nickName, 40) || '家人',
    isRead: false,
    _openid: openid,
    createTime: db.serverDate()
  }
  if (targetType === 'post') data.postId = targetId
  else data.reportId = targetId
  const created = await db.collection('comments').add({ data })
  return { success: true, id: created._id }
}

async function deleteComment(openid, familyId, event) {
  const id = cleanText(event.id, 128)
  if (!id) throw new Error('缺少评论编号')
  const rows = await db.collection('comments').where({ _id: id, familyId, _openid: openid }).limit(1).get()
  if (!rows.data || !rows.data.length) throw new Error('只能删除自己发表且属于当前家庭的评论')
  await db.collection('comments').doc(id).remove()
  return { success: true }
}

async function getFamilyHotSearch(familyId, event) {
  const startTime = Number(event.startTime)
  const endTime = Number(event.endTime)
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime || endTime - startTime > 8 * 24 * 60 * 60 * 1000) {
    throw new Error('热搜日期范围无效')
  }

  const start = new Date(startTime)
  const end = new Date(endTime)
  const range = {
    familyId,
    createTime: db.command.gte(start).and(db.command.lt(end))
  }

  async function loadRows(collectionName) {
    const rows = []
    let skip = 0
    while (skip < 500) {
      const result = await db.collection(collectionName)
        .where(range)
        .orderBy('createTime', 'desc')
        .skip(skip)
        .limit(100)
        .get()
      const page = result.data || []
      rows.push.apply(rows, page)
      if (page.length < 100) break
      skip += page.length
    }
    return rows
  }

  const results = await Promise.all([loadRows('reports'), loadRows('posts')])
  const reports = results[0]
  const posts = results[1]
  const reportCounts = {}
  const postCounts = {}

  async function countComments(items, field, counts) {
    const ids = items.map(item => item._id)
    for (let offset = 0; offset < ids.length; offset += 100) {
      const chunk = ids.slice(offset, offset + 100)
      const commentRows = await db.collection('comments')
        .where({ familyId, [field]: db.command.in(chunk) })
        .limit(1000)
        .get()
      ;(commentRows.data || []).forEach(comment => {
        counts[comment[field]] = (counts[comment[field]] || 0) + 1
      })
    }
  }

  await Promise.all([
    countComments(reports, 'reportId', reportCounts),
    countComments(posts, 'postId', postCounts)
  ])

  return {
    success: true,
    reports: reports.map(item => Object.assign({}, item, { commentCount: reportCounts[item._id] || 0 })),
    posts: posts.map(item => Object.assign({}, item, { commentCount: postCounts[item._id] || 0 }))
  }
}

async function getFeedItems(familyId, event) {
  const kind = event.kind === 'post' ? 'post' : 'report'
  const collectionName = kind === 'post' ? 'posts' : 'reports'
  const startTime = Number(event.startTime)
  const endTime = Number(event.endTime)
  if (!Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime <= startTime || endTime - startTime > 2 * 24 * 60 * 60 * 1000) {
    throw new Error('动态日期范围无效')
  }

  const result = await db.collection(collectionName).where({
    familyId,
    createTime: db.command.gte(new Date(startTime)).and(db.command.lt(new Date(endTime)))
  }).orderBy('createTime', 'desc').limit(100).get()
  const items = result.data || []
  const counts = {}

  for (let offset = 0; offset < items.length; offset += 100) {
    const ids = items.slice(offset, offset + 100).map(item => item._id)
    if (!ids.length) continue
    const where = { familyId }
    where[kind === 'post' ? 'postId' : 'reportId'] = db.command.in(ids)
    const comments = await db.collection('comments').where(where).limit(1000).get()
    ;(comments.data || []).forEach(comment => {
      const id = kind === 'post' ? comment.postId : comment.reportId
      counts[id] = (counts[id] || 0) + 1
    })
  }

  return {
    success: true,
    items: items.map(item => Object.assign({}, item, { commentCount: counts[item._id] || 0 }))
  }
}

async function getContentItem(familyId, event) {
  const kind = event.kind === 'post' ? 'post' : 'report'
  const collectionName = kind === 'post' ? 'posts' : 'reports'
  const id = cleanText(event.id, 128)
  if (!id) throw new Error('缺少内容编号')
  const result = await db.collection(collectionName).where({ _id: id, familyId }).limit(1).get()
  const item = result.data && result.data[0]
  if (!item) throw new Error('内容不存在或不属于当前家庭')
  return { success: true, item }
}

async function getContentComments(familyId, event) {
  const kind = event.kind === 'post' ? 'post' : 'report'
  const collectionName = kind === 'post' ? 'posts' : 'reports'
  const id = cleanText(event.id, 128)
  if (!id) throw new Error('缺少内容编号')
  const target = await db.collection(collectionName).where({ _id: id, familyId }).limit(1).get()
  if (!target.data || !target.data.length) throw new Error('内容不存在或不属于当前家庭')
  const where = { familyId }
  where[kind === 'post' ? 'postId' : 'reportId'] = id
  const result = await db.collection('comments').where(where).orderBy('createTime', 'asc').limit(100).get()
  return { success: true, items: result.data || [] }
}

async function loadFamilyRows(collectionName, familyId, whereExtra) {
  const rows = []
  let skip = 0
  while (skip < 1000) {
    const result = await db.collection(collectionName).where(Object.assign({ familyId }, whereExtra || {})).orderBy('createTime', 'desc').skip(skip).limit(100).get()
    const page = result.data || []
    rows.push.apply(rows, page)
    if (page.length < 100) break
    skip += page.length
  }
  return rows
}

async function getSearchItems(familyId) {
  const results = await Promise.all([loadFamilyRows('posts', familyId), loadFamilyRows('reports', familyId)])
  return { success: true, posts: results[0], reports: results[1] }
}

async function getMemberActivities(familyId, event) {
  const openid = cleanText(event.openid, 128)
  const nickName = cleanText(event.nickName, 40)
  if (!openid) throw new Error('缺少家庭成员标识')
  const member = await db.collection('family_members').where({ familyId, openid }).limit(1).get()
  if (!member.data || !member.data.length) throw new Error('该成员不属于当前家庭')

  async function load(collectionName) {
    const byOpenid = await db.collection(collectionName).where({ familyId, _openid: openid }).orderBy('createTime', 'desc').limit(100).get()
    const rows = byOpenid.data || []
    if (!nickName) return rows
    const legacy = await db.collection(collectionName).where({ familyId, nickName }).orderBy('createTime', 'desc').limit(100).get()
    const merged = rows.slice()
    const seen = new Set(rows.map(item => item._id))
    ;(legacy.data || []).forEach(item => {
      if ((!item._openid || item._openid === openid) && !seen.has(item._id)) merged.push(item)
    })
    return merged
  }

  const reportsOnly = event.reportOnly === true
  const postsOnly = event.postsOnly === true
  const results = reportsOnly
    ? [await load('reports'), []]
    : (postsOnly ? [[], await load('posts')] : await Promise.all([load('reports'), load('posts')]))
  return { success: true, reports: results[0], posts: results[1] }
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, message: '无法识别当前用户' }

  try {
    const familyId = await getFamilyId(openid)
    switch (event.action) {
      case 'getHotSearch': return await getFamilyHotSearch(familyId, event)
      case 'getFeedItems': return await getFeedItems(familyId, event)
      case 'getContentItem': return await getContentItem(familyId, event)
      case 'getContentComments': return await getContentComments(familyId, event)
      case 'getSearchItems': return await getSearchItems(familyId)
      case 'getMemberActivities': return await getMemberActivities(familyId, event)
      case 'saveReport': return await saveReport(openid, familyId, event)
      case 'deleteReport': return await deleteReport(openid, familyId, event)
      case 'createPost': return await createPost(openid, familyId, event)
      case 'createComment': return await createComment(openid, familyId, event)
      case 'deleteComment': return await deleteComment(openid, familyId, event)
      default: return { success: false, message: '未知的家庭内容操作' }
    }
  } catch (error) {
    console.error('familyContent failed:', error)
    return { success: false, message: error.message || '家庭内容操作失败，请稍后重试' }
  }
}
