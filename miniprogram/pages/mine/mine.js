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

  onAvatarError: function () {
    this.setData({ avatarUrl: '/images/icons/avatar.png' })
  },

  goToProfile: function () {
    wx.navigateTo({ url: '/pages/profile-edit/profile-edit' })
  },

  goToMyReports: function () {
    this.goToMyActivities('reports')
  },

  goToMyPosts: function () {
    this.goToMyActivities('posts')
  },

  goToMyActivities: function (scope) {
    const name = this.data.nickName || '家人'
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(res => {
      const openid = res.result && res.result.openid
      if (!openid) throw new Error('没有获取到当前用户')
      wx.navigateTo({ url: `/pages/member/member?openid=${encodeURIComponent(openid)}&name=${encodeURIComponent(name)}&scope=${scope}` })
    }).catch(err => {
      console.error('打开我的内容失败：', err)
      wx.showToast({ title: '暂时无法读取个人内容', icon: 'none' })
    })
  },

  goToMyLikes: function () {
    wx.navigateTo({ url: '/pages/liked/liked' })
  },

  goToSettings: function () {
    wx.navigateTo({ url: '/pages/settings/settings' })
  }
})
