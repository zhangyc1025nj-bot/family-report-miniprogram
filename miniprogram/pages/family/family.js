const db = wx.cloud.database()
const { resolveFamilyMembership } = require('../../utils/family')

Page({
  data: {
    members: [],
    myOpenid: '',
    myFamilyId: '', // 当前家庭ID
    familyLoading: true,
    familyLoadError: false,
    familyDataIssue: false,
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
    const cachedOpenid = wx.getStorageSync('myFamilyOpenid') || ''
    const cachedFamilyId = wx.getStorageSync('myFamilyId') || ''
    if (this._familyLoadComplete && this.data.myOpenid && (this.data.myFamilyId || '') === cachedFamilyId && (!cachedFamilyId || this.data.myOpenid === cachedOpenid)) {
      if (this.data.myFamilyId) this.scheduleHotRefresh()
      return
    }
    this.getOpenidAndLoad()
  },

  onPullDownRefresh: function () {
    this.getOpenidAndLoad(true).then(() => wx.stopPullDownRefresh()).catch(() => wx.stopPullDownRefresh())
  },

  onHide: function () {
    this.clearHotRefreshTimer()
  },

  onUnload: function () {
    this.clearHotRefreshTimer()
  },

  getOpenidAndLoad: function (silent) {
    this._familyLoadComplete = false
    this.setData(silent
      ? { familyLoadError: false }
      : { familyLoading: true, familyLoadError: false, myFamilyId: '', members: [] })
    if (!silent) wx.showLoading({ title: '加载中...' })
    return wx.cloud.callFunction({
      name: 'getUserOpenId'
    }).then(res => {
      const openid = res.result && res.result.openid
      if (!openid) throw new Error('没有获取到当前用户')
      this.setData({ myOpenid: openid })
      return this.loadMyFamily(openid, silent)
    }).catch(err => {
      if (!silent) wx.hideLoading()
      console.error(err)
      this.setData({ familyLoading: false, familyLoadError: true })
      throw err
    })
  },

  // 查看自己是否已经在一个家庭里
  loadMyFamily: function(openid, silent) {
    // 去 family_members 表里找自己
    const cachedFamilyId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
    return resolveFamilyMembership(db, openid, cachedFamilyId).then(result => {
      const familyId = result.familyId
      if (familyId) {
        wx.setStorageSync('myFamilyId', familyId)
        wx.setStorageSync('myFamilyOpenid', openid)
        this.setData({ myFamilyId: familyId, familyLoading: false, familyLoadError: false, familyDataIssue: false })
        this._familyLoadComplete = true
        return this.loadMembers(familyId, silent)
      } else if (result.orphanRows && result.orphanRows.length) {
        this.setData({ familyLoading: false, familyLoadError: false, familyDataIssue: true, myFamilyId: '' })
        this._familyLoadComplete = true
        if (!silent) wx.hideLoading()
      } else {
        // 还没加入任何家庭
        wx.removeStorageSync('myFamilyId')
        wx.removeStorageSync('myFamilyOpenid')
        this.setData({ myFamilyId: '', familyLoading: false, familyLoadError: false, familyDataIssue: false })
        this._familyLoadComplete = true
        if (!silent) wx.hideLoading()
      }
    }).catch(err => {
      if (!silent) wx.hideLoading()
      console.error('读取家庭成员状态失败：', err)
      this.setData({ familyLoading: false, familyLoadError: true, familyDataIssue: false, myFamilyId: '' })
      throw err
    })
  },

  loadMembers: function (familyId, silent) {
    // 只读取同一个家庭ID下的成员
    return db.collection('family_members').where({ familyId: familyId }).get().then(res => {
      if (!silent) wx.hideLoading()
      const normalized = (res.data || []).map(item => Object.assign({}, item, {
        avatarUrl: item.avatarUrl || '/images/icons/avatar.png',
        relationship: item.relationship || '家庭成员',
        name: item.name || '家人'
      }))
      const memberMap = {}
      normalized.forEach(item => {
        const key = item.openid || `row_${item._id}`
        const current = memberMap[key]
        if (!current || (!current.familyId && item.familyId)) memberMap[key] = item
      })
      const members = Object.keys(memberMap).map(key => memberMap[key])
      this.setData({ members })
      this.loadHotSearch(familyId, members)
    }).catch(err => {
      if (!silent) wx.hideLoading()
      console.error(err)
      this.setData({ familyLoadError: true, familyLoading: false })
    })
  },

  retryLoadFamily: function () {
    this.getOpenidAndLoad()
  },

  goToFamilySettings: function () {
    wx.navigateTo({ url: '/pages/settings/settings?section=family' })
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
