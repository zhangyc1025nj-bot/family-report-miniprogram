const db = wx.cloud.database()
const { createLikeNotice } = require('../../utils/interaction')

Page({
  data: {
    reports: [],
    allReports: [], 
    currentFilter: 'all', 
    myZoneName: '墨尔本',
    cnTime: '',
    myTime: '',
    timer: null,
    unreadCount: 0,
    weather: null,
    posts: [],
    activeShareIndex: 0,
    shareScrollLeft: 0,
    shareCardStridePx: 0,
    selectedDate: '',
    selectedDateLabel: '',
    loadingReports: false,
    loadingPosts: false
  },

  onLoad: function () {
    const today = this.formatDateKey(new Date())
    const savedDate = wx.getStorageSync('homeSelectedDate')
    const initialDate = savedDate || today
    const systemInfo = wx.getSystemInfoSync()
    this.setData({
      selectedDate: initialDate,
      selectedDateLabel: this.formatDateLabel(initialDate),
      shareCardStridePx: systemInfo.windowWidth * 628 / 750
    })
    if (!savedDate) wx.setStorageSync('homeSelectedDate', today)
    this.updateTime()
    this.data.timer = setInterval(() => {
      this.updateTime()
    }, 1000)
    this.getWeather()
  },

  onShow: function () {
    this._homeVisible = true
    const savedDate = wx.getStorageSync('homeSelectedDate')
    const selectedDate = savedDate || this.data.selectedDate || this.formatDateKey(new Date())
    const refreshForDate = () => {
      this.loadReports()
      this.loadPosts()
    }
    if (selectedDate !== this.data.selectedDate) {
      this.setData({
        selectedDate,
        selectedDateLabel: this.formatDateLabel(selectedDate),
        allReports: [],
        reports: [],
        posts: []
      }, refreshForDate)
    } else {
      refreshForDate()
    }
    this.updateTime()
    this.startUnreadWatchers()
    this.getWeather() // 每次回到首页刷新天气，确保切换时区后能立马更新
  },

  // 👇 核心修复：根据时区发送不同的城市参数
  getWeather: function () {
    const zoneIndex = wx.getStorageSync('myTimeZoneIndex') || 0
    // 英文字母对应云函数请求的英文城市名
    const zones = [
      { name: '墨尔本', code: 'Melbourne' },
      { name: '南京', code: 'Nanjing' },
      { name: '伦敦', code: 'London' },
      { name: '纽约', code: 'New York' }
    ]
    const currentCityCode = zones[zoneIndex].code

    wx.cloud.callFunction({
      name: 'getWeather',
      data: {
        myCity: currentCityCode,
        homeCity: 'Nanjing'
      }
    }).then(res => {
      if (res.result && res.result.success) {
        this.setData({ weather: res.result })
      }
    }).catch(err => {
      console.log('获取天气失败', err)
    })
  },

  onUnload: function () {
    this._homeVisible = false
    if (this.data.timer) {
      clearInterval(this.data.timer)
    }
    this.closeUnreadWatchers()
  },

  onHide: function () {
    this._homeVisible = false
    this.closeUnreadWatchers()
  },

  onPullDownRefresh: function () {
    this.loadReports(() => {
      this.loadPosts()
      this.checkUnread()
      this.getWeather()
      wx.stopPullDownRefresh()
      wx.showToast({ title: '已刷新', icon: 'none' })
    })
  },

  loadPosts: function () {
    const likedPostIds = wx.getStorageSync('likedPosts') || []
    const selectedDate = this.data.selectedDate || this.formatDateKey(new Date())
    const requestId = (this.postsRequestId || 0) + 1
    this.postsRequestId = requestId
    this.setData({ loadingPosts: true })
    const range = this.getDateRange(selectedDate)
    const dateCondition = db.command.gte(range.start).and(db.command.lt(range.end))

    Promise.all([
      db.collection('posts')
        .where({ createTime: dateCondition })
        .orderBy('createTime', 'desc')
        .limit(100)
        .get(),
      db.collection('comments').get()
    ]).then(([postRes, commentRes]) => {
        if (requestId !== this.postsRequestId || selectedDate !== this.data.selectedDate) return
        const posts = (postRes.data || []).map(post => Object.assign({}, post, {
          timeText: this.formatTime(post.createTime),
          isLiked: likedPostIds.includes(post._id),
          commentCount: (commentRes.data || []).filter(comment => comment.postId === post._id).length
        }))
        this.setData({ posts, activeShareIndex: 0, shareScrollLeft: 0, loadingPosts: false })
      })
      .catch(err => {
        if (requestId !== this.postsRequestId) return
        console.error('加载帖子失败', err)
        this.setData({ loadingPosts: false })
      })
  },

  onDateChange: function (e) {
    const selectedDate = e.detail.value
    wx.setStorageSync('homeSelectedDate', selectedDate)
    this.setData({
      selectedDate,
      selectedDateLabel: this.formatDateLabel(selectedDate),
      allReports: [],
      reports: [],
      posts: []
    }, () => {
      this.loadReports()
      this.loadPosts()
    })
  },

  formatDateKey: function (date) {
    const d = date instanceof Date ? date : new Date(date)
    const year = d.getFullYear()
    const month = ('0' + (d.getMonth() + 1)).slice(-2)
    const day = ('0' + d.getDate()).slice(-2)
    return `${year}-${month}-${day}`
  },

  formatDateLabel: function (dateKey) {
    const parts = dateKey.split('-').map(Number)
    const month = parts[1]
    const day = parts[2]
    if (dateKey === this.formatDateKey(new Date())) {
      return `今天 ${month}/${day}`
    }
    return `${month}月${day}日`
  },

  getDateRange: function (dateKey) {
    const parts = dateKey.split('-').map(Number)
    const start = new Date(parts[0], parts[1] - 1, parts[2], 0, 0, 0, 0)
    const end = new Date(parts[0], parts[1] - 1, parts[2] + 1, 0, 0, 0, 0)
    return { start, end }
  },

  openPostLocation: function (e) {
    const latitude = Number(e.currentTarget.dataset.lat)
    const longitude = Number(e.currentTarget.dataset.lng)
    const name = e.currentTarget.dataset.name || '帖子位置'
    if (!latitude || !longitude) return
    wx.openLocation({ latitude, longitude, name, scale: 16 })
  },

  previewPostImage: function (e) {
    const current = e.currentTarget.dataset.current
    const urls = e.currentTarget.dataset.urls
    wx.previewImage({ current, urls })
  },

  goToPostDetail: function (e) {
    wx.navigateTo({ url: `/pages/post-detail/post-detail?id=${e.currentTarget.dataset.id}` })
  },

  onPostsScroll: function (e) {
    const stride = this.data.shareCardStridePx
    if (!stride) return
    const index = Math.max(0, Math.round(e.detail.scrollLeft / stride))
    if (index !== this.data.activeShareIndex) this.setData({ activeShareIndex: index })
  },

  goToShareDot: function (e) {
    const index = Number(e.currentTarget.dataset.index)
    const stride = this.data.shareCardStridePx
    if (!stride) return
    this.setData({ activeShareIndex: index, shareScrollLeft: index * stride })
  },

  togglePostLike: function (e) {
    const id = e.currentTarget.dataset.id
    const wasLiked = !!e.currentTarget.dataset.liked
    const posts = this.data.posts.slice()
    const index = posts.findIndex(post => post._id === id)
    if (index < 0) return

    const likedPostIds = wx.getStorageSync('likedPosts') || []
    const isLiked = !wasLiked
    posts[index].isLiked = isLiked
    posts[index].likes = isLiked ? (posts[index].likes || 0) + 1 : Math.max(0, (posts[index].likes || 0) - 1)
    this.setData({ posts })

    const nextLikedIds = isLiked
      ? likedPostIds.concat(id)
      : likedPostIds.filter(item => item !== id)
    wx.setStorageSync('likedPosts', nextLikedIds)

    db.collection('posts').doc(id).update({
      data: { likes: db.command.inc(isLiked ? 1 : -1) }
    }).then(() => {
      if (isLiked) createLikeNotice('post', id, posts[index]._openid)
    }).catch(err => console.error('更新帖子点赞失败：', err))
  },

  checkUnread: function (openid) {
    const requestId = (this._unreadRequestId || 0) + 1
    this._unreadRequestId = requestId
    const resolveOpenid = openid
      ? Promise.resolve(openid)
      : wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => res.result && res.result.openid)
    resolveOpenid.then(currentOpenid => {
      if (!currentOpenid) {
        if (requestId === this._unreadRequestId) this.setData({ unreadCount: 0 })
        return
      }
      return wx.cloud.callFunction({ name: 'messageCenter', data: { action: 'unreadCount' } }).then(res => {
        if (requestId !== this._unreadRequestId) return
        const count = Number(res.result && res.result.unreadCount) || 0
        this.setData({ unreadCount: count })
      })
    }).catch(err => {
      console.error('读取未读互动消息失败：', err)
      if (requestId === this._unreadRequestId) this.setData({ unreadCount: 0 })
    })
  },

  startUnreadWatchers: function () {
    this.closeUnreadWatchers()
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => {
      if (!this._homeVisible) return
      const openid = res.result && res.result.openid
      if (!openid) return
      this.checkUnread(openid)
      if (typeof db.collection('comments').where({ recipientOpenid: openid, isRead: false }).watch === 'function') {
        this._commentUnreadWatcher = db.collection('comments').where({ recipientOpenid: openid, isRead: false }).watch({
          onChange: () => this.checkUnread(openid),
          onError: err => console.warn('评论未读监听不可用：', err)
        })
      }
      if (typeof db.collection('message_likes').where({ recipientOpenid: openid, isRead: false }).watch === 'function') {
        this._likeUnreadWatcher = db.collection('message_likes').where({ recipientOpenid: openid, isRead: false }).watch({
          onChange: () => this.checkUnread(openid),
          onError: err => console.warn('点赞未读监听不可用：', err)
        })
      }
    }).catch(err => console.error('开启互动消息监听失败：', err))
  },

  closeUnreadWatchers: function () {
    if (this._commentUnreadWatcher) {
      this._commentUnreadWatcher.close()
      this._commentUnreadWatcher = null
    }
    if (this._likeUnreadWatcher) {
      this._likeUnreadWatcher.close()
      this._likeUnreadWatcher = null
    }
  },

  updateTime: function () {
    const now = new Date()
    const zoneIndex = wx.getStorageSync('myTimeZoneIndex') || 0
    const zones = [
      { name: '墨尔本', code: 'Australia/Melbourne', lang: 'en-AU' },
      { name: '南京', code: 'Asia/Shanghai', lang: 'zh-CN' },
      { name: '伦敦', code: 'Europe/London', lang: 'en-GB' },
      { name: '纽约', code: 'America/New_York', lang: 'en-US' }
    ]
    const myZone = zones[zoneIndex]

    const myTimeStr = now.toLocaleTimeString(myZone.lang, { timeZone: myZone.code, hour: '2-digit', minute: '2-digit' })
    const cnTimeStr = now.toLocaleTimeString('zh-CN', { timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' })

    this.setData({ myZoneName: myZone.name, myTime: myTimeStr, cnTime: cnTimeStr })
  },

  loadReports: function (callback) {
    const likedIds = wx.getStorageSync('likedReports') || []
    const selectedDate = this.data.selectedDate || this.formatDateKey(new Date())
    const requestId = (this.reportsRequestId || 0) + 1
    this.reportsRequestId = requestId
    this.setData({ loadingReports: true })
    const range = this.getDateRange(selectedDate)
    const dateCondition = db.command.gte(range.start).and(db.command.lt(range.end))

    Promise.all([
      db.collection('reports')
        .where({ createTime: dateCondition })
        .orderBy('createTime', 'desc')
        .limit(100)
        .get(),
      db.collection('comments').get()
    ]).then(([reportRes, commentRes]) => {
      if (requestId !== this.reportsRequestId || selectedDate !== this.data.selectedDate) {
        if (callback) callback()
        return
      }
      const allComments = commentRes.data
      const typeMap = { status: '状态', trip: '行程', mood: '心情' }
      
      const list = reportRes.data.map(item => {
        const cCount = allComments.filter(c => c.reportId === item._id).length
        return {
          ...item,
          typeText: typeMap[item.type] || '报备',
          timeText: this.formatTime(item.createTime),
          isLiked: likedIds.includes(item._id),
          commentCount: cCount
        }
      })
      
      this.setData({ allReports: list, loadingReports: false }, () => {
        this.changeFilter({ currentTarget: { dataset: { type: this.data.currentFilter } } })
      })
      
      if (callback) callback()
    }).catch(err => {
      if (requestId !== this.reportsRequestId) return
      console.error('加载失败', err)
      this.setData({ loadingReports: false })
      if (callback) callback()
    })
  },

  changeFilter: function (e) {
    const type = e.currentTarget.dataset.type
    let filteredList = this.data.allReports
    if (type !== 'all') {
      filteredList = this.data.allReports.filter(item => item.type === type)
    }
    this.setData({ currentFilter: type, reports: filteredList })
  },

  openLocation: function (e) {
    const { lat, lng, name } = e.currentTarget.dataset
    if (!lat || !lng) return
    wx.openLocation({ latitude: Number(lat), longitude: Number(lng), name: name, scale: 18 })
  },

  toggleLike: function (e) {
    const id = e.currentTarget.dataset.id
    const isLiked = e.currentTarget.dataset.liked
    const allReports = this.data.allReports
    const index = allReports.findIndex(item => item._id === id)
    if (index === -1) return

    const newIsLiked = !isLiked
    const newLikes = newIsLiked ? (allReports[index].likes || 0) + 1 : Math.max(0, (allReports[index].likes || 0) - 1)
    
    this.setData({
      [`allReports[${index}].isLiked`]: newIsLiked,
      [`allReports[${index}].likes`]: newLikes
    })
    
    this.changeFilter({ currentTarget: { dataset: { type: this.data.currentFilter } } })

    let likedIds = wx.getStorageSync('likedReports') || []
    if (newIsLiked) likedIds.push(id)
    else likedIds = likedIds.filter(item => item !== id)
    wx.setStorageSync('likedReports', likedIds)

    db.collection('reports').doc(id).update({
      data: { likes: db.command.inc(newIsLiked ? 1 : -1) }
    }).then(() => {
      if (newIsLiked) createLikeNotice('report', id, allReports[index]._openid)
    }).catch(err => { console.error(err) })
  },

  deleteReport: function (e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除报备',
      content: `确定要删除这条报备吗？`,
      confirmColor: '#8b1a1a',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...' })
          db.collection('reports').doc(id).remove().then(() => {
            wx.hideLoading()
            wx.showToast({ title: '已删除', icon: 'success' })
            this.loadReports()
          }).catch(err => {
            wx.hideLoading()
            wx.showModal({ title: '删除失败', content: '只能删除自己发的报备哦', showCancel: false })
          })
        }
      }
    })
  },

  formatTime: function (date) {
    if (!date) return ''
    const d = new Date(date)
    const now = new Date()
    const diff = Math.floor((now - d) / 1000)
    if (diff < 60) return '刚刚'
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前'
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前'
    const month = d.getMonth() + 1
    const day = d.getDate()
    return `${month}月${day}日`
  },

  goToDetail: function(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` })
  },

  goToMessage: function () {
    wx.navigateTo({ url: '/pages/message/message' })
  },

  goToPublish: function () {
    wx.switchTab({ url: '/pages/publish/publish' })
  }
})
