const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

const SHIPPING_FIELDS = ['category', 'name', 'count', 'date', 'address', 'done']

async function getFamilyId(openid) {
  const result = await db.collection('family_access').doc(openid).get()
  const familyId = result.data && result.data.familyId
  if (!familyId) throw new Error('请先加入家庭后再操作')
  return familyId
}

async function addEvent(openid, familyId, event) {
  const title = String(event.title || '').trim().slice(0, 100)
  const date = String(event.date || '').trim()
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('请填写有效的事件名称和日期')
  const eventType = event.eventType === 'flight' ? 'flight' : 'other'
  const result = await db.collection('events').add({ data: {
    title,
    date,
    familyId,
    eventType,
    _openid: openid,
    createTime: db.serverDate()
  } })
  return { success: true, id: result._id }
}

async function deleteEvent(familyId, event) {
  const id = String(event.id || '').trim()
  if (!id) throw new Error('缺少重要事件编号')
  const rows = await db.collection('events').where({ _id: id, familyId }).limit(1).get()
  if (!rows.data || !rows.data.length) throw new Error('重要事件不存在或不属于当前家庭')
  await db.collection('events').doc(id).remove()
  return { success: true }
}

async function addShippingItem(openid, familyId, event) {
  const nickName = String(event.nickName || '家人').trim().slice(0, 40) || '家人'
  const result = await db.collection('shipping_list').add({ data: {
    category: '', name: '', count: '', date: '', address: '',
    nickName,
    familyId,
    done: false,
    editorOpenid: openid,
    createTime: db.serverDate()
  } })
  return { success: true, id: result._id }
}

async function updateShippingItem(openid, familyId, event) {
  const id = String(event.id || '').trim()
  if (!id) throw new Error('缺少清单项目编号')
  const data = {}
  SHIPPING_FIELDS.forEach(field => {
    if (Object.prototype.hasOwnProperty.call(event, field)) {
      data[field] = field === 'done' ? event[field] === true : String(event[field] || '').trim().slice(0, 200)
    }
  })
  if (!Object.keys(data).length) throw new Error('没有可保存的修改')
  data.nickName = String(event.nickName || '家人').trim().slice(0, 40) || '家人'
  data.editorOpenid = openid
  data.updatedAt = db.serverDate()
  const rows = await db.collection('shipping_list').where({ _id: id, familyId }).limit(1).get()
  if (!rows.data || !rows.data.length) throw new Error('清单项目不存在或不属于当前家庭')
  await db.collection('shipping_list').doc(id).update({ data })
  return { success: true }
}

async function deleteShippingItem(familyId, event) {
  const id = String(event.id || '').trim()
  if (!id) throw new Error('缺少清单项目编号')
  const rows = await db.collection('shipping_list').where({ _id: id, familyId }).limit(1).get()
  if (!rows.data || !rows.data.length) throw new Error('清单项目不存在或不属于当前家庭')
  await db.collection('shipping_list').doc(id).remove()
  return { success: true }
}

async function addSuggestion(openid, familyId, event) {
  const text = String(event.text || '').trim().slice(0, 300)
  if (!text) throw new Error('补给建议不能为空')
  const result = await db.collection('supply_suggestions').add({ data: {
    familyId,
    text,
    submitterOpenid: openid,
    nickName: String(event.nickName || '家人').trim().slice(0, 40) || '家人',
    avatarUrl: String(event.avatarUrl || '').slice(0, 2048),
    createTime: db.serverDate()
  } })
  return { success: true, id: result._id }
}

async function deleteSuggestion(openid, familyId, event) {
  const id = String(event.id || '').trim()
  if (!id) throw new Error('缺少补给建议编号')
  const rows = await db.collection('supply_suggestions').where({ _id: id, familyId, submitterOpenid: openid }).limit(1).get()
  if (!rows.data || !rows.data.length) throw new Error('只能删除自己提交且属于当前家庭的建议')
  await db.collection('supply_suggestions').doc(id).remove()
  return { success: true }
}

async function voteSuggestion(openid, familyId, event) {
  const suggestionId = String(event.suggestionId || '').trim()
  if (!suggestionId) throw new Error('缺少补给建议编号')
  const suggestions = await db.collection('supply_suggestions').where({ _id: suggestionId, familyId }).limit(1).get()
  if (!suggestions.data || !suggestions.data.length) throw new Error('补给建议不存在或不属于当前家庭')

  // 使用用户和建议的组合 ID，重复点击只会覆盖同一条投票记录。
  const voteId = `${suggestionId}_${openid}`
  await db.collection('supply_suggestion_votes').doc(voteId).set({ data: {
    familyId,
    suggestionId,
    openid,
    nickName: String(event.nickName || '家人').trim().slice(0, 40) || '家人',
    votedAt: db.serverDate()
  } })
  return { success: true }
}

async function getCalendarData(familyId, event) {
  const year = Number(event.year)
  const month = Number(event.month)
  if (!Number.isInteger(year) || !Number.isInteger(month) || month < 1 || month > 12) throw new Error('日历月份无效')
  const start = new Date(year, month - 1, 1)
  const end = new Date(year, month, 1)
  const results = await Promise.all([
    db.collection('reports').where({ familyId, createTime: db.command.gte(start).and(db.command.lt(end)) }).limit(500).get(),
    db.collection('events').where({ familyId }).limit(200).get(),
    db.collection('shipping_list').where({ familyId }).limit(200).get(),
    db.collection('family_planner').where({ familyId, kind: 'shipment' }).limit(200).get()
  ])
  return { success: true, reports: results[0].data || [], events: results[1].data || [], shipping: results[2].data || [], planner: results[3].data || [] }
}

async function getEventsAndShipping(familyId) {
  const results = await Promise.all([
    db.collection('events').where({ familyId }).limit(200).get(),
    db.collection('shipping_list').where({ familyId }).orderBy('createTime', 'asc').limit(200).get()
  ])
  return { success: true, events: results[0].data || [], shipping: results[1].data || [] }
}

async function getSupplySuggestions(familyId) {
  const results = await Promise.all([
    db.collection('supply_suggestions').where({ familyId }).orderBy('createTime', 'asc').limit(100).get(),
    db.collection('supply_suggestion_votes').where({ familyId }).limit(1000).get()
  ])
  return { success: true, suggestions: results[0].data || [], votes: results[1].data || [] }
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, message: '无法识别当前用户' }

  try {
    const familyId = await getFamilyId(openid)
    switch (event.action) {
      case 'getCalendarData': return await getCalendarData(familyId, event)
      case 'getEventsAndShipping': return await getEventsAndShipping(familyId)
      case 'getSupplySuggestions': return await getSupplySuggestions(familyId)
      case 'addEvent': return await addEvent(openid, familyId, event)
      case 'deleteEvent': return await deleteEvent(familyId, event)
      case 'addShippingItem': return await addShippingItem(openid, familyId, event)
      case 'updateShippingItem': return await updateShippingItem(openid, familyId, event)
      case 'deleteShippingItem': return await deleteShippingItem(familyId, event)
      case 'addSuggestion': return await addSuggestion(openid, familyId, event)
      case 'deleteSuggestion': return await deleteSuggestion(openid, familyId, event)
      case 'voteSuggestion': return await voteSuggestion(openid, familyId, event)
      default: return { success: false, message: '未知的家庭记录操作' }
    }
  } catch (error) {
    console.error('familyRecords failed:', error)
    return { success: false, message: error.message || '家庭记录操作失败，请稍后重试' }
  }
}
