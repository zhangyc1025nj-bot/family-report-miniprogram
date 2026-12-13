const { getFamilyMediaUrls, toDisplayImage } = require('../../utils/family-media')
const { openDeleteConfirm, cancelDeleteConfirm, confirmDeleteAction } = require('../../utils/delete-confirm')

Page({
  data: {
    currentTab: 'event',
    supplyTab: 'suggestions',
    events: [],
    shippingList: [],
    suggestions: [],
    rankedSuggestions: [],
    podiumSuggestions: [],
    lowerRankSuggestions: [],
    suggestionInput: '',
    supplyFamilyId: '',
    supplyOpenid: '',
    supplyNickName: '',
    supplyAvatarUrl: '',
    supplyLoading: false,
    selectedEventType: 'flight',
    newEventTitle: '',
    newEventDate: ''
  },

  onLoad: function () {
    wx.setNavigationBarTitle({ title: '重要记录' })
  },

  onShow: function () {
    this.loadSupplyContext().then(() => {
      this.loadEvents()
      this.loadShippingList()
    })
  },

  onHide: function () {
    this.closeSupplyWatchers()
  },

  onUnload: function () {
    this.closeSupplyWatchers()
  },

  callFamilyRecords: function (data) {
    return wx.cloud.callFunction({ name: 'familyRecords', data: data }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '家庭记录操作失败')
      return result
    })
  },

  switchSupplyTab: function (e) {
    // 仅切换视图；建议数据只在进入页面或发生写入时加载。
    this.setData({ supplyTab: e.currentTarget.dataset.tab })
  },

  onSuggestionInput: function (e) {
    this.setData({ suggestionInput: e.detail.value })
  },

  loadSupplyContext: function () {
    this.closeSupplyWatchers()
    this.setData({ supplyLoading: true })
    return wx.cloud.callFunction({ name: 'familyAccess', data: { action: 'context' } }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '读取家庭失败')
      const familyId = result.familyId || ''
      const openid = (result.ownRows || []).length ? result.ownRows[0].openid : ''
      const member = (result.rows || []).find(item => item.openid === openid) || {}
      if (!familyId) {
        this.setData({ supplyOpenid: openid, supplyFamilyId: '', supplyLoading: false, suggestions: [], rankedSuggestions: [], podiumSuggestions: [], lowerRankSuggestions: [] })
        wx.showToast({ title: '请先加入一个家庭', icon: 'none' })
        return
      }
      const nickName = wx.getStorageSync('myNickName') || member.name || '家人'
      const avatarUrl = wx.getStorageSync('myAvatarUrl') || member.avatarUrl || '/images/icons/avatar.png'
      wx.setStorageSync('myFamilyId', familyId)
      wx.setStorageSync('myFamilyOpenid', openid)
      this.setData({ supplyOpenid: openid, supplyFamilyId: familyId, supplyNickName: nickName, supplyAvatarUrl: avatarUrl })
      this.loadSupplySuggestions()
      this.startSupplyWatchers()
    }).catch(err => {
      console.error('初始化补给建议失败：', err)
      this.setData({ supplyLoading: false })
      wx.showToast({ title: '补给建议初始化失败', icon: 'none' })
    })
  },

    loadSupplySuggestions: function () {
    if (!this.data.supplyFamilyId) return Promise.resolve()
    return this.callFamilyRecords({ action: 'getSupplySuggestions' }).then(result => {
      const records = result.suggestions || []
      const votes = result.votes || []
      const voteCounts = {}
      const myVotes = {}
      votes.forEach(vote => {
        voteCounts[vote.suggestionId] = (voteCounts[vote.suggestionId] || 0) + 1
        if (vote.openid === this.data.supplyOpenid) myVotes[vote.suggestionId] = true
      })
      return getFamilyMediaUrls(records.map(item => ({ type: 'supplySuggestion', id: item._id }))).then(urls => {
        const suggestions = records.map(item => Object.assign({}, item, {
          voteCount: voteCounts[item._id] || 0,
          hasVoted: !!myVotes[item._id],
          isMine: item.submitterOpenid === this.data.supplyOpenid,
          avatarUrl: toDisplayImage(item.avatarUrl, urls) || '/images/icons/avatar.png',
          timeValue: item.createTime && item.createTime.getTime ? item.createTime.getTime() : new Date(item.createTime).getTime() || 0
        }))
        suggestions.sort((a, b) => b.voteCount - a.voteCount || a.timeValue - b.timeValue)
        const rankedSuggestions = suggestions.slice(0, 5).map((item, index) => Object.assign({}, item, { rank: index + 1 }))
        this.setData({ suggestions, rankedSuggestions, podiumSuggestions: [rankedSuggestions[1], rankedSuggestions[0], rankedSuggestions[2]].filter(Boolean), lowerRankSuggestions: rankedSuggestions.filter(item => item.rank > 3), supplyLoading: false })
      })
    }).catch(err => {
      console.error('加载补给建议失败：', err)
      this.setData({ supplyLoading: false })
      wx.showToast({ title: '补给建议加载失败', icon: 'none' })
    })
  },

    startSupplyWatchers: function () {
    this.closeSupplyWatchers()
    this.supplyRefreshTimer = setInterval(() => {
      if (this.data.supplyFamilyId) this.loadSupplySuggestions()
    }, 30000)
  },

    closeSupplyWatchers: function () {
    if (this.supplyRefreshTimer) clearInterval(this.supplyRefreshTimer)
    this.supplyRefreshTimer = null
  },

    addSuggestion: function () {
    const text = (this.data.suggestionInput || '').trim()
    if (!text) return wx.showToast({ title: '先填写补给物品或内容', icon: 'none' })
    if (!this.data.supplyFamilyId || !this.data.supplyOpenid) return wx.showToast({ title: '请先加入一个家庭', icon: 'none' })

    wx.showLoading({ title: '正在添加' })
    this.callFamilyRecords({
      action: 'addSuggestion', text: text,
      nickName: this.data.supplyNickName,
      avatarUrl: this.data.supplyAvatarUrl
    }).then(() => {
      wx.hideLoading()
      this.setData({ suggestionInput: '' })
      wx.showToast({ title: '补给建议已添加', icon: 'success' })
      this.loadSupplySuggestions()
    }).catch(err => {
      wx.hideLoading()
      console.error('添加补给建议失败：', err)
      wx.showToast({ title: '添加失败，请重试', icon: 'none' })
    })
  },

  voteSuggestion: function (e) {
    const suggestion = this.data.suggestions.find(item => item._id === e.currentTarget.dataset.id)
    if (!suggestion || suggestion.hasVoted) return

    // 每位用户对同一建议使用固定投票文档 ID；重复点击或并发请求都不会重复计票。
    this.callFamilyRecords({
      action: 'voteSuggestion',
      suggestionId: suggestion._id,
      nickName: this.data.supplyNickName
    }).then(() => {
      const suggestionIndex = this.data.suggestions.findIndex(item => item._id === suggestion._id)
      if (suggestionIndex >= 0) {
        const suggestions = this.data.suggestions.slice()
        suggestions[suggestionIndex] = Object.assign({}, suggestions[suggestionIndex], { hasVoted: true })
        this.setData({ suggestions: suggestions })
      }
      wx.showToast({ title: '投票成功', icon: 'success' })
      this.loadSupplySuggestions()
    }).catch(err => {
      console.error('投票失败：', err)
      wx.showToast({ title: '投票失败，请重试', icon: 'none' })
    })
  },

  deleteSuggestion: function (e) {
    const suggestion = this.data.suggestions.find(item => item._id === e.currentTarget.dataset.id)
    if (!suggestion || !suggestion.isMine) return
    openDeleteConfirm(this, { title: '删除补给建议', content: '确定删除这条自己提交的建议吗？' }, () => {
      this.callFamilyRecords({ action: 'deleteSuggestion', id: suggestion._id }).then(() => {
        wx.showToast({ title: '已删除', icon: 'success' })
        this.loadSupplySuggestions()
      }).catch(err => {
        console.error('删除补给建议失败：', err)
        wx.showToast({ title: '删除失败，请重试', icon: 'none' })
      })
    })
  },

  switchTab: function (e) {
    this.setData({ currentTab: e.currentTarget.dataset.tab })
  },

  // ========= 事件逻辑 =========
  loadEvents: function () {
    if (!this.data.supplyFamilyId) { this.setData({ events: [] }); return Promise.resolve() }
    return this.callFamilyRecords({ action: 'getEventsAndShipping' }).then(result => {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const toLocalDate = value => {
        if (!value) return null
        if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
          const parts = value.slice(0, 10).split('-').map(Number)
          return new Date(parts[0], parts[1] - 1, parts[2])
        }
        const parsed = new Date(value)
        if (Number.isNaN(parsed.getTime())) return null
        return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
      }
      const list = (result.events || []).map(item => {
        const eventDate = toLocalDate(item.date || item.eventDate)
        const daysLeft = eventDate ? Math.round((eventDate.getTime() - today.getTime()) / 86400000) : -1
        const title = item.title || item.name || ''
        const inferredFlight = /飞|航班|机票|登机|起飞/.test(title)
        const eventType = item.eventType ? (item.eventType === 'flight' || item.eventType === '航班' ? 'flight' : 'other') : (inferredFlight ? 'flight' : 'other')
        return Object.assign({}, item, { eventType, eventTypeText: eventType === 'flight' ? '航班' : '其他', eventIcon: eventType === 'flight' ? '/images/icons/plane-takeoff.png' : '/images/icons/star.png', daysLeft })
      }).filter(item => item.daysLeft > 0)
      this.setData({ events: list })
    }).catch(err => { console.error('加载重要事件失败：', err); wx.showToast({ title: '事件加载失败', icon: 'none' }) })
  },

    selectEventType: function (e) {
    this.setData({ selectedEventType: e.currentTarget.dataset.type })
  },

  deleteEvent: function (e) {
    const id = e.currentTarget.dataset.id
    openDeleteConfirm(this, { title: '删除重要事件', content: '确定删除这条重要事件吗？' }, () => {
      this.callFamilyRecords({ action: 'deleteEvent', id }).then(() => {
        wx.showToast({ title: '事件已删除', icon: 'success' })
        this.loadEvents()
      }).catch(err => {
        console.error('删除重要事件失败：', err)
        wx.showToast({ title: err.message || '删除失败，请重试', icon: 'none' })
      })
    })
  },

  onEventTitle: function (e) { this.setData({ newEventTitle: e.detail.value }) },
  onEventDate: function (e) { this.setData({ newEventDate: e.detail.value }) },

  saveEvent: function () {
    if (!this.data.supplyFamilyId) {
      wx.showToast({ title: '请先加入家庭，再添加共享事件', icon: 'none' })
      return
    }
    if (!this.data.newEventTitle || !this.data.newEventDate) {
      return wx.showToast({ title: '请填完整', icon: 'none' })
    }
    this.callFamilyRecords({
      action: 'addEvent',
      title: this.data.newEventTitle,
      date: this.data.newEventDate,
      eventType: this.data.selectedEventType
    }).then(() => {
      wx.showToast({ title: '已添加', icon: 'success' })
      this.setData({ newEventTitle: '', newEventDate: '', selectedEventType: 'flight' })
      this.loadEvents()
    }).catch(err => {
      console.error('添加重要事件失败：', err)
      wx.showToast({ title: err.message || '添加失败，请重试', icon: 'none' })
    })
  },

  // ========= 海运清单逻辑 =========
  loadShippingList: function () {
    if (!this.data.supplyFamilyId) { this.setData({ shippingList: [] }); return Promise.resolve() }
    return this.callFamilyRecords({ action: 'getEventsAndShipping' }).then(result => {
      const shippingList = (result.shipping || []).map(item => Object.assign({}, item, { done: item.done === true || item.done === 'true' || item.done === 1 }))
      this.setData({ shippingList })
    }).catch(err => {
      console.error('加载海运清单失败：', err)
      wx.showToast({ title: '清单加载失败', icon: 'none' })
    })
  },

    // 1. 新增一行（全是空的）
  addShippingRow: function () {
    if (!this.data.supplyFamilyId) {
      wx.showToast({ title: '请先加入家庭，再添加共享海运清单', icon: 'none' })
      return
    }
    const nickName = wx.getStorageSync('myNickName') || '家人'
    this.callFamilyRecords({ action: 'addShippingItem', nickName: nickName }).then(() => {
      this.loadShippingList()
      // 提示用户点单元格去填内容
      wx.showToast({ title: '已新增，请点击单元格填写', icon: 'none' })
    }).catch(err => {
      console.error('新增海运清单失败：', err)
      wx.showToast({ title: err.message || '新增失败，请重试', icon: 'none' })
    })
  },

  // 2. 点击单元格修改（用微信原生输入框）
  editCell: function (e) {
    const { id, field, val } = e.currentTarget.dataset
    const fieldNames = { category: '类别', name: '物品名称', count: '件数', address: '送货地址' }
    
    wx.showModal({
      title: `修改${fieldNames[field]}`,
      editable: true, // 微信允许带输入框的弹窗
      placeholderText: `请输入${fieldNames[field]}`,
      content: val || '',
      success: (res) => {
        if (res.confirm) {
          const newVal = res.content.trim()
          const currentUser = wx.getStorageSync('myNickName') || '家人'
          
          // 更新数据库，并且把【编辑人】改成当前修改的人
          const updateData = { action: 'updateShippingItem', id: id, nickName: currentUser }
          updateData[field] = newVal
          this.callFamilyRecords(updateData).then(() => {
            this.loadShippingList()
          }).catch(err => {
            console.error('修改海运清单失败：', err)
            wx.showToast({ title: '修改失败，请重试', icon: 'none' })
          })
        }
      }
    })
  },

  // 3. 修改日期（用微信原生日期选择器）
  editDate: function (e) {
    const id = e.currentTarget.dataset.id
    const newDate = e.detail.value
    const currentUser = wx.getStorageSync('myNickName') || '家人'
    
    this.callFamilyRecords({ action: 'updateShippingItem', id: id, date: newDate, nickName: currentUser }).then(() => {
      this.loadShippingList()
    }).catch(err => {
      console.error('修改海运日期失败：', err)
      wx.showToast({ title: '修改失败，请重试', icon: 'none' })
    })
  },

  // 4. 勾选/取消勾选打包状态
  toggleShip: function (e) {
    const id = e.currentTarget.dataset.id
    const index = this.data.shippingList.findIndex(item => item._id === id)
    if (index < 0) return

    const previousDone = this.data.shippingList[index].done === true
    const nextDone = !previousDone

    // 先按当前行的 _id 更新界面，不重新排序，勾选框留在用户点的那一行。
    const updatePath = 'shippingList[' + index + '].done'
    const updateData = {}
    updateData[updatePath] = nextDone
    this.setData(updateData)

    this.callFamilyRecords({ action: 'updateShippingItem', id: id, done: nextDone }).catch(err => {
      console.error('更新打包状态失败：', err)
      const rollbackData = {}
      rollbackData[updatePath] = previousDone
      this.setData(rollbackData)
      wx.showToast({ title: '更新失败，请重试', icon: 'none' })
    })
  },

  // 5. 删除一行
  deleteShipping: function (e) {
    const id = e.currentTarget.dataset.id
    openDeleteConfirm(this, { title: '删除物品', content: '确定要从清单中删除吗？' }, () => {
      this.callFamilyRecords({ action: 'deleteShippingItem', id: id }).then(() => {
        this.loadShippingList()
      }).catch(err => {
        console.error('删除海运清单失败：', err)
        wx.showToast({ title: '删除失败，请重试', icon: 'none' })
      })
    })
  },

  handleDeleteConfirm: function () { confirmDeleteAction(this) },
  handleDeleteCancel: function () { cancelDeleteConfirm(this) }
})
