const db = wx.cloud.database()
const { createLikeNotice } = require('../../utils/interaction')
const { getFamilyMediaUrls, toDisplayImages } = require('../../utils/family-media')
const { resolveFamilyMembership } = require('../../utils/family')
const { syncTabBar } = require('../../utils/tab-bar')
const { openDeleteConfirm, cancelDeleteConfirm, confirmDeleteAction } = require('../../utils/delete-confirm')

Page({
  data: {
    reports: [],
    allReports: [], 
    currentFilter: 'all', 
    timer: null,
    unreadCount: 0,
    ownCityCard: null,
    familyCityOptions: [],
    selectedFamilyOpenid: '',
    familyCityCard: null,
    familyNoTimezoneDifference: false,
    hasFamily: false,
    noFamilyCity: false,
    posts: [],
    activeShareIndex: 0,
    shareScrollLeft: 0,
    shareCardStridePx: 0,
    selectedDate: '',
    selectedDateLabel: '',
    searchKeyword: '',
    loadingReports: false,
    loadingPosts: false,
    familyId: '',
    greetingName: '家人'
  },

  onLoad: function () {
    const today = this.formatDateKey(new Date())
    const savedDate = wx.getStorageSync('homeSelectedDate')
    const initialDate = savedDate || today
    const greetingName = wx.getStorageSync('myNickName') || '家人'
    const systemInfo = typeof wx.getWindowInfo === 'function' ? wx.getWindowInfo() : wx.getSystemInfoSync()
    this.setData({
      greetingName,
      selectedDate: initialDate,
      selectedDateLabel: this.formatDateLabel(initialDate),
      shareCardStridePx: systemInfo.windowWidth * 672 / 750
    })
    if (!savedDate) wx.setStorageSync('homeSelectedDate', today)
    this.data.timer = setInterval(() => this.updateCityTimes(), 30000)
  },

  onShow: function () {
    syncTabBar(this)
    this._homeVisible = true
    const resetReportFilter = wx.getStorageSync('homeResetReportFilter')
    if (resetReportFilter) wx.removeStorageSync('homeResetReportFilter')
    this.setData({
      greetingName: wx.getStorageSync('myNickName') || '家人',
      currentFilter: resetReportFilter ? 'all' : this.data.currentFilter
    })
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
      }, () => this.loadHomeFamilyContext().then(refreshForDate))
    } else {
      this.loadHomeFamilyContext().then(refreshForDate)
    }
    this.updateCityTimes()
    this.loadCityWeatherData()
    this.startUnreadWatchers()
  },

  loadHomeFamilyContext: function () {
    return wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openRes => {
      const openid = openRes.result && openRes.result.openid
      if (!openid) throw new Error('无法识别当前微信用户')
      const cachedId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
      return resolveFamilyMembership(db, openid, cachedId).then(membership => {
        // 新导入的开发者工具项目可能还没有本地昵称缓存；此时用云端家庭成员资料补回用户名。
        const localNickName = String(wx.getStorageSync('myNickName') || '').trim()
        const ownMember = (membership.rows || []).find(item => item.openid === openid)
        const cloudNickName = String(ownMember && (ownMember.name || ownMember.nickName) || '').trim()
        const greetingName = localNickName || cloudNickName || '家人'
        if (!localNickName && cloudNickName) wx.setStorageSync('myNickName', cloudNickName)
        if (greetingName !== this.data.greetingName) this.setData({ greetingName })
        const familyId = membership.familyId || ''
        if (familyId) {
          wx.setStorageSync('myFamilyId', familyId)
          wx.setStorageSync('myFamilyOpenid', openid)
        }
        this.setData({ familyId })
        return familyId
      })
    }).catch(err => {
      console.error('读取首页家庭信息失败：', err)
      this.setData({ familyId: '' })
      return ''
    })
  },

  loadCityWeatherData: function () {
    const requestId = (this._cityDataRequestId || 0) + 1
    this._cityDataRequestId = requestId
    wx.cloud.callFunction({ name: 'cityTime', data: { action: 'getHomeData' } }).then(res => {
      if (requestId !== this._cityDataRequestId) return
      if (!res.result || !res.result.success) throw new Error((res.result && res.result.message) || '读取家庭城市失败')
      const own = res.result.own || null
      const offset = own ? Number(own.utcOffsetMinutes) : null
      const family = (res.result.members || []).filter(item => item.openid !== res.result.openid && offset !== null && Number(item.utcOffsetMinutes) !== offset)
      family.sort((a, b) => Math.abs(Number(b.utcOffsetMinutes) - offset) - Math.abs(Number(a.utcOffsetMinutes) - offset))
      family.forEach(item => { item.pickerLabel = `${item.nickName} · ${item.cityName}` })
      const selected = family.find(item => item.openid === this.data.selectedFamilyOpenid) || family[0] || null
      this.setData({
        ownCityCard: own ? this.withCityTime(own) : null,
        familyCityOptions: family,
        selectedFamilyOpenid: selected ? selected.openid : '',
        familyCityCard: selected ? this.withCityTime(selected) : null,
        hasFamily: !!res.result.familyId,
        showFamilyCityPicker: family.length > 0,
        familyNoTimezoneDifference: !!own && family.length === 0 && res.result.familyCityCount === res.result.familyMemberCount,
        familyCityUnavailable: !!own && family.length === 0 && res.result.familyCityCount < res.result.familyMemberCount,
        noFamilyCity: !res.result.familyId
      }, () => this.loadCityWeatherForCards(requestId))
    }).catch(err => console.error('读取双时区城市信息失败：', err))
  },

  withCityTime: function (city) {
    return Object.assign({}, city, { localTime: this.formatCityTime(city.timeZone) })
  },

  formatCityTime: function (timeZone) {
    if (!timeZone) return '--:--'
    try { return new Intl.DateTimeFormat('zh-CN', { timeZone, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()) }
    catch (err) { return '--:--' }
  },

  updateCityTimes: function () {
    if (this.data.ownCityCard) this.setData({ 'ownCityCard.localTime': this.formatCityTime(this.data.ownCityCard.timeZone) })
    if (this.data.familyCityCard) this.setData({ 'familyCityCard.localTime': this.formatCityTime(this.data.familyCityCard.timeZone) })
  },

  loadCityWeatherForCards: function (requestId) {
    const tasks = []
    ;[['ownCityCard', this.data.ownCityCard], ['familyCityCard', this.data.familyCityCard]].forEach(entry => {
      const key = entry[0], city = entry[1]
      if (!city || !Number.isFinite(Number(city.latitude)) || !Number.isFinite(Number(city.longitude))) return
      tasks.push(wx.cloud.callFunction({ name: 'cityTime', data: { action: 'weather', latitude: city.latitude, longitude: city.longitude } }).then(res => {
        const weather = res.result && res.result.weather
        if (weather) weather.iconClass = this.getWeatherIconClass(weather.weatherCode)
        return { key: `${key}.weather`, value: weather }
      }))
    })
    Promise.all(tasks).then(results => {
      if (requestId !== this._cityDataRequestId) return
      results.forEach(item => { if (item.value) this.setData({ [item.key]: item.value }) })
    }).catch(err => console.warn('读取城市天气失败：', err))
  },

  getWeatherIconClass: function (weatherCode) {
    const code = Number(weatherCode)
    if (code === 0) return 'weather-sun'
    if (code === 1 || code === 2) return 'weather-partly-cloudy'
    if (code === 3 || code === 45 || code === 48) return 'weather-cloud'
    if (code >= 95) return 'weather-storm'
    if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'weather-rain'
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'weather-snow'
    return 'weather-cloud'
  },

  onFamilyCityChange: function (e) {
    const member = this.data.familyCityOptions[Number(e.detail.value)]
    if (!member) return
    const requestId = (this._cityDataRequestId || 0) + 1
    this._cityDataRequestId = requestId
    this.setData({ selectedFamilyOpenid: member.openid, familyCityCard: this.withCityTime(member) }, () => this.loadCityWeatherForCards(requestId))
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
      this.loadCityWeatherData()
      wx.stopPullDownRefresh()
      wx.showToast({ title: '已刷新', icon: 'none' })
    })
  },

  loadPosts: function () {
    if (!this.data.familyId) {
      this.setData({ posts: [], loadingPosts: false })
      return
    }
    const likedPostIds = wx.getStorageSync('likedPosts') || []
    const selectedDate = this.data.selectedDate || this.formatDateKey(new Date())
    const requestId = (this.postsRequestId || 0) + 1
    this.postsRequestId = requestId
    this.setData({ loadingPosts: true })
    const range = this.getDateRange(selectedDate)

    wx.cloud.callFunction({
      name: 'familyContent',
      data: {
        action: 'getFeedItems',
        kind: 'post',
        startTime: range.start.getTime(),
        endTime: range.end.getTime()
      }
    }).then(response => {
      if (requestId !== this.postsRequestId || selectedDate !== this.data.selectedDate) return
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '读取分享失败')
      const sourcePosts = result.items || []
      return getFamilyMediaUrls(sourcePosts.map(post => ({ type: 'post', id: post._id }))).then(urls => {
        const posts = sourcePosts.map(post => Object.assign({}, post, {
          timeText: this.formatTime(post.createTime),
          displayTime: this.formatFeedTime(post.createTime),
          isLiked: likedPostIds.includes(post._id),
          commentCount: Number(post.commentCount) || 0,
          displayImages: toDisplayImages(post.images, urls)
        }))
        this.setData({ posts, activeShareIndex: 0, shareScrollLeft: 0, loadingPosts: false })
      })
    }).catch(err => {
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

    wx.cloud.callFunction({ name: 'familyInteractions', data: {
      action: 'changeLike', targetType: 'post', targetId: id, delta: isLiked ? 1 : -1
    } }).then(response => {
      if (!response.result || !response.result.success) throw new Error((response.result && response.result.message) || '点赞更新失败')
      const currentPosts = this.data.posts.slice()
      const currentIndex = currentPosts.findIndex(post => post._id === id)
      if (currentIndex >= 0) {
        currentPosts[currentIndex].likes = response.result.likes
        this.setData({ posts: currentPosts })
      }
      if (isLiked) createLikeNotice('post', id, posts[index]._openid)
    }).catch(err => {
      console.error('更新帖子点赞失败：', err)
      const currentPosts = this.data.posts.slice()
      const currentIndex = currentPosts.findIndex(post => post._id === id)
      if (currentIndex >= 0) {
        currentPosts[currentIndex].isLiked = wasLiked
        currentPosts[currentIndex].likes = posts[index].likes - (isLiked ? 1 : -1)
        this.setData({ posts: currentPosts })
      }
      wx.setStorageSync('likedPosts', isLiked
        ? likedPostIds.filter(item => item !== id)
        : likedPostIds.concat(id))
      wx.showToast({ title: '点赞没有保存成功，请重试', icon: 'none' })
    })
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
    const requestId = (this._unreadWatchRequestId || 0) + 1
    this._unreadWatchRequestId = requestId
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => {
      if (!this._homeVisible || requestId !== this._unreadWatchRequestId) return
      const openid = res.result && res.result.openid
      if (!openid) return
      this.checkUnread(openid)
      this._unreadPollTimer = setInterval(() => {
        if (this._homeVisible) this.checkUnread(openid)
      }, 30000)
    }).catch(err => console.error('开启互动消息检查失败：', err))
  },

  closeUnreadWatchers: function () {
    this._unreadWatchRequestId = (this._unreadWatchRequestId || 0) + 1
    if (this._unreadPollTimer) clearInterval(this._unreadPollTimer)
    this._unreadPollTimer = null
  },

  loadReports: function (callback) {
    if (!this.data.familyId) {
      this.setData({ allReports: [], reports: [], loadingReports: false })
      if (callback) callback()
      return
    }
    const likedIds = wx.getStorageSync('likedReports') || []
    const selectedDate = this.data.selectedDate || this.formatDateKey(new Date())
    const requestId = (this.reportsRequestId || 0) + 1
    this.reportsRequestId = requestId
    this.setData({ loadingReports: true })
    const range = this.getDateRange(selectedDate)

    wx.cloud.callFunction({
      name: 'familyContent',
      data: {
        action: 'getFeedItems',
        kind: 'report',
        startTime: range.start.getTime(),
        endTime: range.end.getTime()
      }
    }).then(response => {
      if (requestId !== this.reportsRequestId || selectedDate !== this.data.selectedDate) {
        if (callback) callback()
        return
      }
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '读取报备失败')
      const typeMap = { status: '状态', trip: '行程', mood: '心情' }
      // 兼容云端仍返回 reports 的旧版函数响应，避免函数端与客户端版本短暂不一致时把首页渲染成空列表。
      const sourceReports = Array.isArray(result.items) && result.items.length
        ? result.items
        : (Array.isArray(result.reports) ? result.reports : (Array.isArray(result.items) ? result.items : []))
      return getFamilyMediaUrls(sourceReports.map(item => ({ type: 'report', id: item._id }))).then(urls => {
        const list = sourceReports.map(item => Object.assign({}, item, {
          typeText: typeMap[item.type] || '报备',
          timeText: this.formatTime(item.createTime),
          relativeTime: this.formatTime(item.createTime),
          clockTime: this.formatClockTime(item.createTime),
          isLiked: likedIds.includes(item._id),
          commentCount: Number(item.commentCount) || 0,
          displayImages: toDisplayImages(item.images, urls)
        }))

        this.setData({ allReports: list, loadingReports: false }, () => {
          this.changeFilter({ currentTarget: { dataset: { type: this.data.currentFilter } } })
        })
        if (callback) callback()
      })
    }).catch(err => {
      if (requestId !== this.reportsRequestId) return
      console.error('首页报备加载失败：', { selectedDate, familyId: this.data.familyId, error: err })
      this.setData({ loadingReports: false })
      wx.showToast({ title: '报备加载失败', icon: 'none' })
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

    wx.cloud.callFunction({ name: 'familyInteractions', data: {
      action: 'changeLike', targetType: 'report', targetId: id, delta: newIsLiked ? 1 : -1
    } }).then(response => {
      if (!response.result || !response.result.success) throw new Error((response.result && response.result.message) || '点赞更新失败')
      const latest = this.data.allReports.slice()
      const latestIndex = latest.findIndex(item => item._id === id)
      if (latestIndex >= 0) latest[latestIndex].likes = response.result.likes
      this.setData({ allReports: latest })
      this.changeFilter({ currentTarget: { dataset: { type: this.data.currentFilter } } })
      if (newIsLiked) createLikeNotice('report', id, allReports[index]._openid)
    }).catch(err => {
      console.error('更新报备点赞失败：', err)
      const latest = this.data.allReports.slice()
      const latestIndex = latest.findIndex(item => item._id === id)
      if (latestIndex >= 0) {
        latest[latestIndex].isLiked = !newIsLiked
        latest[latestIndex].likes = allReports[index].likes
      }
      this.setData({ allReports: latest })
      this.changeFilter({ currentTarget: { dataset: { type: this.data.currentFilter } } })
      wx.setStorageSync('likedReports', newIsLiked
        ? likedIds.filter(item => item !== id)
        : likedIds.concat(id))
      wx.showToast({ title: '点赞没有保存成功，请重试', icon: 'none' })
    })
  },

  deleteReport: function (e) {
    const id = e.currentTarget.dataset.id
    openDeleteConfirm(this, { title: '删除报备', content: '确定要删除这条报备吗？' }, () => {
      wx.showLoading({ title: '删除中...' })
      wx.cloud.callFunction({ name: 'familyContent', data: { action: 'deleteReport', id } }).then(response => {
        const result = response && response.result
        if (!result || !result.success) throw new Error((result && result.message) || '删除失败')
        wx.hideLoading()
        wx.showToast({ title: '已删除', icon: 'success' })
        this.loadReports()
      }).catch(err => {
        wx.hideLoading()
        wx.showModal({ title: '删除失败', content: err.message || '只能删除自己发的报备哦', showCancel: false })
      })
    })
  },

  handleDeleteConfirm: function () { confirmDeleteAction(this) },
  handleDeleteCancel: function () { cancelDeleteConfirm(this) },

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

  formatClockTime: function (date) {
    if (!date) return ''
    const d = new Date(date)
    return `${('0' + d.getHours()).slice(-2)}:${('0' + d.getMinutes()).slice(-2)}`
  },

  formatFeedTime: function (date) {
    if (!date) return ''
    const d = new Date(date)
    const today = new Date()
    if (d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth() && d.getDate() === today.getDate()) {
      return `今天 ${this.formatClockTime(d)}`
    }
    return `${d.getMonth() + 1}月${d.getDate()}日 ${this.formatClockTime(d)}`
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
  },

  onSearchInput: function (e) {
    this.setData({ searchKeyword: e.detail.value || '' })
  },

  submitSearch: function () {
    const keyword = (this.data.searchKeyword || '').trim()
    if (!keyword) {
      wx.showToast({ title: '请输入搜索内容', icon: 'none' })
      return
    }
    this.setData({ searchKeyword: '' })
    wx.navigateTo({ url: `/pages/search/search?keyword=${encodeURIComponent(keyword)}` })
  }
})
