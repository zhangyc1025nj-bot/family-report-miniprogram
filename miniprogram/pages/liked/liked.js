const { getFamilyMediaUrls, toDisplayImages } = require('../../utils/family-media')

Page({
  data: {
    items: [],
    visibleItems: [],
    filter: 'all',
    loading: true,
    errorText: ''
  },

  onShow: function () {
    this.loadLikes()
  },

  loadLikes: function () {
    this.setData({ loading: true, errorText: '' })
    wx.cloud.callFunction({ name: 'familyInteractions', data: { action: 'listMyLikes' } })
      .then(response => {
        const result = response && response.result
        if (!result || !result.success) throw new Error((result && result.message) || '读取点赞列表失败')
        const items = result.items || []
        return getFamilyMediaUrls(items.map(item => ({ type: item.kind, id: item._id }))).then(urls => {
          const reportTypeMap = { status: '状态', trip: '行程', mood: '心情' }
          const normalized = items.map(item => Object.assign({}, item, {
              typeText: item.kind === 'post' ? '家庭帖子' : (reportTypeMap[item.type] || '家庭报备'),
              timeText: this.formatTime(item.createTime),
              displayImages: toDisplayImages(item.images, urls)
            }))
          this.setData({
            items: normalized,
            visibleItems: this.filterItems(normalized, this.data.filter),
            loading: false
          })
        })
      })
      .catch(error => {
        console.error('读取我赞过的内容失败：', error)
        this.setData({ items: [], loading: false, errorText: error.message || '暂时无法读取点赞内容' })
      })
  },

  setFilter: function (e) {
    const filter = e.currentTarget.dataset.filter
    this.setData({ filter, visibleItems: this.filterItems(this.data.items, filter) })
  },

  filterItems: function (items, filter) {
    return items.filter(item => filter === 'all' || item.kind === filter)
  },

  openItem: function (e) {
    const { id, kind } = e.currentTarget.dataset
    if (!id) return
    const page = kind === 'post' ? 'post-detail' : 'detail'
    wx.navigateTo({ url: `/pages/${page}/${page}?id=${encodeURIComponent(id)}` })
  },

  unlike: function (e) {
    const { id, kind } = e.currentTarget.dataset
    if (!id || !kind) return
    wx.cloud.callFunction({ name: 'familyInteractions', data: {
      action: 'changeLike', targetType: kind, targetId: id, delta: -1
    } }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '取消点赞失败')
      const storageKey = kind === 'post' ? 'likedPosts' : 'likedReports'
      const localIds = wx.getStorageSync(storageKey) || []
      wx.setStorageSync(storageKey, localIds.filter(itemId => itemId !== id))
      const items = this.data.items.filter(item => item._id !== id || item.kind !== kind)
      this.setData({ items, visibleItems: this.filterItems(items, this.data.filter) })
      wx.showToast({ title: '已取消点赞', icon: 'none' })
    }).catch(error => {
      console.error('取消点赞失败：', error)
      wx.showToast({ title: error.message || '操作失败，请重试', icon: 'none' })
    })
  },

  formatTime: function (value) {
    if (!value) return ''
    const date = value instanceof Date ? value : new Date(value)
    if (isNaN(date.getTime())) return ''
    return `${date.getMonth() + 1}月${date.getDate()}日`
  }
})
