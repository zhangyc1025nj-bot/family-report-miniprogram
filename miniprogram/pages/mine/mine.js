const db = wx.cloud.database()

Page({
  data: {
    nickName: '',
    timeZones: ['澳大利亚/墨尔本 (Melbourne)', '中国/南京 (Asia/Shanghai)', '英国/伦敦 (London)', '美国/纽约 (New York)'],
    timeZoneIndex: 0,
    customNote: '记得给家人发个动态哦',
    remindTime: '22:00',
    tmplId: 'DWOZhjP4AyR4HXcUiB_kxuOpCavj839Dh8ay2Lf7-Hk'
  },

  onShow: function () {
    this.setData({
      nickName: wx.getStorageSync('myNickName') || '',
      timeZoneIndex: wx.getStorageSync('myTimeZoneIndex') || 0,
      customNote: wx.getStorageSync('myNote') || '记得给家人发个动态哦',
      remindTime: wx.getStorageSync('myRemindTime') || '22:00'
    })
  },

  saveNickName: function (e) {
    this.setData({ nickName: e.detail.value })
    wx.setStorageSync('myNickName', e.detail.value)
  },
  changeTimeZone: function (e) {
    this.setData({ timeZoneIndex: e.detail.value })
    wx.setStorageSync('myTimeZoneIndex', e.detail.value)
  },
  saveNote: function (e) {
    this.setData({ customNote: e.detail.value })
    wx.setStorageSync('myNote', e.detail.value)
  },
  changeTime: function (e) {
    this.setData({ remindTime: e.detail.value })
    wx.setStorageSync('myRemindTime', e.detail.value)
  },

  subscribeMsg: function () {
    const tmplId = this.data.tmplId;
    wx.requestSubscribeMessage({
      tmplIds: [tmplId],
      success: (res) => {
        if (res[tmplId] === 'accept') {
          wx.showToast({ title: '授权成功！', icon: 'success' })
          this.saveSettingsToCloud()
        }
      }
    })
  },

  saveSettingsToCloud: function() {
    const { nickName, customNote, remindTime } = this.data
    db.collection('user_settings').add({
      data: {
        nickName: nickName || '家人',
        note: customNote,
        time: remindTime,
        createTime: db.serverDate()
      }
    }).then(() => {
      console.log('用户设置已保存到云端')
    })
  },

  goToMyReports: function () {
    const name = this.data.nickName
    if (!name) {
      wx.showToast({ title: '请先设置你的称呼', icon: 'none' })
      return
    }
    wx.navigateTo({
      url: `/pages/member/member?name=${name}`
    })
  },

  // 👇 新增：跳转到指南页面
  goToGuide: function () {
    wx.navigateTo({
      url: '/pages/guide/guide'
    })
  }
})