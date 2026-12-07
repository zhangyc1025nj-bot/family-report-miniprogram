const db = wx.cloud.database()

Page({
  data: {
    reports: [],
    myZoneName: '墨尔本',
    cnTime: '',
    myTime: '',
    timer: null
  },

  onLoad: function () {
    this.updateTime()
    this.data.timer = setInterval(() => {
      this.updateTime()
    }, 1000)
  },

  onShow: function () {
    this.loadReports()
    this.updateTime()
  },

  onUnload: function () {
    if (this.data.timer) {
      clearInterval(this.data.timer)
    }
  },

  onPullDownRefresh: function () {
    this.loadReports(() => {
      wx.stopPullDownRefresh()
      wx.showToast({ title: '已刷新', icon: 'none' })
    })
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

    const myTimeStr = now.toLocaleTimeString(myZone.lang, { 
      timeZone: myZone.code, hour: '2-digit', minute: '2-digit' 
    })
    const cnTimeStr = now.toLocaleTimeString('zh-CN', { 
      timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit' 
    })

    this.setData({
      myZoneName: myZone.name,
      myTime: myTimeStr,
      cnTime: cnTimeStr
    })
  },

  loadReports: function (callback) {
    const likedIds = wx.getStorageSync('likedReports') || []

    db.collection('reports')
      .orderBy('createTime', 'desc')
      .get()
      .then(res => {
        const typeMap = { status: '状态', trip: '行程', mood: '心情' }
        const list = res.data.map(item => {
          return {
            ...item,
            typeText: typeMap[item.type] || '报备',
            timeText: this.formatTime(item.createTime),
            isLiked: likedIds.includes(item._id)
          }
        })
        this.setData({ reports: list })
        if (callback) callback()
      })
      .catch(err => {
        console.error('加载失败', err)
        if (callback) callback()
      })
  },

  toggleLike: function (e) {
    const id = e.currentTarget.dataset.id
    const isLiked = e.currentTarget.dataset.liked
    const reports = this.data.reports
    const index = reports.findIndex(item => item._id === id)
    
    if (index === -1) return

    const newIsLiked = !isLiked
    const newLikes = newIsLiked ? (reports[index].likes || 0) + 1 : Math.max(0, (reports[index].likes || 0) - 1)
    
    const key = `reports[${index}].isLiked`
    const keyCount = `reports[${index}].likes`
    this.setData({
      [key]: newIsLiked,
      [keyCount]: newLikes
    })

    let likedIds = wx.getStorageSync('likedReports') || []
    if (newIsLiked) {
      likedIds.push(id)
    } else {
      likedIds = likedIds.filter(item => item !== id)
    }
    wx.setStorageSync('likedReports', likedIds)

    db.collection('reports').doc(id).update({
      data: {
        likes: db.command.inc(newIsLiked ? 1 : -1)
      }
    }).catch(err => {
      console.error('更新点赞失败', err)
    })
  },

  deleteReport: function (e) {
    const id = e.currentTarget.dataset.id
    const name = e.currentTarget.dataset.name
    
    wx.showModal({
      title: '删除报备',
      content: `确定要删除这条报备吗？`,
      confirmColor: '#FF4757',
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
    wx.navigateTo({
      url: `/pages/detail/detail?id=${id}`
    })
  }
})