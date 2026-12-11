const db = wx.cloud.database()

Page({
  data: {
    nickName: '',
    openid: '',
    avatarUrl: '',
    reportOnly: false,
    activityHeading: 'Ta 的动态',
    summaryText: '',
    emptyText: 'Ta 还没有发布过报备或帖子。',
    activities: [],
    loading: true
  },

  onLoad: function (options) {
    const decodeOption = function (value) {
      if (!value) return ''
      try {
        return decodeURIComponent(value)
      } catch (err) {
        return value
      }
    }
    const nickName = decodeOption(options.name) || '家人'
    const openid = decodeOption(options.openid)
    const avatarUrl = decodeOption(options.avatarUrl)
    const reportOnly = options.scope === 'reports'
    this.setData({
      nickName,
      openid,
      avatarUrl: avatarUrl || '/images/icons/avatar.png',
      reportOnly,
      activityHeading: reportOnly ? '报备记录' : 'Ta 的动态',
      emptyText: reportOnly ? '还没有报备记录。' : 'Ta 还没有发布过报备或帖子。'
    })
    wx.setNavigationBarTitle({ title: nickName })
    this.loadMemberActivities(openid, nickName, reportOnly)
  },

  loadMemberActivities: function (openid, nickName, reportOnly) {
    wx.showLoading({ title: reportOnly ? '加载报备...' : '加载动态...' })
    const loadByMember = (collectionName) => {
      const queries = []
      if (openid) queries.push(db.collection(collectionName).where({ _openid: openid }).limit(100).get())
      // 兼容旧数据；带有不同 OpenID 的同名记录会在合并时排除。
      if (nickName) queries.push(db.collection(collectionName).where({ nickName }).limit(100).get())
      if (!queries.length) return Promise.resolve([])
      return Promise.all(queries).then(results => {
        const records = []
        const seen = {}
        results.forEach(result => (result.data || []).forEach(item => {
          if (openid && item._openid && item._openid !== openid) return
          const key = item._id || `${item.nickName}_${item.createTime}_${item.content}`
          if (seen[key]) return
          seen[key] = true
          records.push(item)
        }))
        return records
      })
    }

    const queries = reportOnly ? [loadByMember('reports'), Promise.resolve([])] : [loadByMember('reports'), loadByMember('posts')]
    Promise.all(queries).then(([reports, posts]) => {
      const reportTypeMap = { status: '状态', trip: '行程', mood: '心情' }
      const activities = reports.map(item => Object.assign({}, item, {
        kind: 'report',
        typeText: reportTypeMap[item.type] || '报备',
        locationText: item.location || '',
        timeText: this.formatTime(item.createTime),
        sortTime: this.toTimestamp(item.createTime)
      })).concat(posts.map(item => Object.assign({}, item, {
        kind: 'post',
        typeText: '帖子',
        locationText: item.locationName || '',
        timeText: this.formatTime(item.createTime),
        sortTime: this.toTimestamp(item.createTime)
      })))
      activities.sort((a, b) => b.sortTime - a.sortTime)
      this.setData({
        activities,
        loading: false,
        summaryText: reportOnly ? `共 ${activities.length} 条报备记录` : `Ta 分享过 ${activities.length} 条家庭动态`
      })
      wx.hideLoading()
    }).catch(err => {
      console.error('加载家人动态失败：', err)
      this.setData({ activities: [], loading: false })
      wx.hideLoading()
      wx.showToast({ title: '动态加载失败', icon: 'none' })
    })
  },

  toTimestamp: function (value) {
    if (!value) return 0
    const date = value instanceof Date ? value : new Date(value)
    const time = date.getTime()
    return isNaN(time) ? 0 : time
  },

  formatTime: function (value) {
    if (!value) return ''
    const date = value instanceof Date ? value : new Date(value)
    if (isNaN(date.getTime())) return ''
    const month = date.getMonth() + 1
    const day = date.getDate()
    const hour = `${date.getHours()}`.padStart(2, '0')
    const minute = `${date.getMinutes()}`.padStart(2, '0')
    return `${month}月${day}日 ${hour}:${minute}`
  },

  openActivity: function (e) {
    const { id, kind } = e.currentTarget.dataset
    if (!id) return
    const page = kind === 'post' ? 'post-detail' : 'detail'
    wx.navigateTo({ url: `/pages/${page}/${page}?id=${encodeURIComponent(id)}` })
  },

  previewImage: function (e) {
    const urls = e.currentTarget.dataset.urls || []
    const current = e.currentTarget.dataset.current
    if (urls.length) wx.previewImage({ current, urls })
  },

  openLocation: function (e) {
    const { latitude, longitude, name } = e.currentTarget.dataset
    if (!latitude || !longitude) return
    wx.openLocation({ latitude: Number(latitude), longitude: Number(longitude), name: name || '位置' })
  }
})
