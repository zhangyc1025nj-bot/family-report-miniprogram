const db = wx.cloud.database()
const { searchCitiesLocal } = require('../../utils/cities')
const { resolveFamilyMembership } = require('../../utils/family')

function timestampOf(value) {
  if (!value) return 0
  const time = value instanceof Date ? value.getTime() : new Date(value).getTime()
  return Number.isFinite(time) ? time : 0
}

Page({
  data: {
    cityProfile: null, cityKeyword: '', cityResults: [], citySearching: false,
    customNote: '记得给家人发个动态哦', reminderPending: false, settingsSaving: false,
    myOpenid: '', familyId: '', familyInviteCode: '', familyMemberCount: 0,
    familyLoading: true, familyLoadError: false, familyDataIssue: false, familyBusy: false, joinCode: '',
    tmplId: 'DWOZhjP4AyR4HXcUiB_kxuOpCavj839Dh8ay2Lf7-Hk'
  },

  onShow: function () {
    this._cityInputEdited = false
    this._settingsEdited = false
    this.setData({ customNote: wx.getStorageSync('myNote') || '记得给家人发个动态哦' })
    this.loadFamilyManagement()
    this.loadMyCity()
    this.loadReminderSettings()
  },

  loadFamilyManagement: function () {
    this.setData({ familyLoading: true, familyLoadError: false })
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => {
      const openid = res.result && res.result.openid
      if (!openid) throw new Error('没有获取到当前用户')
      this.setData({ myOpenid: openid })
      const cachedId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
      return resolveFamilyMembership(db, openid, cachedId).then(result => {
        const rows = result.rows || []
        const familyId = result.familyId
        if (!familyId && result.orphanRows && result.orphanRows.length) {
          this.setData({ familyId: '', familyInviteCode: '', familyMemberCount: 0, familyLoading: false, familyLoadError: false, familyDataIssue: true })
          return
        }
        if (!familyId) {
          wx.removeStorageSync('myFamilyId')
          wx.removeStorageSync('myFamilyOpenid')
          this.setData({ familyId: '', familyInviteCode: '', familyMemberCount: 0, familyLoading: false, familyLoadError: false, familyDataIssue: false })
          return
        }
        wx.setStorageSync('myFamilyId', familyId)
        wx.setStorageSync('myFamilyOpenid', openid)
        this.setData({ familyId })
        return Promise.all([
          db.collection('families').where({ familyId }).get(),
          db.collection('family_members').where({ familyId }).get()
        ]).then(([familyRes, membersRes]) => {
          const family = (familyRes.data || [])[0] || {}
          const uniqueMembers = {}
          ;(membersRes.data || []).forEach(member => {
            uniqueMembers[member.openid || `row_${member._id}`] = true
          })
          this.setData({
            familyInviteCode: family.inviteCode ? String(family.inviteCode) : '',
            familyMemberCount: Object.keys(uniqueMembers).length,
            familyLoading: false,
            familyLoadError: false,
            familyDataIssue: false
          })
        })
      })
    }).catch(err => {
      console.error('读取家庭管理信息失败：', err)
      this.setData({ familyLoading: false, familyLoadError: true, familyDataIssue: false })
    })
  },

  retryLoadFamilyManagement: function () {
    this.loadFamilyManagement()
  },

  onJoinCodeInput: function (e) {
    this.setData({ joinCode: String(e.detail.value || '').replace(/\D/g, '').slice(0, 6) })
  },

  createFamily: function () {
    if (this.data.familyBusy) return
    if (!this.data.myOpenid) { wx.showToast({ title: '正在读取账号信息', icon: 'none' }); return }
    if (this.data.familyId) { wx.showToast({ title: '你已经加入一个家庭', icon: 'none' }); return }
    const nickName = String(wx.getStorageSync('myNickName') || '').trim()
    if (!nickName) { wx.showToast({ title: '请先完善个人昵称', icon: 'none' }); return }
    this.setData({ familyBusy: true })
    wx.showLoading({ title: '创建家庭…' })
    const inviteCode = `${Math.floor(100000 + Math.random() * 900000)}`
    const familyId = `fam_${Date.now()}_${Math.floor(Math.random() * 1000)}`
    db.collection('family_members').where({ openid: this.data.myOpenid }).get().then(res => {
      const existingRows = res.data || []
      if (existingRows.some(row => row.familyId)) {
        const err = new Error('已检测到现有家庭成员记录')
        err.code = 'FAMILY_ALREADY_EXISTS'
        throw err
      }
      return db.collection('families').add({
        data: { familyId, inviteCode, creator: this.data.myOpenid, createTime: db.serverDate() }
      }).then(() => existingRows)
    }).then(existingRows => {
      if (existingRows && existingRows.length) {
        return db.collection('family_members').doc(existingRows[0]._id).update({ data: {
          familyId,
          name: nickName,
          avatarUrl: wx.getStorageSync('myAvatarUrl') || '/images/icons/avatar.png',
          relationship: '家庭成员'
        } })
      }
      return db.collection('family_members').add({
      data: {
        familyId,
        openid: this.data.myOpenid,
        name: nickName,
        avatarUrl: wx.getStorageSync('myAvatarUrl') || '/images/icons/avatar.png',
        relationship: '家庭成员',
        joinTime: db.serverDate()
      }
      })
    }).then(() => {
      wx.setStorageSync('myFamilyId', familyId)
      wx.setStorageSync('myFamilyOpenid', this.data.myOpenid)
      this.setData({ familyId, familyInviteCode: inviteCode, familyMemberCount: 1, familyBusy: false })
      wx.hideLoading()
      wx.showModal({ title: '家庭创建成功', content: `家庭邀请码：${inviteCode}\n可以在本页查看并发给家人。`, showCancel: false })
    }).catch(err => {
      wx.hideLoading()
      this.setData({ familyBusy: false })
      console.error('创建家庭失败：', err)
      if (err.code === 'FAMILY_ALREADY_EXISTS') {
        this.loadFamilyManagement()
        wx.showToast({ title: '已同步家庭状态', icon: 'none' })
        return
      }
      wx.showModal({ title: '创建失败', content: err.message || '请检查网络后重试。', showCancel: false })
    })
  },

  joinFamily: function () {
    if (this.data.familyBusy) return
    const code = String(this.data.joinCode || '').trim()
    if (!/^\d{6}$/.test(code)) { wx.showToast({ title: '请输入6位邀请码', icon: 'none' }); return }
    if (!this.data.myOpenid) { wx.showToast({ title: '正在读取账号信息', icon: 'none' }); return }
    if (this.data.familyId) { wx.showToast({ title: '你已经加入一个家庭', icon: 'none' }); return }
    this.setData({ familyBusy: true })
    wx.showLoading({ title: '验证邀请码…' })
    const nickName = String(wx.getStorageSync('myNickName') || '').trim() || '家人'
    db.collection('family_members').where({ openid: this.data.myOpenid }).get().then(memberRes => {
      const existingRows = memberRes.data || []
      if (existingRows.some(row => row.familyId)) {
        const err = new Error('已检测到现有家庭成员记录')
        err.code = 'FAMILY_ALREADY_EXISTS'
        throw err
      }
      return db.collection('families').where({ inviteCode: code }).get().then(familyRes => ({ familyRes, existingRows }))
    }).then(({ familyRes, existingRows }) => {
      const family = familyRes.data && familyRes.data[0]
      if (!family || !family.familyId) throw new Error('邀请码无效，请核对后重试')
      const memberData = {
        familyId: family.familyId,
        openid: this.data.myOpenid,
        name: nickName,
        avatarUrl: wx.getStorageSync('myAvatarUrl') || '/images/icons/avatar.png',
        relationship: '家庭成员',
        joinTime: db.serverDate()
      }
      const saveMember = existingRows.length
        ? db.collection('family_members').doc(existingRows[0]._id).update({ data: memberData })
        : db.collection('family_members').add({ data: memberData })
      return saveMember.then(() => family)
    }).then(family => {
      wx.setStorageSync('myFamilyId', family.familyId)
      wx.setStorageSync('myFamilyOpenid', this.data.myOpenid)
      this.setData({ joinCode: '', familyId: family.familyId, familyInviteCode: String(family.inviteCode || code), familyBusy: false })
      wx.hideLoading()
      this.loadFamilyManagement()
      wx.showToast({ title: '加入家庭成功', icon: 'success' })
    }).catch(err => {
      wx.hideLoading()
      this.setData({ familyBusy: false })
      console.error('加入家庭失败：', err)
      if (err.code === 'FAMILY_ALREADY_EXISTS') {
        this.loadFamilyManagement()
        wx.showToast({ title: '已同步家庭状态', icon: 'none' })
        return
      }
      wx.showToast({ title: err.message || '加入失败，请重试', icon: 'none' })
    })
  },

  copyInviteCode: function () {
    if (!this.data.familyInviteCode) return
    wx.setClipboardData({ data: this.data.familyInviteCode, success: () => wx.showToast({ title: '邀请码已复制', icon: 'success' }) })
  },

  onHide: function () {
    if (this._settingsSaveTimer) {
      clearTimeout(this._settingsSaveTimer)
      this._settingsSaveTimer = null
      this.saveSettingsToCloud()
    }
  },

  loadMyCity: function () {
    wx.cloud.callFunction({ name: 'cityTime', data: { action: 'getMyCity' } }).then(res => {
      if (!res.result || !res.result.success) return
      const city = res.result.city || null
      const update = { cityProfile: city }
      if (!this._cityInputEdited) update.cityKeyword = city ? city.cityName : ''
      this.setData(update)
    }).catch(err => console.error('读取个人城市失败：', err))
  },

  onCityKeywordInput: function (e) {
    this._cityInputEdited = true
    this.setData({ cityKeyword: e.detail.value || '' })
  },

  searchCities: function () {
    const keyword = String(this.data.cityKeyword || '').trim()
    if (!keyword) { wx.showToast({ title: '请输入城市名', icon: 'none' }); return }
    const local = searchCitiesLocal(keyword)
    if (local.length) { this.setData({ cityResults: local, citySearching: false }); return }
    if (keyword.length < 2) {
      this.setData({ cityResults: [], citySearching: false })
      wx.showToast({ title: '请多输入几个字再搜索', icon: 'none' })
      return
    }
    this._citySearchToken = (this._citySearchToken || 0) + 1
    const token = this._citySearchToken
    this.setData({ cityResults: [], citySearching: true })
    wx.cloud.callFunction({ name: 'cityTime', data: { action: 'searchCities', keyword } }).then(res => {
      if (token !== this._citySearchToken) return
      const result = res.result || {}
      if (!result.success) throw new Error(result.message || '城市搜索失败')
      const cityResults = result.cities || []
      this.setData({ cityResults, citySearching: false })
      if (!cityResults.length) wx.showToast({ title: '没有找到这个城市', icon: 'none' })
    }).catch(err => {
      if (token !== this._citySearchToken) return
      console.error('在线城市搜索失败：', err)
      this.setData({ cityResults: [], citySearching: false })
      wx.showToast({ title: '在线搜索失败，请稍后重试', icon: 'none' })
    })
  },

  selectCity: function (e) {
    const city = this.data.cityResults[Number(e.currentTarget.dataset.index)]
    if (!city) return
    wx.showLoading({ title: '保存城市…' })
    wx.cloud.callFunction({ name: 'cityTime', data: { action: 'saveMyCity', city } }).then(res => {
      if (!res.result || !res.result.success) throw new Error((res.result && res.result.message) || '保存失败')
      const savedCity = res.result.city
      this._cityInputEdited = false
      this.setData({ cityProfile: savedCity, cityKeyword: savedCity.cityName, cityResults: [] })
      wx.hideLoading()
      wx.showToast({ title: '城市已保存', icon: 'success' })
    }).catch(err => {
      wx.hideLoading()
      console.error('保存个人城市失败：', err)
      wx.showToast({ title: '保存失败，请重试', icon: 'none' })
    })
  },

  loadReminderSettings: function () {
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => {
      const openid = res.result && res.result.openid
      if (!openid) return null
      return db.collection('user_settings').where({ _openid: openid }).limit(100).get()
    }).then(res => {
      if (!res || !res.data || !res.data.length) return
      const rows = res.data.slice().sort((a, b) => timestampOf(b.updatedAt || b.createTime) - timestampOf(a.updatedAt || a.createTime))
      const setting = rows[0]
      const update = { reminderPending: !!setting.reminderPending }
      if (!this._settingsEdited) {
        update.customNote = setting.note || this.data.customNote
        wx.setStorageSync('myNote', update.customNote)
      }
      this.setData(update)
    }).catch(err => console.error('读取提醒设置失败：', err))
  },

  saveNote: function (e) {
    this._settingsEdited = true
    const customNote = e.detail.value || ''
    this.setData({ customNote })
    wx.setStorageSync('myNote', customNote)
    if (this._settingsSaveTimer) clearTimeout(this._settingsSaveTimer)
    this._settingsSaveTimer = setTimeout(() => {
      this._settingsSaveTimer = null
      this.saveSettingsToCloud()
    }, 500)
  },

  subscribeMsg: function () {
    this._settingsEdited = true
    if (this._settingsSaveTimer) { clearTimeout(this._settingsSaveTimer); this._settingsSaveTimer = null }
    const tmplId = this.data.tmplId
    wx.requestSubscribeMessage({
      tmplIds: [tmplId],
      success: res => {
        if (res[tmplId] !== 'accept') { wx.showToast({ title: '尚未授权提醒', icon: 'none' }); return }
        this.saveSettingsToCloud({ reminderPending: true }).then(() => {
          wx.showToast({ title: '已授权下一次提醒', icon: 'success' })
        }).catch(err => {
          console.error('保存提醒设置失败：', err)
          wx.showToast({ title: '授权成功，但设置保存失败', icon: 'none' })
        })
      },
      fail: err => { console.error('提醒授权失败：', err); wx.showToast({ title: '无法打开授权，请稍后重试', icon: 'none' }) }
    })
  },

  saveSettingsToCloud: function (options) {
    options = options || {}
    const pending = typeof options.reminderPending === 'boolean' ? options.reminderPending : !!this.data.reminderPending
    if (this._savePromise) return this._savePromise
    this.setData({ settingsSaving: true })
    const savePromise = wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openidRes => {
      const openid = openidRes.result && openidRes.result.openid
      if (!openid) throw new Error('没有获取到当前用户')
      return db.collection('user_settings').where({ _openid: openid }).limit(100).get().then(res => {
        const rows = (res.data || []).slice().sort((a, b) => timestampOf(b.updatedAt || b.createTime) - timestampOf(a.updatedAt || a.createTime))
        const data = {
          nickName: String(wx.getStorageSync('myNickName') || '').trim() || '家人',
          note: this.data.customNote || '', time: '22:00', reminderPending: pending, updatedAt: db.serverDate()
        }
        const write = rows.length
          ? db.collection('user_settings').doc(rows[0]._id).update({ data })
          : db.collection('user_settings').add({ data: Object.assign({}, data, { createTime: db.serverDate() }) })
        return write.then(() => Promise.all(rows.slice(1).map(row => db.collection('user_settings').doc(row._id).remove())))
      })
    }).then(() => {
      this.setData({ settingsSaving: false, reminderPending: pending })
      return true
    }).catch(err => {
      this.setData({ settingsSaving: false })
      throw err
    })
    this._savePromise = savePromise
    return savePromise.finally(() => { if (this._savePromise === savePromise) this._savePromise = null })
  }
})
