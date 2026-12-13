Page({
  data: {
    messages: [],
    unreadCount: 0,
    loading: false,
    loadingMore: false,
    offset: 0,
    hasMore: true
  },

  onShow: function () {
    this.loadMessages(true)
  },

  onReachBottom: function () {
    if (this.data.hasMore) this.loadMessages(false)
  },

  loadMessages: function (reset) {
    const shouldReset = reset !== false
    if (shouldReset ? this.data.loading : this.data.loadingMore) return
    const offset = shouldReset ? 0 : this.data.offset
    this.setData(shouldReset ? { loading: true } : { loadingMore: true })
    if (shouldReset) wx.showLoading({ title: '加载中...' })
    wx.cloud.callFunction({
      name: 'messageCenter',
      data: { action: 'loadMessages', offset, pageSize: 50 }
    }).then(res => {
      if (shouldReset) wx.hideLoading()
      if (!res.result || !res.result.success) {
        const message = res.result && res.result.message
        if (message === '未知操作') throw new Error('请先部署新版互动消息云函数')
        throw new Error(message || '读取互动消息失败')
      }
      const newMessages = (res.result.messages || []).map(item => {
        const nickName = item.nickName || '家人'
        return Object.assign({}, item, {
          nickName,
          avatarText: nickName.slice(0, 1),
          timeText: item.timeText || this.formatTime(item.createTime),
          actionText: item.actionType === 'like'
            ? (item.targetType === 'post' ? '赞了你的分享' : '赞了你的报备')
            : (item.targetType === 'post' ? '评论了你的分享' : '评论了你的报备'),
          detailText: item.actionType === 'like' ? (item.content || '觉得很赞') : (item.content || '')
        })
      })
      this.setData({
        messages: shouldReset ? newMessages : this.data.messages.concat(newMessages),
        unreadCount: Number(res.result.unreadCount) || 0,
        loading: false,
        loadingMore: false,
        offset: offset + newMessages.length,
        hasMore: !!res.result.hasMore
      })
    }).catch(err => {
      if (shouldReset) wx.hideLoading()
      this.setData(shouldReset ? { loading: false } : { loadingMore: false })
      console.error('加载互动消息失败：', err)
      wx.showToast({ title: err.message === '请先部署新版互动消息云函数' ? '请先部署消息云函数' : '消息加载失败', icon: 'none' })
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

  openMessage: function (e) {
    const { id, targetType, actionType } = e.currentTarget.dataset
    if (!id || this._openingMessageId === id) return
    const message = this.data.messages.find(item => item._id === id)
    if (!message) return

    const openDetail = () => {
      const page = targetType === 'post' ? 'post-detail' : 'detail'
      wx.navigateTo({ url: `/pages/${page}/${page}?id=${encodeURIComponent(message.targetId)}` })
    }

    if (message.isRead || String(id).indexOf('legacy_') === 0) {
      openDetail()
      return
    }

    this._openingMessageId = id
    wx.cloud.callFunction({
      name: 'messageCenter',
      data: { action: 'markRead', id, actionType, targetType, targetId: message.targetId }
    }).then(res => {
      if (!res.result || !res.result.success) {
        const message = res.result && res.result.message
        if (message === '未知操作') throw new Error('请先部署新版互动消息云函数')
        throw new Error(message || '更新消息状态失败')
      }
      const messages = this.data.messages.map(item => item._id === id ? Object.assign({}, item, { isRead: true }) : item)
      this.setData({ messages, unreadCount: Math.max(0, this.data.unreadCount - 1) })
      openDetail()
    }).catch(err => {
      console.error('标记互动消息已读失败：', err)
      wx.showToast({ title: err.message === '请先部署新版互动消息云函数' ? '请先部署消息云函数' : '消息状态更新失败，请重试', icon: 'none' })
    }).then(() => {
      this._openingMessageId = ''
    })
  }
})
