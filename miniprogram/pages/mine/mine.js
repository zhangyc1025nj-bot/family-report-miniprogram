const { syncTabBar } = require('../../utils/tab-bar')

Page({
  data: {
    nickName: '',
    avatarUrl: '/images/icons/avatar.png'
  },

  onShow: function () {
    syncTabBar(this)
    const nickName = wx.getStorageSync('myNickName') || ''
    this.setData({
      nickName,
      avatarUrl: wx.getStorageSync('myAvatarUrl') || '/images/icons/avatar.png'
    })
  },

  goToProfile: function () {
    wx.navigateTo({ url: '/pages/profile-edit/profile-edit' })
  },

  goToMyReports: function () {
    const name = this.data.nickName
    if (!name) {
      wx.showToast({ title: '请先完善个人资料', icon: 'none' })
      return
    }
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => {
      const openid = res.result && res.result.openid
      if (!openid) throw new Error('没有获取到当前用户')
      wx.navigateTo({ url: `/pages/member/member?openid=${encodeURIComponent(openid)}&name=${encodeURIComponent(name)}&scope=reports` })
    }).catch(err => {
      console.error('打开我的报备记录失败：', err)
      wx.showToast({ title: '暂时无法读取个人记录', icon: 'none' })
    })
  },

  goToSettings: function () {
    wx.navigateTo({ url: '/pages/settings/settings' })
  }
})
