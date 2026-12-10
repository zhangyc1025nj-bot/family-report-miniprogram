const db = wx.cloud.database()

Page({
  data: {
    members: [],
    myOpenid: '',
    myFamilyId: '', // 当前家庭ID
    inviteCode: '', // 生成或输入的邀请码
    showJoinPopup: false, // 控制输入邀请码弹窗
    inputCode: '',
    selectedMemberOpenid: '',
    showUrgePopup: false,
    urgeTarget: null,
    hotTab: 'daily',
    dailyHot: [],
    weeklyHot: [],
    hotEntries: [],
    hotPodium: [],
    hotRest: [],
    hotLoading: false,
    hotWeekLabel: ''
  },

  onShow: function () {
    this.getOpenidAndLoad()
  },

  onHide: function () {
    this.clearHotRefreshTimer()
  },

  onUnload: function () {
    this.clearHotRefreshTimer()
  },

  getOpenidAndLoad: function () {
    wx.showLoading({ title: '加载中...' })
    wx.cloud.callFunction({
      name: 'getUserOpenId'
    }).then(res => {
      const openid = res.result.openid
      this.setData({ myOpenid: openid })
      this.loadMyFamily(openid)
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
    })
  },

  // 查看自己是否已经在一个家庭里
  loadMyFamily: function(openid) {
    // 去 family_members 表里找自己
    db.collection('family_members').where({ openid: openid }).get().then(res => {
      if (res.data.length > 0) {
        // 已经加入了某个家庭
        const cachedFamilyId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
        const matchedMember = cachedFamilyId ? res.data.find(item => item.familyId === cachedFamilyId) : null
        const familyId = (matchedMember || res.data[0]).familyId
        wx.setStorageSync('myFamilyId', familyId)
        wx.setStorageSync('myFamilyOpenid', openid)
        this.setData({ myFamilyId: familyId, inviteCode: '' })
        this.loadInviteCode(familyId)
        this.loadMembers(familyId)
      } else {
        // 还没加入任何家庭
        wx.removeStorageSync('myFamilyId')
        wx.removeStorageSync('myFamilyOpenid')
        this.setData({ myFamilyId: '', inviteCode: '' })
        wx.hideLoading()
      }
    })
  },

  loadMembers: function (familyId) {
    // 只读取同一个家庭ID下的成员
    db.collection('family_members').where({ familyId: familyId }).get().then(res => {
      wx.hideLoading()
      const members = (res.data || []).map(item => Object.assign({}, item, {
        avatarUrl: item.avatarUrl || '/images/icons/avatar.png',
        relationship: item.relationship || '家庭成员',
        name: item.name || '家人'
      }))
      this.setData({ members })
      this.loadHotSearch(familyId, members)
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
    })
  },

  // 每次重新进入家庭页都从云数据库读取邀请码，避免停留在“查看中…”
  loadInviteCode: function (familyId) {
    db.collection('families').where({ familyId: familyId }).get().then(res => {
      const family = res.data && res.data[0]
      this.setData({ inviteCode: family && family.inviteCode ? String(family.inviteCode) : '' })
    }).catch(err => {
      console.error('读取家庭邀请码失败：', err)
      this.setData({ inviteCode: '' })
    })
  },

  // 👇 新增：作为管理员，创建新家庭并生成邀请码
  createFamily: function () {
    const myName = wx.getStorageSync('myNickName')
    if (!myName) {
      wx.showToast({ title: '请先在“我的”设置称呼', icon: 'none' })
      return
    }

    wx.showLoading({ title: '创建家庭中...' })
    
    // 生成一个随机的 6 位邀请码
    const newInviteCode = Math.floor(100000 + Math.random() * 900000).toString()
    // 用时间戳作为唯一的家庭ID
    const newFamilyId = 'fam_' + Date.now()

    // 1. 存入 families 表
    db.collection('families').add({
      data: {
        familyId: newFamilyId,
        inviteCode: newInviteCode,
        creator: this.data.myOpenid,
        createTime: db.serverDate()
      }
    }).then(() => {
      // 2. 把自己作为第一个成员存入 family_members
      return db.collection('family_members').add({
        data: {
          familyId: newFamilyId,
          openid: this.data.myOpenid,
          name: myName,
          avatarUrl: wx.getStorageSync('myAvatarUrl') || '/images/icons/avatar.png',
          relationship: '家庭成员',
          joinTime: db.serverDate()
        }
      })
    }).then(() => {
      wx.hideLoading()
      this.setData({ 
        myFamilyId: newFamilyId,
        inviteCode: newInviteCode 
      })
      wx.setStorageSync('myFamilyId', newFamilyId)
      wx.setStorageSync('myFamilyOpenid', this.data.myOpenid)
      this.loadMembers(newFamilyId)
      wx.showModal({
        title: '家庭创建成功',
        content: '把邀请码发给家人，他们输入后即可加入。',
        showCancel: false
      })
    }).catch(err => {
      wx.hideLoading()
      wx.showModal({ title: '创建失败', content: JSON.stringify(err), showCancel: false })
    })
  },

  // 👇 新增：作为家人，输入邀请码加入
  joinFamilyWithCode: function () {
    const code = this.data.inputCode.trim()
    const myName = wx.getStorageSync('myNickName') || '未命名家人'
    
    if (code.length !== 6) {
      wx.showToast({ title: '请输入6位邀请码', icon: 'none' })
      return
    }

    wx.showLoading({ title: '验证中...' })
    
    // 去 families 表里查这个邀请码存不存在
    db.collection('families').where({ inviteCode: code }).get().then(res => {
      if (res.data.length === 0) {
        wx.hideLoading()
        wx.showToast({ title: '邀请码错误', icon: 'none' })
        return
      }
      
      const targetFamilyId = res.data[0].familyId
      
      // 把自己存进 family_members
      return db.collection('family_members').add({
        data: {
          familyId: targetFamilyId,
          openid: this.data.myOpenid,
          name: myName,
          avatarUrl: wx.getStorageSync('myAvatarUrl') || '/images/icons/avatar.png',
          relationship: '家庭成员',
          joinTime: db.serverDate()
        }
      }).then(() => {
        wx.hideLoading()
        this.setData({ 
          showJoinPopup: false, 
          inputCode: '', 
          myFamilyId: targetFamilyId 
        })
        wx.setStorageSync('myFamilyId', targetFamilyId)
        wx.setStorageSync('myFamilyOpenid', this.data.myOpenid)
        this.loadInviteCode(targetFamilyId)
        this.loadMembers(targetFamilyId)
        wx.showToast({ title: '加入成功', icon: 'success' })
      })
    }).catch(err => {
      wx.hideLoading()
      wx.showModal({ title: '加入失败', content: JSON.stringify(err), showCancel: false })
    })
  },

  // 打开弹窗
  openJoinPopup: function () {
    this.setData({ showJoinPopup: true })
  },

  // 关闭弹窗
  closeJoinPopup: function () {
    this.setData({ showJoinPopup: false, inputCode: '' })
  },

  // 绑定输入
  onCodeInput: function(e) {
    this.setData({ inputCode: e.detail.value })
  },

  switchHotTab: function (e) {
    const tab = e.currentTarget.dataset.tab
    this.showHotTabData(tab, tab === 'daily' ? this.data.dailyHot : this.data.weeklyHot)
  },

  showHotTabData: function (tab, items) {
    const ranked = (items || []).map((item, index) => Object.assign({}, item, { rank: index + 1 }))
    this.setData({ hotTab: tab, hotEntries: ranked, hotPodium: ranked.slice(0, 3), hotRest: ranked.slice(3, 10) })
  },

  scheduleHotRefresh: function () {
    this.clearHotRefreshTimer()
    const now = new Date()
    const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2)
    this._hotRefreshTimer = setTimeout(() => {
      if (this.data.myFamilyId) this.loadHotSearch(this.data.myFamilyId, this.data.members)
    }, Math.max(1000, nextMidnight.getTime() - now.getTime()))
  },

  clearHotRefreshTimer: function () {
    if (this._hotRefreshTimer) {
      clearTimeout(this._hotRefreshTimer)
      this._hotRefreshTimer = null
    }
  },

  getHotPeriods: function () {
    const now = new Date()
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
    const todayEnd = new Date(todayStart.getTime() + 24 * 60 * 60 * 1000)
    const weekday = todayStart.getDay() // Sunday=0; hot week runs Monday 00:00 through Sunday 23:59.
    const daysFromMonday = (weekday + 6) % 7
    const weekStart = new Date(todayStart.getTime() - daysFromMonday * 24 * 60 * 60 * 1000)
    const weekEnd = new Date(weekStart.getTime() + 7 * 24 * 60 * 60 * 1000)
    const dateLabel = (date) => `${date.getMonth() + 1}/${date.getDate()}`
    return {
      todayStart,
      todayEnd,
      nowTime: now.getTime(),
      weekStart,
      weekEnd,
      hotWeekLabel: `${dateLabel(weekStart)}—${dateLabel(new Date(weekEnd.getTime() - 1))}`
    }
  },

  fetchAllPages: function (queryFactory) {
    const all = []
    let skip = 0
    const loadNext = () => queryFactory().skip(skip).limit(100).get().then(res => {
      const rows = res.data || []
      all.push.apply(all, rows)
      if (rows.length === 100) {
        skip += rows.length
        return loadNext()
      }
      return all
    })
    return loadNext()
  },

  loadHotSearch: function (familyId, members) {
    const openids = (members || []).map(item => item.openid).filter(Boolean)
    if (!familyId || openids.length === 0) {
      this.setData({ dailyHot: [], weeklyHot: [], hotEntries: [], hotPodium: [], hotRest: [], hotLoading: false })
      return
    }

    const periods = this.getHotPeriods()
    const command = db.command
    this.setData({ hotLoading: true, hotWeekLabel: periods.hotWeekLabel })
    this.scheduleHotRefresh()

    const familyOpenidSet = {}
    openids.forEach(openid => { familyOpenidSet[openid] = true })
    const weeklyRange = { createTime: command.gte(periods.weekStart).and(command.lt(periods.weekEnd)) }
    Promise.all([
      this.fetchAllPages(() => db.collection('reports').where(weeklyRange).orderBy('createTime', 'desc')),
      this.fetchAllPages(() => db.collection('posts').where(weeklyRange).orderBy('createTime', 'desc'))
    ]).then(([allReports, allPosts]) => {
      // 同一周期读取报备和今日分享，再按当前家庭成员 OpenID 筛选。
      const reports = (allReports || []).filter(item => familyOpenidSet[item._openid])
      const posts = (allPosts || []).filter(item => familyOpenidSet[item._openid])
      if (!reports.length && !posts.length) {
        this.setData({ dailyHot: [], weeklyHot: [], hotLoading: false })
        this.showHotTabData(this.data.hotTab, [])
        return
      }

      const makeChunks = (items) => {
        const ids = items.map(item => item._id)
        const chunks = []
        for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100))
        return chunks
      }
      const reportCommentQueries = makeChunks(reports).map(ids => this.fetchAllPages(() => db.collection('comments').where({ reportId: command.in(ids) })))
      const postCommentQueries = makeChunks(posts).map(ids => this.fetchAllPages(() => db.collection('comments').where({ postId: command.in(ids) })))

      return Promise.all([Promise.all(reportCommentQueries), Promise.all(postCommentQueries)]).then(([reportCommentGroups, postCommentGroups]) => {
        const reportCommentCounts = {}
        const postCommentCounts = {}
        reportCommentGroups.forEach(group => (group || []).forEach(comment => {
          reportCommentCounts[comment.reportId] = (reportCommentCounts[comment.reportId] || 0) + 1
        }))
        postCommentGroups.forEach(group => (group || []).forEach(comment => {
          postCommentCounts[comment.postId] = (postCommentCounts[comment.postId] || 0) + 1
        }))

        const makeHotItem = (item, kind) => {
          const createdAt = item.createTime instanceof Date ? item.createTime : new Date(item.createTime)
          const timeValue = createdAt.getTime()
          const likes = Math.max(0, Number(item.likes) || 0)
          const comments = kind === 'report' ? (reportCommentCounts[item._id] || 0) : (postCommentCounts[item._id] || 0)
          const rawSummary = kind === 'post' && item.title
            ? `${item.title}：${item.content || ''}`
            : (item.content || '')
          return Object.assign({}, item, {
            kind,
            hotKey: `${kind}_${item._id}`,
            kindText: kind === 'post' ? '今日分享' : '报备',
            hot: likes + comments,
            likes,
            comments,
            timeValue,
            timeText: this.formatHotTime(createdAt),
            summary: rawSummary.replace(/\s+/g, ' ').trim() || '（没有文字内容）'
          })
        }
        const weekItems = reports.map(item => makeHotItem(item, 'report'))
          .concat(posts.map(item => makeHotItem(item, 'post')))
          .filter(item => !isNaN(item.timeValue))

        const sortByHot = (a, b) => b.hot - a.hot || a.timeValue - b.timeValue
        const dailyItems = weekItems.filter(item => item.timeValue >= periods.todayStart.getTime() && item.timeValue <= periods.nowTime && item.timeValue < periods.todayEnd.getTime()).sort(sortByHot).slice(0, 10)
        const weeklyItems = weekItems.sort(sortByHot).slice(0, 10)
        this.setData({ dailyHot: dailyItems, weeklyHot: weeklyItems, hotLoading: false }, () => {
          const activeItems = this.data.hotTab === 'daily' ? this.data.dailyHot : this.data.weeklyHot
          this.showHotTabData(this.data.hotTab, activeItems)
        })
      })
    }).catch(err => {
      console.error('加载热搜榜失败：', err)
      this.setData({ dailyHot: [], weeklyHot: [], hotLoading: false })
      this.showHotTabData(this.data.hotTab, [])
      wx.showToast({ title: '热搜榜加载失败', icon: 'none' })
    })
  },

  formatHotTime: function (date) {
    if (!date || isNaN(date.getTime())) return ''
    const hour = `${date.getHours()}`.padStart(2, '0')
    const minute = `${date.getMinutes()}`.padStart(2, '0')
    return `${date.getMonth() + 1}月${date.getDate()}日 ${hour}:${minute}`
  },

  openHotReport: function (e) {
    const id = e.currentTarget.dataset.id
    const kind = e.currentTarget.dataset.kind
    if (!id) return
    const page = kind === 'post' ? 'post-detail' : 'detail'
    wx.navigateTo({ url: `/pages/${page}/${page}?id=${encodeURIComponent(id)}` })
  },

  openMember: function (e) {
    const openid = e.currentTarget.dataset.openid
    const member = this.data.members.find(item => item.openid === openid)
    if (!member || !member.openid) {
      wx.showToast({ title: '这位家人缺少唯一标识，请重新加入家庭', icon: 'none' })
      return
    }
    this.setData({ selectedMemberOpenid: member.openid })
    wx.navigateTo({
      url: `/pages/member/member?openid=${encodeURIComponent(member.openid)}&name=${encodeURIComponent(member.name || '家人')}&avatarUrl=${encodeURIComponent(member.avatarUrl || '')}&familyId=${encodeURIComponent(this.data.myFamilyId)}`
    })
  },

  onAvatarTouchStart: function (e) {
    const openid = e.currentTarget.dataset.openid
    const touch = e.touches && e.touches[0]
    this._avatarLongPressFired = false
    this._avatarTouchStart = touch ? { x: touch.clientX, y: touch.clientY } : null
    if (this._avatarLongPressTimer) clearTimeout(this._avatarLongPressTimer)
    this._avatarLongPressTimer = setTimeout(() => {
      this._avatarLongPressFired = true
      const member = this.data.members.find(item => item.openid === openid)
      this.showUrgeConfirmForMember(member)
    }, 650)
  },

  onAvatarTouchMove: function (e) {
    const touch = e.touches && e.touches[0]
    const start = this._avatarTouchStart
    if (!touch || !start) return
    const dx = Math.abs(touch.clientX - start.x)
    const dy = Math.abs(touch.clientY - start.y)
    if (dx > 12 || dy > 12) this.clearAvatarLongPress()
  },

  onAvatarTouchEnd: function () {
    this.clearAvatarLongPress()
  },

  clearAvatarLongPress: function () {
    if (this._avatarLongPressTimer) {
      clearTimeout(this._avatarLongPressTimer)
      this._avatarLongPressTimer = null
    }
    this._avatarTouchStart = null
  },

  onAvatarTap: function (e) {
    if (this._avatarLongPressFired) {
      this._avatarLongPressFired = false
      return
    }
    this.openMember(e)
  },

  showUrgeConfirm: function (e) {
    const openid = e.currentTarget.dataset.openid
    const member = this.data.members.find(item => item.openid === openid)
    this.showUrgeConfirmForMember(member)
  },

  showUrgeConfirmForMember: function (member) {
    if (!member || !member.openid) return
    this.setData({ showUrgePopup: true, urgeTarget: member })
  },

  closeUrgePopup: function () {
    this.setData({ showUrgePopup: false, urgeTarget: null })
  },

  noop: function () {},

  sendUrge: function () {
    const target = this.data.urgeTarget
    if (!target || !target.openid) return this.closeUrgePopup()
    if (target.openid === this.data.myOpenid) {
      this.closeUrgePopup()
      wx.showToast({ title: '这是你自己的账号，不能催自己报备', icon: 'none' })
      return
    }
    wx.showLoading({ title: '发送中...' })
    wx.cloud.callFunction({
      name: 'urgeReport',
      data: { targetOpenid: target.openid, familyId: this.data.myFamilyId }
    }).then(res => {
      wx.hideLoading()
      this.closeUrgePopup()
      if (res.result && res.result.success) {
        wx.showToast({ title: '提醒已发送', icon: 'success' })
      } else {
        wx.showToast({ title: (res.result && res.result.msg) || '发送失败', icon: 'none' })
      }
    }).catch(err => {
      wx.hideLoading()
      console.error('发送催报备提醒失败：', err)
      wx.showToast({ title: '发送失败，请稍后重试', icon: 'none' })
    })
  }
})
