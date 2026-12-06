const db = wx.cloud.database()

Page({
  data: {
    reportId: '',
    report: {},
    comments: [],
    commentContent: '',
    nickName: '家人'
  },

  onLoad: function (options) {
    if (!options.id) return
    this.setData({ reportId: options.id })
    
    const savedName = wx.getStorageSync('myNickName')
    if (savedName) this.setData({ nickName: savedName })

    this.loadReport(options.id)
    this.loadComments(options.id)
  },

  loadReport: function (id) {
    db.collection('reports').doc(id).get().then(res => {
      const typeMap = { status: '状态', trip: '行程', mood: '心情' }
      this.setData({
        report: {
          ...res.data,
          typeText: typeMap[res.data.type] || '报备',
          timeText: this.formatTime(res.data.createTime)
        }
      })
    })
  },

  loadComments: function (reportId) {
    db.collection('comments')
      .where({ reportId: reportId })
      .orderBy('createTime', 'asc')
      .get()
      .then(res => {
        const list = res.data.map(item => {
          return { ...item, timeText: this.formatTime(item.createTime) }
        })
        this.setData({ comments: list })
      })
  },

  onCommentInput: function (e) {
    this.setData({ commentContent: e.detail.value })
  },

  submitComment: function () {
    const { commentContent, nickName, reportId } = this.data
    if (!commentContent.trim()) return

    wx.showLoading({ title: '发送中...' })
    db.collection('comments').add({
      data: {
        reportId: reportId,
        content: commentContent.trim(),
        nickName: nickName,
        createTime: db.serverDate()
      }
    }).then(() => {
      wx.hideLoading()
      this.setData({ commentContent: '' })
      this.loadComments(reportId)
    }).catch(err => {
      wx.hideLoading()
      wx.showToast({ title: '发送失败', icon: 'none' })
    })
  },

  previewImage: function (e) {
    const current = e.currentTarget.dataset.current
    const urls = e.currentTarget.dataset.urls
    wx.previewImage({ current, urls })
  },

  formatTime: function (date) {
    if (!date) return ''
    const d = new Date(date)
    const now = new Date()
    const diff = Math.floor((now - d) / 1000)
    if (diff < 60) return '刚刚'
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前'
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前'
    return `${d.getMonth()+1}月${d.getDate()}日`
  }
})