const db = wx.cloud.database()

Page({
  data: {
    members: []
  },

  onShow: function () {
    this.loadMembers()
  },

  loadMembers: function () {
    wx.showLoading({ title: '加载中...' })
    
    db.collection('reports').get().then(res => {
      wx.hideLoading()
      const reports = res.data
      const memberMap = {}

      reports.forEach(item => {
        const name = item.nickName
        if (name) {
          if (memberMap[name]) {
            memberMap[name] += 1
          } else {
            memberMap[name] = 1
          }
        }
      })

      const membersArray = Object.keys(memberMap).map(name => {
        return { name: name, count: memberMap[name] }
      }).sort((a, b) => b.count - a.count)

      this.setData({ members: membersArray })
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
    })
  },

  // 催报备事件
  urgeMember: function (e) {
    const targetName = e.currentTarget.dataset.name
    
    wx.showModal({
      title: '催一催',
      content: `确定要提醒 ${targetName} 报备吗？`,
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '发送中...' })
          wx.cloud.callFunction({
            name: 'urgeReport',
            data: { targetName: targetName }
          }).then(res => {
            wx.hideLoading()
            if (res.result.success) {
              wx.showToast({ title: '提醒已发送', icon: 'success' })
            } else {
              wx.showToast({ title: '发送失败', icon: 'none' })
            }
          }).catch(err => {
            wx.hideLoading()
            wx.showToast({ title: '云端错误', icon: 'none' })
          })
        }
      }
    })
  },

  // 👇 新增：跳转到个人主页
  goToMember: function(e) {
    const name = e.currentTarget.dataset.name
    wx.navigateTo({
      url: `/pages/member/member?name=${name}`
    })
  }
})