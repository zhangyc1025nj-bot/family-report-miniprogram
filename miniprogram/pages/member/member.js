const db = wx.cloud.database()

Page({
  data: {
    nickName: '',
    reports: []
  },

  onLoad: function (options) {
    if (options.name) {
      this.setData({ nickName: options.name })
      this.loadMemberReports(options.name)
    }
  },

  loadMemberReports: function (name) {
    wx.showLoading({ title: '加载中...' })
    
    // 去数据库里只查这个名字发的动态
    db.collection('reports')
      .where({ nickName: name })
      .orderBy('createTime', 'desc')
      .get()
      .then(res => {
        wx.hideLoading()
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
        wx.hideLoading()
        console.error(err)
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