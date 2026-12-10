Page({
  data: {
    messages: []
  },

  onShow: function () {
    this.loadMessages()
  },

  loadMessages: function () {
    wx.showLoading({ title: '加载中...' })
    wx.cloud.callFunction({
      name: 'messageCenter',
      data: { action: 'loadAndMarkRead' }
    }).then(res => {
      wx.hideLoading()
      if (!res.result || !res.result.success) {
        throw new Error((res.result && res.result.message) || '读取互动消息失败')
      }
      const messages = (res.result.messages || []).map(item => Object.assign({}, item, {
        timeText: item.timeText || this.formatTime(item.createTime),
        actionText: item.actionType === 'like'
          ? (item.targetType === 'post' ? '点赞了你的分享' : '点赞了你的报备')
          : (item.targetType === 'post' ? '评论了你的分享' : '给你留言了')
      }))
      this.setData({ messages: messages.slice(0, 20) })
    }).catch(err => {
      wx.hideLoading()
      console.error('加载互动消息失败：', err)
      wx.showToast({ title: '消息加载失败', icon: 'none' })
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
    return `${d.getMonth() + 1}月${d.getDate()}日`
  },

  goToDetail: function (e) {
    const { id, targetType } = e.currentTarget.dataset
    if (!id) return
    const page = targetType === 'post' ? 'post-detail' : 'detail'
    wx.navigateTo({ url: `/pages/${page}/${page}?id=${encodeURIComponent(id)}` })
  }
})
