const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

async function getAll(collectionName, filter) {
  const db = cloud.database()
  const all = []
  let skip = 0
  while (true) {
    let query = db.collection(collectionName)
    if (filter && Object.keys(filter).length) query = query.where(filter)
    const res = await query.skip(skip).limit(100).get()
    const rows = res.data || []
    all.push.apply(all, rows)
    if (rows.length < 100) break
    skip += rows.length
  }
  return all
}

function toTime(value) {
  const time = value ? new Date(value).getTime() : 0
  return isNaN(time) ? 0 : time
}

function formatTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (isNaN(date.getTime())) return ''
  const month = date.getMonth() + 1
  const day = date.getDate()
  const hour = `${date.getHours()}`.padStart(2, '0')
  const minute = `${date.getMinutes()}`.padStart(2, '0')
  return `${month}月${day}日 ${hour}:${minute}`
}

function getCommentTarget(item, postMap, reportMap) {
  const isPostComment = item.targetType === 'post' || !!item.postId
  const targetId = isPostComment
    ? (item.postId || item.targetId || '')
    : (item.reportId || item.targetId || '')
  const target = isPostComment ? postMap[targetId] : reportMap[targetId]
  return {
    isPostComment,
    targetId,
    target,
    recipientOpenid: item.recipientOpenid || item.toOpenid || (target && target._openid) || ''
  }
}

async function loadDataForUser(openid) {
  const [comments, reports, posts, likes] = await Promise.all([
    getAll('comments'),
    getAll('reports'),
    getAll('posts'),
    getAll('message_likes', { recipientOpenid: openid })
  ])
  const reportMap = {}
  const postMap = {}
  reports.forEach(item => { reportMap[item._id] = item })
  posts.forEach(item => { postMap[item._id] = item })

  const messages = []
  const commentsToMark = []

  comments.forEach(item => {
    const route = getCommentTarget(item, postMap, reportMap)
    const { isPostComment, target, recipientOpenid } = route
    const authorOpenid = item._openid || ''
    if (!route.targetId || recipientOpenid !== openid || authorOpenid === openid) return

    messages.push({
      _id: item._id,
      targetId: route.targetId,
      targetType: isPostComment ? 'post' : 'report',
      reportId: isPostComment ? '' : route.targetId,
      postId: isPostComment ? route.targetId : '',
      nickName: item.nickName || '家人',
      actionType: 'comment',
      content: item.content || '',
      createTime: item.createTime,
      timeText: formatTime(item.createTime),
      isRead: item.isRead === true
    })
    if (item.isRead !== true) commentsToMark.push({ item, recipientOpenid })
  })

  likes.forEach(item => {
    messages.push({
      _id: item._id,
      targetId: item.targetId,
      targetType: item.targetType || 'report',
      nickName: item.nickName || '家人',
      actionType: 'like',
      content: item.content || '觉得很赞',
      createTime: item.createTime,
      timeText: formatTime(item.createTime),
      isRead: item.isRead === true
    })
  })

  // 旧版只保存 likes 总数，没有逐条点赞记录；保留旧消息展示，但不把旧数据算成新未读。
  const notifiedTargetIds = {}
  likes.forEach(item => { notifiedTargetIds[`${item.targetType || 'report'}_${item.targetId}`] = true })
  reports.forEach(item => {
    if (item._openid !== openid || !(Number(item.likes) > 0)) return
    const targetType = 'report'
    if (notifiedTargetIds[`${targetType}_${item._id}`]) return
    messages.push({
      _id: `legacy_${targetType}_${item._id}`,
      targetId: item._id,
      targetType,
      nickName: '家人',
      actionType: 'like',
      content: '觉得很赞',
      createTime: item.createTime,
      timeText: formatTime(item.createTime),
      isRead: true
    })
  })
  posts.forEach(item => {
    if (item._openid !== openid || !(Number(item.likes) > 0)) return
    const targetType = 'post'
    if (notifiedTargetIds[`${targetType}_${item._id}`]) return
    messages.push({
      _id: `legacy_${targetType}_${item._id}`,
      targetId: item._id,
      targetType,
      nickName: '家人',
      actionType: 'like',
      content: '觉得很赞',
      createTime: item.createTime,
      timeText: formatTime(item.createTime),
      isRead: true
    })
  })

  const db = cloud.database()
  const updates = []
  commentsToMark.forEach(({ item, recipientOpenid }) => {
    const data = { isRead: true }
    if (!item.recipientOpenid) data.recipientOpenid = recipientOpenid
    if (!item.targetType) data.targetType = item.postId ? 'post' : 'report'
    if (!item.targetId) data.targetId = item.postId || item.reportId || ''
    updates.push(db.collection('comments').doc(item._id).update({ data }))
  })
  likes.filter(item => item.isRead !== true).forEach(item => {
    updates.push(db.collection('message_likes').doc(item._id).update({ data: { isRead: true } }))
  })
  if (updates.length) await Promise.all(updates)

  messages.sort((a, b) => toTime(b.createTime) - toTime(a.createTime))
  return messages.slice(0, 100)
}

exports.main = async (event) => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, message: '未获取到当前用户' }

  try {
    if (event.action === 'unreadCount') {
      const [comments, reports, posts, likes] = await Promise.all([
        getAll('comments'),
        getAll('reports'),
        getAll('posts'),
        getAll('message_likes', { recipientOpenid: openid })
      ])
      const reportMap = {}
      const postMap = {}
      reports.forEach(item => { reportMap[item._id] = item })
      posts.forEach(item => { postMap[item._id] = item })
      const unreadCommentRows = comments.filter(item => {
        const route = getCommentTarget(item, postMap, reportMap)
        return !!route.targetId && route.recipientOpenid === openid && item._openid !== openid && item.isRead !== true
      })
      const db = cloud.database()
      const migrateRows = unreadCommentRows.filter(item => item.isRead === undefined || !item.recipientOpenid)
      if (migrateRows.length) {
        await Promise.all(migrateRows.map(item => {
          const route = getCommentTarget(item, postMap, reportMap)
          const targetType = route.isPostComment ? 'post' : 'report'
          return db.collection('comments').doc(item._id).update({
            data: {
              isRead: false,
              recipientOpenid: openid,
              targetType,
              targetId: route.targetId
            }
          })
        }))
      }
      const unreadComments = unreadCommentRows.length
      const unreadLikes = likes.filter(item => item.isRead !== true && item._openid !== openid).length
      return { success: true, unreadCount: unreadComments + unreadLikes }
    }

    if (event.action === 'loadAndMarkRead') {
      const messages = await loadDataForUser(openid)
      return { success: true, messages }
    }

    return { success: false, message: '未知操作' }
  } catch (err) {
    console.error('互动消息处理失败：', err)
    return { success: false, message: err.message || '互动消息处理失败' }
  }
}
