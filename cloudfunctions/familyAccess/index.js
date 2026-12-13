const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function makeInviteCode() {
  return String(Math.floor(100000 + Math.random() * 900000))
}

async function getRows(openid) {
  const result = await db.collection('family_members').where({ openid }).limit(100).get()
  return result.data || []
}

async function findFamily(familyId) {
  if (!familyId) return null
  const result = await db.collection('families').where({ familyId }).limit(1).get()
  return result.data && result.data[0] || null
}

async function saveAccess(openid, familyId, family) {
  const data = {
    openid,
    familyId: familyId || '',
    role: family && family.creator === openid ? 'creator' : 'member',
    updatedAt: db.serverDate()
  }
  await db.collection('family_access').doc(openid).set({ data })
}

async function getContext(openid, preferredFamilyId) {
  const rows = await getRows(openid)
  const usable = []
  for (const row of rows) {
    if (!row.familyId) continue
    const family = await findFamily(row.familyId)
    if (family) usable.push({ row, family })
  }
  const selected = usable.find(item => preferredFamilyId && item.row.familyId === preferredFamilyId) || usable[0]
  if (!selected) {
    if (rows.length) {
      const ownedFamilyResult = await db.collection('families').where({ creator: openid }).limit(1).get()
      const ownedFamily = ownedFamilyResult.data && ownedFamilyResult.data.find(item => item.familyId)
      if (ownedFamily) {
        await Promise.all(rows.map(row => db.collection('family_members').doc(row._id).update({ data: { familyId: ownedFamily.familyId } })))
        return getContext(openid, ownedFamily.familyId)
      }
    }
    await saveAccess(openid, '', null)
    return { success: true, familyId: '', rows, ownRows: rows, orphanRows: rows.filter(row => !row.familyId) }
  }

  await saveAccess(openid, selected.row.familyId, selected.family)
  const familyMembers = await db.collection('family_members').where({ familyId: selected.row.familyId }).limit(100).get()
  return {
    success: true,
    familyId: selected.row.familyId,
    family: selected.family,
    rows: familyMembers.data || [],
    ownRows: rows,
    orphanRows: []
  }
}

async function assertNoActiveFamily(openid) {
  const rows = await getRows(openid)
  for (const row of rows) {
    if (row.familyId && await findFamily(row.familyId)) throw new Error('你已经加入一个家庭')
  }
  return rows
}

async function createFamily(openid, event) {
  const nickName = String(event.nickName || '').trim().slice(0, 40)
  if (!nickName) throw new Error('请先填写昵称')
  const existingRows = await assertNoActiveFamily(openid)
  const familyId = `fam_${Date.now()}_${Math.floor(Math.random() * 1000000)}`
  let inviteCode = makeInviteCode()
  for (let attempt = 0; attempt < 8; attempt++) {
    const duplicate = await db.collection('families').where({ inviteCode }).limit(1).get()
    if (!duplicate.data.length) break
    inviteCode = makeInviteCode()
  }

  await db.collection('families').add({ data: {
    familyId,
    inviteCode,
    creator: openid,
    createTime: db.serverDate()
  } })

  const memberData = {
    familyId,
    openid,
    name: nickName,
    avatarUrl: event.avatarUrl || '/images/icons/avatar.png',
    relationship: '家庭成员',
    joinTime: db.serverDate()
  }
  if (existingRows.length) {
    await db.collection('family_members').doc(existingRows[0]._id).update({ data: memberData })
  } else {
    await db.collection('family_members').add({ data: memberData })
  }
  const family = { familyId, inviteCode, creator: openid }
  await saveAccess(openid, familyId, family)
  return { success: true, familyId, inviteCode }
}

async function joinFamily(openid, event) {
  const inviteCode = String(event.inviteCode || '').trim()
  if (!/^\d{6}$/.test(inviteCode)) throw new Error('请输入6位邀请码')
  const existingRows = await assertNoActiveFamily(openid)
  const result = await db.collection('families').where({ inviteCode }).limit(1).get()
  const family = result.data && result.data[0]
  if (!family || !family.familyId) throw new Error('邀请码无效，请核对后重试')

  const memberData = {
    familyId: family.familyId,
    openid,
    name: String(event.nickName || '').trim().slice(0, 40) || '家人',
    avatarUrl: event.avatarUrl || '/images/icons/avatar.png',
    relationship: '家庭成员',
    joinTime: db.serverDate()
  }
  if (existingRows.length) {
    await db.collection('family_members').doc(existingRows[0]._id).update({ data: memberData })
  } else {
    await db.collection('family_members').add({ data: memberData })
  }
  await saveAccess(openid, family.familyId, family)
  return { success: true, familyId: family.familyId, inviteCode: String(family.inviteCode || inviteCode) }
}

async function updateProfile(openid, event) {
  const name = String(event.nickName || '').trim().slice(0, 40)
  const avatarUrl = String(event.avatarUrl || '/images/icons/avatar.png').slice(0, 2048)
  if (!name) throw new Error('请填写昵称')
  const rows = await getRows(openid)
  const activeRows = []
  for (const row of rows) if (row.familyId && await findFamily(row.familyId)) activeRows.push(row)
  await Promise.all(activeRows.map(row => db.collection('family_members').doc(row._id).update({ data: { name, avatarUrl } })))
  const settings = await db.collection('user_settings').where({ _openid: openid }).limit(100).get()
  await Promise.all((settings.data || []).map(row => db.collection('user_settings').doc(row._id).update({ data: { nickName: name, updatedAt: db.serverDate() } })))
  return { success: true, nickName: name, avatarUrl }
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  if (!openid) return { success: false, message: '无法识别当前用户' }
  try {
    if (event.action === 'context') return await getContext(openid, event.familyId || '')
    if (event.action === 'create') return await createFamily(openid, event)
    if (event.action === 'join') return await joinFamily(openid, event)
    if (event.action === 'updateProfile') return await updateProfile(openid, event)
    return { success: false, message: '未知的家庭管理操作' }
  } catch (error) {
    console.error('familyAccess failed:', error)
    return { success: false, message: error.message || '家庭操作失败，请稍后重试' }
  }
}
