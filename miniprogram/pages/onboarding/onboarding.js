Page({
  data: {
    statusBarHeight: 20,
    menuTop: 28,
    menuHeight: 32
  },

  onLoad() {
    const system = wx.getSystemInfoSync()
    const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null
    this.setData({
      statusBarHeight: system.statusBarHeight || 20,
      menuTop: menu ? menu.top : (system.statusBarHeight || 20) + 8,
      menuHeight: menu ? menu.height : 32
    })

    if (wx.getStorageSync('hasSeenFamilyOnboarding')) {
      wx.switchTab({ url: '/pages/index/index' })
    }
  },

  startUsing() {
    wx.setStorageSync('hasSeenFamilyOnboarding', true)
    wx.switchTab({ url: '/pages/index/index' })
  }
})
