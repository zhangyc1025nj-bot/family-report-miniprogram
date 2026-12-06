const db = wx.cloud.database()

Page({
  data: {
    reports: [],
    melTime: '',
    cnTime: '',
    timer: null
  },

  onLoad: function () {
    this.updateTime()
    this.data.timer = setInterval(() => {
      this.updateTime()
    }, 1000)
  },

  onUnload: function () {
    if (this.data.timer) {
      clearInterval(this.data.timer)
    }
  },

  updateTime: function () {
    const now = new Date()
    const melTimeStr = now.toLocaleTimeString('en-AU', { 
      timeZone: 'Australia/Melbourne', 
      hour: '2-digit', 
      minute: '2-digit' 
    })
    const cnTimeStr = now.toLocaleTimeString('zh-CN', { 
      timeZone: 'Asia/Shanghai', 
      hour: '2-digit', 
      minute: '2-digit' 
    })

    this.setData({
      melTime: melTimeStr,
      cnTime: cnTimeStr
    })
  },

  onShow: function () {
    this.loadReports()
  },

  loadReports: function () {
    db.collection('reports')
      .orderBy('createTime', 'desc')
      .get()
      .then(res => {
        const typeMap = { status: '状态', trip: '行程', mood: '心情' }
        const list = res.data.map(item => {
          return {
            ...item,
            typeText: typeMap[item.type] || '报备',
            timeText: this.formatTime(item.createTime)
          }
        })
        this.setData({ reports: list })
      })
      .catch(err => {
        console.error('加载失败', err)
        wx.showToast({ title: '加载失败', icon: 'none' })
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

  // 👇 新增：跳转到详情页
  goToDetail: function(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/detail/detail?id=${id}`
    })
  }
})