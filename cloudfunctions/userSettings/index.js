const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

async function getSettings(openid) {
  const result = await db.collection('user_settings').where({ _openid: openid }).limit(100).get()
  const rows = (result.data || []).slice().sort((a, b) => {
    const time = value => value ? new Date(value).getTime() || 0 : 0
    return time(b.updatedAt || b.createTime) - time(a.updatedAt || a.createTime)
  })
  const latest = rows[0] || null
  return {
    success: true,
    settings: latest ? {
      nickName: latest.nickName || '家人',
      note: latest.note || '',
      reminderPending: !!latest.reminderPending,
      time: latest.time || '22:00'
    } : null
  }
}

async function saveSettings(openid, event) {
  const result = await db.collection('user_settings').where({ _openid: openid }).limit(100).get()
  const rows = (result.data || []).slice().sort((a, b) => {
    const time = value => value ? new Date(value).getTime() || 0 : 0
    return time(b.updatedAt || b.createTime) - time(a.updatedAt || a.createTime)
  })
  const data = {
    nickName: String(event.nickName || '家人').trim().slice(0, 40) || '家人',
    note: String(event.note || '').slice(0, 300),
    reminderPending: event.reminderPending === true,
    time: '22:00',
    updatedAt: db.serverDate()
  }
  if (rows.length) {
    await db.collection('user_settings').doc(rows[0]._id).update({ data })
    if (rows.length > 1) await Promise.all(rows.slice(1).map(row => db.collection('user_settings').doc(row._id).remove()))
  } else {
    data._openid = openid
    data.createTime = db.serverDate()
    await db.collection('user_settings').add({ data })
  }
  return { success: true, settings: data }
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, message: '无法识别当前用户' }
  try {
    if (event.action === 'get') return await getSettings(openid)
    if (event.action === 'save') return await saveSettings(openid, event)
    return { success: false, message: '未知的个人设置操作' }
  } catch (error) {
    console.error('userSettings failed:', error)
    return { success: false, message: error.message || '个人设置读取或保存失败' }
  }
}
