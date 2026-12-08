const db = wx.cloud.database()

Page({
  data: {
    messages: []
  },

  onShow: function () {
    this.loadMessages()
  },

  loadMessages: function () {
    wx.showLoading({ title: '加载中...' })

    const myName = wx.getStorageSync('myNickName') || ''
    
    // 我们用 Promise.all 同时拉取「评论」和「报备」
    Promise.all([
      db.collection('comments').orderBy('createTime', 'desc').get(),
      db.collection('reports').orderBy('createTime', 'desc').get()
    ]).then(([commentRes, reportRes]) => {
      wx.hideLoading()
      
      let msgList = []

      // 1. 处理留言消息（排除自己发的）
      commentRes.data.forEach(item => {
        if (item.nickName !== myName) {
          msgList.push({
            _id: item._id,
            reportId: item.reportId,
            nickName: item.nickName,
            actionType: 'comment',
            content: item.content,
            createTime: item.createTime,
            timeText: this.formatTime(item.createTime)
          })
        }
      })

      // 2. 处理点赞消息（只要这条报备是你发的，且点赞数大于0，就生成一条点赞消息）
      reportRes.data.forEach(item => {
        if (item.nickName === myName && item.likes > 0) {
          msgList.push({
            _id: item._id + '_like', // 伪造一个唯一ID
            reportId: item._id,
            nickName: '家人', // 因为没存是谁点的，统称家人
            actionType: 'like',
            content: '觉得很赞', // 赞没有文字内容
            createTime: item.createTime, // 暂用报备时间代替点赞时间
            timeText: this.formatTime(item.createTime)
          })
        }
      })

      // 3. 按时间倒序排列所有消息
      msgList.sort((a, b) => {
        return new Date(b.createTime).getTime() - new Date(a.createTime).getTime()
      })

      // 4. 为了页面干净，我们只显示最近的 20 条
      this.setData({ messages: msgList.slice(0, 20) })
      
    }).catch(err => {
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
    return `${d.getMonth()+1}月${d.getDate()}日`
  },

  goToDetail: function(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` })
  }
})