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
    
    // 获取所有报备数据，通过计算提取出不同的名字
    db.collection('reports').get().then(res => {
      wx.hideLoading()
      const reports = res.data
      const memberMap = {}

      // 统计每个人发了多少条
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

      // 转换成数组并按次数排序
      const membersArray = Object.keys(memberMap).map(name => {
        return { name: name, count: memberMap[name] }
      }).sort((a, b) => b.count - a.count)

      this.setData({ members: membersArray })
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
    })
  }
})