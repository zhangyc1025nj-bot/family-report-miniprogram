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

  onShow: function() {
    if (this.data.reportId) {
      this.loadReport(this.data.reportId)
    }
  },

  loadReport: function (id) {
    const likedIds = wx.getStorageSync('likedReports') || []
    
    db.collection('reports').doc(id).get().then(res => {
      const typeMap = { status: '状态', trip: '行程', mood: '心情' }
      this.setData({
        report: {
          ...res.data,
          typeText: typeMap[res.data.type] || '报备',
          timeText: this.formatTime(res.data.createTime),
          isLiked: likedIds.includes(id)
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

  deleteComment: function (e) {
    const commentId = e.currentTarget.dataset.id
    
    wx.showModal({
      title: '删除留言',
      content: '确定要删除这条留言吗？',
      confirmColor: '#FF4757',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...' })
          db.collection('comments').doc(commentId).remove().then(() => {
            wx.hideLoading()
            wx.showToast({ title: '已删除', icon: 'success' })
            this.loadComments(this.data.reportId)
          }).catch(err => {
            wx.hideLoading()
            wx.showModal({ title: '删除失败', content: '只能删除自己发的留言哦', showCancel: false })
          })
        }
      }
    })
  },

  toggleLike: function () {
    const { report, reportId } = this.data
    const newIsLiked = !report.isLiked
    const newLikes = newIsLiked ? (report.likes || 0) + 1 : Math.max(0, (report.likes || 0) - 1)

    this.setData({
      'report.isLiked': newIsLiked,
      'report.likes': newLikes
    })

    let likedIds = wx.getStorageSync('likedReports') || []
    if (newIsLiked) {
      likedIds.push(reportId)
    } else {
      likedIds = likedIds.filter(item => item !== reportId)
    }
    wx.setStorageSync('likedReports', likedIds)

    db.collection('reports').doc(reportId).update({
      data: { likes: db.command.inc(newIsLiked ? 1 : -1) }
    }).catch(err => { console.error(err) })
  },

  // 👇 核心修复：不用 navigateTo，改用本地缓存传参并 switchTab
  goToEdit: function () {
    const { report } = this.data
    // 1. 把要修改的内容存到本地临时缓存
    wx.setStorageSync('edit_report_temp', {
      id: this.data.reportId,
      content: report.content,
      type: report.type,
      location: report.location,
      latitude: report.latitude,
      longitude: report.longitude,
      images: report.images
    })
    // 2. 跳转到底部 TabBar 的发布页
    wx.switchTab({
      url: '/pages/publish/publish'
    })
  },

  openLocation: function () {
    const { report } = this.data
    if (!report.latitude || !report.longitude) {
      wx.showToast({ title: '该地点无坐标数据', icon: 'none' })
      return
    }
    wx.openLocation({
      latitude: Number(report.latitude),
      longitude: Number(report.longitude),
      name: report.location,
      scale: 18
    })
  },

  deleteReport: function () {
    wx.showModal({
      title: '⚠️ 危险操作',
      content: '删除后将无法恢复，确定要删除这条报备吗？',
      confirmColor: '#FF4757',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...' })
          db.collection('reports').doc(this.data.reportId).remove().then(() => {
            wx.hideLoading()
            wx.showToast({ title: '已删除', icon: 'success' })
            setTimeout(() => {
              wx.navigateBack()
            }, 800)
          }).catch(err => {
            wx.hideLoading()
            wx.showModal({ title: '删除失败', content: '只能删除自己发的报备哦', showCancel: false })
          })
        }
      }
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