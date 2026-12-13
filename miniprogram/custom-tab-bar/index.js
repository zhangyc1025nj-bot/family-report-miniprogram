Component({
  data: {
    selected: 0,
    list: [
      { pagePath: 'pages/index/index', text: '首页', icon: '/images/tabbar/home.png' },
      { pagePath: 'pages/calendar/calendar', text: '日历', icon: '/images/tabbar/calendar.png' },
      { pagePath: 'pages/publish/publish', text: '报备', icon: '' },
      { pagePath: 'pages/family/family', text: '家人', icon: '/images/tabbar/family.png' },
      { pagePath: 'pages/mine/mine', text: '我的', icon: '/images/tabbar/mine.png' }
    ]
  },

  lifetimes: {
    attached: function () {
      this.syncSelectedTab()
    }
  },

  pageLifetimes: {
    show: function () {
      this.syncSelectedTab()
      setTimeout(() => this.syncSelectedTab(), 0)
    }
  },

  methods: {
    syncSelectedTab: function () {
      const pages = getCurrentPages()
      const currentPage = pages[pages.length - 1]
      const route = String(currentPage && currentPage.route || '').replace(/^\/+/, '').split('?')[0]
      const selected = this.data.list.findIndex(item => item.pagePath === route)
      if (selected >= 0) this.setData({ selected })
    },

    switchTab: function (e) {
      if (this._switchingTab) return
      const index = Number(e.currentTarget.dataset.index)
      const item = this.data.list[index]
      if (!item) return
      const pages = getCurrentPages()
      const currentPage = pages[pages.length - 1]
      const currentRoute = String(currentPage && currentPage.route || '').replace(/^\/+/, '').split('?')[0]
      if (currentRoute === item.pagePath) {
        this.setData({ selected: index })
        return
      }
      this._switchingTab = true
      wx.switchTab({
        url: `/${item.pagePath}`,
        success: () => {
          this.setData({ selected: index })
        },
        fail: err => {
          console.error('底部导航跳转失败：', err)
          this.syncSelectedTab()
          wx.showToast({ title: '页面跳转失败，请重试', icon: 'none' })
        },
        complete: () => {
          this._switchingTab = false
        }
      })
    }
  }
})
