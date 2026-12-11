const db = wx.cloud.database()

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

    return wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openRes => {
      const openid = openRes.result && openRes.result.openid
      if (!openid) throw new Error('没有获取到当前微信用户信息')
      const cachedOpenid = wx.getStorageSync('myFamilyOpenid')
      const cachedFamilyId = cachedOpenid === openid ? wx.getStorageSync('myFamilyId') : ''

      return db.collection('family_members').where({ openid }).get().then(memberRes => {
        const memberRecords = memberRes.data || []
        const matchedMember = cachedFamilyId
          ? memberRecords.find(item => item.familyId === cachedFamilyId)
          : memberRecords[0]
        const familyId = (matchedMember && matchedMember.familyId) || cachedFamilyId

        if (!familyId) {
          this.setData({ supplyOpenid: openid, supplyFamilyId: '', supplyLoading: false, suggestions: [], rankedSuggestions: [], podiumSuggestions: [], lowerRankSuggestions: [] })
          wx.showToast({ title: '请先加入一个家庭', icon: 'none' })
          return
        }

        const member = matchedMember || {}
        const nickName = wx.getStorageSync('myNickName') || member.name || '家人'
        const avatarUrl = wx.getStorageSync('myAvatarUrl') || member.avatarUrl || '/images/icons/avatar.png'
        wx.setStorageSync('myFamilyId', familyId)
        wx.setStorageSync('myFamilyOpenid', openid)
        this.setData({ supplyOpenid: openid, supplyFamilyId: familyId, supplyNickName: nickName, supplyAvatarUrl: avatarUrl })
        this.loadSupplySuggestions()
        this.startSupplyWatchers(familyId)
      })
    }).catch(err => {
      console.error('初始化补给建议失败：', err)
      this.setData({ supplyLoading: false })
      wx.showToast({ title: '补给建议初始化失败', icon: 'none' })
    })
  },

  loadSupplySuggestions: function () {
    const familyId = this.data.supplyFamilyId
    if (!familyId) return Promise.resolve()

    return Promise.all([
      db.collection('supply_suggestions').where({ familyId }).orderBy('createTime', 'asc').limit(100).get(),
      db.collection('supply_suggestion_votes').where({ familyId }).limit(1000).get()
    ]).then(results => {
      const records = results[0].data || []
      const votes = results[1].data || []
      const voteCounts = {}
      const myVotes = {}

      votes.forEach(vote => {
        voteCounts[vote.suggestionId] = (voteCounts[vote.suggestionId] || 0) + 1
        if (vote.openid === this.data.supplyOpenid) myVotes[vote.suggestionId] = true
      })

      const suggestions = records.map(item => Object.assign({}, item, {
        voteCount: voteCounts[item._id] || 0,
        hasVoted: !!myVotes[item._id],
        isMine: item.submitterOpenid === this.data.supplyOpenid,
        avatarUrl: item.avatarUrl || '/images/icons/avatar.png',
        timeValue: item.createTime && item.createTime.getTime ? item.createTime.getTime() : 0
      }))

      suggestions.sort((a, b) => b.voteCount - a.voteCount || a.timeValue - b.timeValue)
      const rankedSuggestions = suggestions.slice(0, 5).map((item, index) => Object.assign({}, item, { rank: index + 1 }))
      const podiumSuggestions = [rankedSuggestions[1], rankedSuggestions[0], rankedSuggestions[2]].filter(Boolean)

      this.setData({
        suggestions,
        rankedSuggestions,
        podiumSuggestions,
        lowerRankSuggestions: rankedSuggestions.filter(item => item.rank > 3),
        supplyLoading: false
      })
    }).catch(err => {
      console.error('加载补给建议失败：', err)
      this.setData({ supplyLoading: false })
      wx.showToast({ title: '补给建议加载失败', icon: 'none' })
    })
  },

  startSupplyWatchers: function (familyId) {
    if (typeof db.collection('supply_suggestions').where({ familyId }).watch !== 'function') return
    const refresh = () => {
      clearTimeout(this.supplyRefreshTimer)
      this.supplyRefreshTimer = setTimeout(() => this.loadSupplySuggestions(), 250)
    }
    try {
      this.suggestionWatcher = db.collection('supply_suggestions').where({ familyId }).watch({ onChange: refresh, onError: err => console.warn('补给建议实时监听不可用：', err) })
      this.suggestionVoteWatcher = db.collection('supply_suggestion_votes').where({ familyId }).watch({ onChange: refresh, onError: err => console.warn('投票实时监听不可用：', err) })
    } catch (err) {
      console.warn('补给建议实时监听不可用：', err)
    }
  },

  closeSupplyWatchers: function () {
    clearTimeout(this.supplyRefreshTimer)
    if (this.suggestionWatcher && this.suggestionWatcher.close) this.suggestionWatcher.close()
    if (this.suggestionVoteWatcher && this.suggestionVoteWatcher.close) this.suggestionVoteWatcher.close()
    this.suggestionWatcher = null
    this.suggestionVoteWatcher = null
  },

  addSuggestion: function () {
    const text = (this.data.suggestionInput || '').trim()
    if (!text) return wx.showToast({ title: '先填写补给物品或内容', icon: 'none' })
    if (!this.data.supplyFamilyId || !this.data.supplyOpenid) return wx.showToast({ title: '请先加入一个家庭', icon: 'none' })

    wx.showLoading({ title: '正在添加' })
    db.collection('supply_suggestions').add({
      data: {
        familyId: this.data.supplyFamilyId,
        text,
        submitterOpenid: this.data.supplyOpenid,
        nickName: this.data.supplyNickName,
        avatarUrl: this.data.supplyAvatarUrl,
        createTime: db.serverDate()
      }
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
    const voteId = `${suggestion._id}_${this.data.supplyOpenid}`
    db.collection('supply_suggestion_votes').doc(voteId).set({
      data: {
        familyId: this.data.supplyFamilyId,
        suggestionId: suggestion._id,
        openid: this.data.supplyOpenid,
        nickName: this.data.supplyNickName,
        votedAt: db.serverDate()
      }
    }).then(() => {
      this.setData({ [`suggestions[${this.data.suggestions.findIndex(item => item._id === suggestion._id)}].hasVoted`]: true })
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
    wx.showModal({
      title: '删除补给建议',
      content: '确定删除这条自己提交的建议吗？',
      confirmColor: '#b34f43',
      success: res => {
        if (!res.confirm) return
        db.collection('supply_suggestions').doc(suggestion._id).remove().then(() => {
          wx.showToast({ title: '已删除', icon: 'success' })
          this.loadSupplySuggestions()
        }).catch(err => {
          console.error('删除补给建议失败：', err)
          wx.showToast({ title: '删除失败，请重试', icon: 'none' })
        })
      }
    })
  },

  switchTab: function (e) {
    this.setData({ currentTab: e.currentTarget.dataset.tab })
  },

  // ========= 事件逻辑 =========
  loadEvents: function () {
    const familyId = this.data.supplyFamilyId
    if (!familyId) { this.setData({ events: [] }); return }
    db.collection('events').where({ familyId }).limit(100).get().then(res => {
      const today = new Date()
      today.setHours(0,0,0,0)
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
      const list = res.data.map(e => {
        const eventDate = toLocalDate(e.date || e.eventDate)
        const daysLeft = eventDate
          ? Math.round((eventDate.getTime() - today.getTime()) / 86400000)
          : -1
        const title = e.title || e.name || ''
        const inferredFlight = /飞|航班|机票|登机|起飞/.test(title)
        const eventType = e.eventType
          ? (e.eventType === 'flight' || e.eventType === '航班' ? 'flight' : 'other')
          : (inferredFlight ? 'flight' : 'other')
        return { ...e, eventType, eventTypeText: eventType === 'flight' ? '航班' : '其他', eventIcon: eventType === 'flight' ? '/images/icons/plane-takeoff.png' : '/images/icons/star.png', daysLeft }
      }).filter(e => e.daysLeft > 0)
      this.setData({ events: list })
    })
  },

  selectEventType: function (e) {
    this.setData({ selectedEventType: e.currentTarget.dataset.type })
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
    db.collection('events').add({
      data: {
        title: this.data.newEventTitle,
        date: this.data.newEventDate,
        familyId: this.data.supplyFamilyId,
        eventType: this.data.selectedEventType,
        createTime: db.serverDate()
      }
    }).then(() => {
      wx.showToast({ title: '已添加', icon: 'success' })
      this.setData({ newEventTitle: '', newEventDate: '', selectedEventType: 'flight' })
      this.loadEvents()
    })
  },

  // ========= 海运清单逻辑 =========
  loadShippingList: function () {
    if (!this.data.supplyFamilyId) { this.setData({ shippingList: [] }); return }
    db.collection('shipping_list')
      .where({ familyId: this.data.supplyFamilyId })
      .orderBy('createTime', 'asc')
      .get()
      .then(res => {
        const shippingList = (res.data || []).map(item => Object.assign({}, item, {
          done: item.done === true || item.done === 'true' || item.done === 1
        }))
        this.setData({ shippingList })
      })
      .catch(err => {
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
    db.collection('shipping_list').add({
      data: {
        category: '',
        name: '',
        count: '',
        date: '',
        address: '',
        nickName: nickName,
        familyId: this.data.supplyFamilyId,
        done: false,
        createTime: db.serverDate()
      }
    }).then(() => {
      this.loadShippingList()
      // 提示用户点单元格去填内容
      wx.showToast({ title: '已新增，请点击单元格填写', icon: 'none' })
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
          db.collection('shipping_list').doc(id).update({
            data: {
              [field]: newVal,
              nickName: currentUser // 👈 自动更新编辑人
            }
          }).then(() => {
            this.loadShippingList()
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
    
    db.collection('shipping_list').doc(id).update({
      data: {
        date: newDate,
        nickName: currentUser
      }
    }).then(() => {
      this.loadShippingList()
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
    this.setData({ [`shippingList[${index}].done`]: nextDone })

    db.collection('shipping_list').doc(id).update({
      data: { done: nextDone }
    }).catch(err => {
      console.error('更新打包状态失败：', err)
      this.setData({ [`shippingList[${index}].done`]: previousDone })
      wx.showToast({ title: '更新失败，请重试', icon: 'none' })
    })
  },

  // 5. 删除一行
  deleteShipping: function (e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除物品',
      content: '确定要从清单中删除吗？',
      confirmColor: '#8b1a1a',
      success: (res) => {
        if (res.confirm) {
          db.collection('shipping_list').doc(id).remove().then(() => {
            this.loadShippingList()
          })
        }
      }
    })
  }
})
