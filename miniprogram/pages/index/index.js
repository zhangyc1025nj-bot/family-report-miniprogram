const db = wx.cloud.database()

Page({
  data: {
    reports: [],
    allReports: [], 
    currentFilter: 'all', 
    myZoneName: '墨尔本',
    cnTime: '',
    myTime: '',
    timer: null,
    hasUnread: false,
    weather: null
  },

  onLoad: function () {
    this.updateTime()
    this.data.timer = setInterval(() => {
      this.updateTime()
    }, 1000)
    this.getWeather()
  },

  onShow: function () {
    this.loadReports()
    this.updateTime()
    this.checkUnread()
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
    if (this.data.timer) {
      clearInterval(this.data.timer)
    }
  },

  onPullDownRefresh: function () {
    this.loadReports(() => {
      this.checkUnread()
      this.getWeather()
      wx.stopPullDownRefresh()
      wx.showToast({ title: '已刷新', icon: 'none' })
    })
  },

  checkUnread: function () {
    const myName = wx.getStorageSync('myNickName') || ''
    const lastReadTime = wx.getStorageSync('lastReadMessageTime') || 0

    db.collection('comments').orderBy('createTime', 'desc').get().then(res => {
      const hasNew = res.data.some(item => {
        if (item.nickName === myName) return false;
        if (lastReadTime === 0) return true;
        return new Date(item.createTime).getTime() > lastReadTime;
      })
      this.setData({ hasUnread: hasNew })
    }).catch(err => { console.log('检查未读失败', err) })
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

    Promise.all([
      db.collection('reports').orderBy('createTime', 'desc').get(),
      db.collection('comments').get()
    ]).then(([reportRes, commentRes]) => {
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
      
      this.setData({ allReports: list }, () => {
        this.changeFilter({ currentTarget: { dataset: { type: this.data.currentFilter } } })
      })
      
      if (callback) callback()
    }).catch(err => {
      console.error('加载失败', err)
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