const { getFamilyMediaUrls, toDisplayImages, toDisplayImage } = require('../../utils/family-media')

Page({
  data: {
    nickName: '',
    openid: '',
    avatarUrl: '',
    reportOnly: false,
    postsOnly: false,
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
    const postsOnly = options.scope === 'posts'
    this.setData({
      nickName,
      openid,
      avatarUrl: avatarUrl || '/images/icons/avatar.png',
      reportOnly,
      postsOnly,
      activityHeading: reportOnly ? '报备记录' : (postsOnly ? '家庭帖子' : 'Ta 的动态'),
      emptyText: reportOnly ? '还没有报备记录。' : (postsOnly ? '还没有家庭帖子。' : 'Ta 还没有发布过报备或帖子。')
    })
    wx.setNavigationBarTitle({ title: nickName })
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(result => {
      const viewerOpenid = result.result && result.result.openid
      if (!viewerOpenid) throw new Error('无法识别当前家庭成员')
      return wx.cloud.callFunction({ name: 'familyAccess', data: { action: 'context', familyId: wx.getStorageSync('myFamilyId') || '' } }).then(contextResponse => {
        const membership = contextResponse && contextResponse.result
        if (!membership || !membership.success) throw new Error((membership && membership.message) || '无法读取当前家庭')
        return { familyId: membership.familyId || '' }
      })
    }).then(membership => {
      if (!membership.familyId) throw new Error('请先加入家庭后查看家人动态')
      return this.loadMemberActivities(openid, nickName, reportOnly, postsOnly, membership.familyId)
    }).catch(error => {
      console.error('验证家庭动态范围失败：', error)
      this.setData({ loading: false, activities: [], emptyText: '加入家庭后才能查看家人动态。' })
    })
  },

  loadMemberActivities: function (openid, nickName, reportOnly, postsOnly, familyId) {
    wx.showLoading({ title: reportOnly ? '加载报备...' : (postsOnly ? '加载帖子...' : '加载动态...') })
    wx.cloud.callFunction({ name: 'familyContent', data: { action: 'getMemberActivities', openid, nickName, reportOnly, postsOnly } }).then(response => {
      const result = response && response.result
      if (!result || !result.success) throw new Error((result && result.message) || '家人动态读取失败')
      const reports = result.reports || []
      const posts = result.posts || []
      const reportTypeMap = { status: '状态', trip: '行程', mood: '心情' }
      const reportActivities = reports.map(item => Object.assign({}, item, {
        kind: 'report', typeText: reportTypeMap[item.type] || '报备', locationText: item.location || '',
        timeText: this.formatTime(item.createTime), sortTime: this.toTimestamp(item.createTime)
      }))
      const postActivities = posts.map(item => Object.assign({}, item, {
        kind: 'post', typeText: '帖子', locationText: item.locationName || '',
        timeText: this.formatTime(item.createTime), sortTime: this.toTimestamp(item.createTime)
      }))
      const activities = reportActivities.concat(postActivities).sort((a, b) => b.sortTime - a.sortTime)
      const refs = activities.map(item => ({ type: item.kind, id: item._id })).concat(openid ? [{ type: 'member', id: openid }] : [])
      return getFamilyMediaUrls(refs).then(urls => {
        const displayActivities = activities.map(item => Object.assign({}, item, { displayImages: toDisplayImages(item.images, urls) }))
        this.setData({ activities: displayActivities, avatarUrl: toDisplayImage(this.data.avatarUrl, urls) || '/images/icons/avatar.png', loading: false,
          summaryText: reportOnly ? `共 ${displayActivities.length} 条报备记录` : (postsOnly ? `共 ${displayActivities.length} 条家庭帖子` : `Ta 分享过 ${displayActivities.length} 条家庭动态`) })
        wx.hideLoading()
      })
    }).catch(err => {
      console.error('加载家人动态失败：', err)
      this.setData({ activities: [], loading: false })
      wx.hideLoading()
      wx.showToast({ title: err.message || '动态加载失败', icon: 'none' })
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
