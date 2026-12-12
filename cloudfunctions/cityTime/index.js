const cloud = require('wx-server-sdk')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

function requestJson(url) {
  return new Promise((resolve, reject) => {
    const request = https.get(url, { headers: { 'User-Agent': 'FamilyReportMiniProgram/1.0' } }, response => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', chunk => { body += chunk })
      response.on('end', () => {
        if (response.statusCode < 200 || response.statusCode >= 300) return reject(new Error(`城市服务返回 ${response.statusCode}`))
        try { resolve(JSON.parse(body)) } catch (err) { reject(err) }
      })
    })
    request.setTimeout(8000, () => request.destroy(new Error('城市服务连接超时')))
    request.on('error', reject)
  })
}

function offsetMinutes(timeZone, date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(date)
  const values = {}
  parts.forEach(part => { if (part.type !== 'literal') values[part.type] = Number(part.value) })
  const asUtc = Date.UTC(values.year, values.month - 1, values.day, values.hour, values.minute, values.second)
  return Math.round((asUtc - date.getTime()) / 60000)
}

function normalizeCity(city) {
  return {
    cityName: String(city.cityName || '').slice(0, 100),
    latitude: Number(city.latitude),
    longitude: Number(city.longitude),
    timeZone: String(city.timeZone || ''),
    utcOffsetMinutes: Number(city.utcOffsetMinutes)
  }
}

async function searchCities(keyword) {
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(keyword)}&count=12&language=zh&format=json`
  const result = await requestJson(url)
  const cities = (result.results || []).filter(item => item.timezone).map(item => {
    const region = [item.admin1, item.country].filter(Boolean).join(', ')
    const now = new Date()
    return {
      id: item.id,
      cityName: item.name,
      region,
      latitude: Number(item.latitude),
      longitude: Number(item.longitude),
      timeZone: item.timezone,
      utcOffsetMinutes: offsetMinutes(item.timezone, now)
    }
  })
  return cities
}

async function saveMyCity(openid, rawCity) {
  const city = normalizeCity(rawCity || {})
  if (!city.cityName || !city.timeZone || !Number.isFinite(city.latitude) || !Number.isFinite(city.longitude)) {
    throw new Error('城市资料不完整，请重新搜索选择')
  }
  // Validate the IANA timezone and compute the offset server-side.
  city.utcOffsetMinutes = offsetMinutes(city.timeZone, new Date())
  const existing = await db.collection('city_profiles').where({ openid }).limit(100).get()
  if (existing.data.length) {
    const primary = existing.data[0]
    await db.collection('city_profiles').doc(primary._id).update({ data: Object.assign({}, city, { updatedAt: db.serverDate() }) })
    const duplicates = existing.data.slice(1)
    if (duplicates.length) await Promise.all(duplicates.map(item => db.collection('city_profiles').doc(item._id).remove()))
  } else {
    await db.collection('city_profiles').add({ data: Object.assign({}, city, { openid, updatedAt: db.serverDate() }) })
  }
  const ownRows = await db.collection('family_members').where({ openid }).limit(100).get()
  if (ownRows.data.length) {
    await Promise.all(ownRows.data.map(row => db.collection('family_members').doc(row._id).update({
      data: Object.assign({}, city, { cityUpdatedAt: db.serverDate() })
    })))
  }
  return city
}

async function loadHomeData(openid) {
  const currentOpenid = String(openid || '').trim()
  if (!currentOpenid) throw new Error('getHomeData: 云函数没有取得当前用户 OpenID')
  let profiles, memberships
  try {
    profiles = await db.collection('city_profiles').where({ openid: currentOpenid }).limit(1).get()
    memberships = await db.collection('family_members').where({ openid: currentOpenid }).limit(1).get()
  } catch (err) {
    throw new Error(`getHomeData 查询本人资料失败：${err.message || err}`)
  }
  const ownMember = memberships.data[0] || null
  const ownProfile = profiles.data[0] || null
  const own = ownProfile ? Object.assign({}, ownProfile, { nickName: wxName(ownMember) }) : null
  if (!ownMember || !ownMember.familyId) return { openid, own, familyId: '', members: [], familyMemberCount: 0, familyCityCount: 0 }
  const familyId = String(ownMember.familyId || '').trim()
  if (!familyId) return { openid: currentOpenid, own, familyId: '', members: [], familyMemberCount: 0, familyCityCount: 0 }
  let memberResult
  try {
    memberResult = await db.collection('family_members').where({ familyId }).limit(100).get()
  } catch (err) {
    throw new Error(`getHomeData 查询家庭成员失败（familyId=${familyId}）：${err.message || err}`)
  }
  const memberOpenids = (memberResult.data || []).map(member => member.openid).filter(Boolean)
  const profileRows = []
  try {
    for (let offset = 0; offset < memberOpenids.length; offset += 100) {
      const chunk = memberOpenids.slice(offset, offset + 100)
      const profiles = await db.collection('city_profiles').where({ openid: db.command.in(chunk) }).limit(100).get()
      profileRows.push.apply(profileRows, profiles.data || [])
    }
  } catch (err) {
    throw new Error(`getHomeData 查询家庭城市资料失败（familyId=${familyId}）：${err.message || err}`)
  }
  const profileMap = {}
  profileRows.forEach(item => { profileMap[item.openid] = item })
  const membersWithCity = memberResult.data.map(member => {
    const profile = profileMap[member.openid] || member
    if (!profile.cityName || !profile.timeZone) return null
    return Object.assign({}, profile, {
      openid: member.openid,
      nickName: wxName(member),
      utcOffsetMinutes: offsetMinutes(profile.timeZone, new Date())
    })
  })
  const members = membersWithCity.filter(Boolean)
  if (own) own.utcOffsetMinutes = offsetMinutes(own.timeZone, new Date())
  return { openid, own, familyId: ownMember.familyId, members, familyMemberCount: memberResult.data.length, familyCityCount: members.length }
}

function wxName(member) {
  return member && (member.name || member.nickName) || '家人'
}

async function getWeather(latitude, longitude) {
  const lat = Number(latitude), lon = Number(longitude)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) throw new Error('城市坐标无效')
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code&timezone=auto`
  const result = await requestJson(url)
  const current = result.current || {}
  const code = Number(current.weather_code)
  const symbol = code === 0 ? '☼' : code <= 3 ? '☁' : code < 70 ? '☂' : code < 80 ? '❄' : '☂'
  return { temp: Math.round(Number(current.temperature_2m)), symbol, weatherCode: code }
}

exports.main = async event => {
  const openid = cloud.getWXContext().OPENID
  try {
    if (!openid) throw new Error('未获取当前登录用户')
    if (event.action === 'searchCities') {
      const keyword = String(event.keyword || '').trim()
      if (keyword.length < 2) throw new Error('请输入至少两个字母或汉字')
      return { success: true, cities: await searchCities(keyword) }
    }
    if (event.action === 'saveMyCity') {
      return { success: true, city: await saveMyCity(openid, event.city) }
    }
    if (event.action === 'getMyCity') {
      const res = await db.collection('city_profiles').where({ openid }).limit(1).get()
      return { success: true, city: res.data[0] || null }
    }
    if (event.action === 'getHomeData') return Object.assign({ success: true }, await loadHomeData(openid))
    if (event.action === 'weather') return { success: true, weather: await getWeather(event.latitude, event.longitude) }
    return { success: false, message: '未知操作' }
  } catch (err) {
    console.error('cityTime 处理失败：', err)
    return { success: false, message: err.message || '城市服务暂不可用' }
  }
}
