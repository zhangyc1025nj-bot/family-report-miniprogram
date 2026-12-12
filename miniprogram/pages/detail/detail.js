const db = wx.cloud.database()
const { createLikeNotice } = require('../../utils/interaction')
const { getFamilyMediaUrls, toDisplayImages, toDisplayImage } = require('../../utils/family-media')
const { resolveFamilyMembership } = require('../../utils/family')

Page({
  data: {
    reportId: '',
    familyId: '',
    openid: '',
    report: {},
    comments: [],
    commentContent: '',
    commentImageTemp: '', // 留言临时图片路径
    nickName: '家人'
  },

  onLoad: function (options) {
    if (!options.id) return
    this.setData({ reportId: options.id })
    
    const savedName = wx.getStorageSync('myNickName')
    if (savedName) this.setData({ nickName: savedName })

    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openRes => {
      const openid = openRes.result && openRes.result.openid
      if (!openid) throw new Error('无法识别当前用户')
      const cachedId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
      return resolveFamilyMembership(db, openid, cachedId).then(membership => {
        if (!membership.familyId) throw new Error('请先加入家庭后查看报备')
        this.setData({ openid, familyId: membership.familyId })
        return Promise.all([this.loadReport(options.id), this.loadComments(options.id)])
      })
    }).catch(error => {
      console.error('初始化报备详情失败：', error)
      wx.showToast({ title: error.message || '报备加载失败', icon: 'none' })
    })
  },

  onShow: function() {
    if (this.data.reportId) {
      if (this.data.familyId) this.loadReport(this.data.reportId)
    }
  },

  loadReport: function (id) {
    const likedIds = wx.getStorageSync('likedReports') || []
    if (!this.data.familyId) return Promise.resolve()
    return wx.cloud.callFunction({ name: 'familyContent', data: { action: 'getContentItem', kind: 'report', id } }).then(response => {
      const result = response && response.result
      if (!result || !result.success || !result.item) throw new Error((result && result.message) || '报备不存在或不属于当前家庭')
      const record = result.item
      const typeMap = { status: '状态', trip: '行程', mood: '心情' }
      const report = record
      return getFamilyMediaUrls([{ type: 'report', id }]).then(urls => this.setData({
        report: {
          ...report,
          typeText: typeMap[report.type] || '报备',
          timeText: this.formatTime(report.createTime),
          isLiked: likedIds.includes(id),
          displayImages: toDisplayImages(report.images, urls)
        }
      }))
    })
  },

  loadComments: function (reportId) {
    if (!this.data.familyId) return Promise.resolve()
    return wx.cloud.callFunction({ name: 'familyContent', data: { action: 'getContentComments', kind: 'report', id: reportId } })
      .then(response => {
        const result = response && response.result
        if (!result || !result.success) throw new Error((result && result.message) || '留言读取失败')
        const source = result.items || []
        return getFamilyMediaUrls(source.map(item => ({ type: 'comment', id: item._id }))).then(urls => {
          const list = source.map(item => ({
            ...item,
            timeText: this.formatTime(item.createTime),
            displayImage: toDisplayImage(item.image, urls)
          }))
          this.setData({ comments: list })
        })
      })
  },

    onCommentInput: function (e) {
    this.setData({ commentContent: e.detail.value })
  },

  // 👇 新增：选择留言图片
  chooseCommentImage: function () {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        this.setData({ commentImageTemp: res.tempFiles[0].tempFilePath })
      }
    })
  },

  // 👇 修改：发送留言（包含图片上传）
  submitComment: function () {
    const { commentContent, nickName, reportId, commentImageTemp } = this.data
    if (!commentContent.trim() && !commentImageTemp) {
      wx.showToast({ title: '写点什么或选张图吧', icon: 'none' })
      return
    }

    wx.showLoading({ title: '发送中...' })

    // 先判断有没有选图片
    let uploadTask = Promise.resolve({ fileID: '' })
    if (commentImageTemp) {
      const cloudPath = `comment_images/${Date.now()}-${Math.floor(Math.random()*1000)}.png`
      uploadTask = wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: commentImageTemp
      })
    }

    uploadTask.then(res => {
      const imageID = res.fileID || ''
      
      return wx.cloud.callFunction({ name: 'familyContent', data: {
        action: 'createComment', targetType: 'report', targetId: reportId,
        content: commentContent.trim(), image: imageID, nickName
      } }).then(response => {
        const result = response && response.result
        if (!result || !result.success) throw new Error((result && result.message) || '留言发送失败')
        return result
      })
    }).then(() => {
      wx.hideLoading()
      this.setData({ commentContent: '', commentImageTemp: '' })
      this.loadComments(reportId)
    }).catch(err => {
      wx.hideLoading()
      wx.showToast({ title: '发送失败', icon: 'none' })
    })
  },

  deleteComment: function (e) {
    const commentId = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除留言',
      content: '确定要删除这条留言吗？',
      confirmColor: '#FF4757',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...' })
          wx.cloud.callFunction({ name: 'familyContent', data: { action: 'deleteComment', id: commentId } }).then(response => {
            const result = response && response.result
            if (!result || !result.success) throw new Error((result && result.message) || '删除失败')
            wx.hideLoading()
            wx.showToast({ title: '已删除', icon: 'success' })
            this.loadComments(this.data.reportId)
          }).catch(err => {
            wx.hideLoading()
            wx.showModal({ title: '删除失败', content: '只能删除自己发的留言哦', showCancel: false })
          })
        }
      }
    })
  },

  // 👇 新增：点击查看留言大图
  previewCommentImage: function (e) {
    const url = e.currentTarget.dataset.url
    if (url) wx.previewImage({ urls: [url] })
  },

  toggleLike: function () {
    const { report, reportId } = this.data
    const newIsLiked = !report.isLiked
    const newLikes = newIsLiked ? (report.likes || 0) + 1 : Math.max(0, (report.likes || 0) - 1)

    this.setData({
      'report.isLiked': newIsLiked,
      'report.likes': newLikes
    })

    let likedIds = wx.getStorageSync('likedReports') || []
    if (newIsLiked) {
      likedIds.push(reportId)
    } else {
      likedIds = likedIds.filter(item => item !== reportId)
    }
    wx.setStorageSync('likedReports', likedIds)

    wx.cloud.callFunction({ name: 'familyInteractions', data: {
      action: 'changeLike', targetType: 'report', targetId: reportId, delta: newIsLiked ? 1 : -1
    } }).then(response => {
      if (!response.result || !response.result.success) throw new Error((response.result && response.result.message) || '点赞更新失败')
      this.setData({ 'report.likes': response.result.likes })
      if (newIsLiked) createLikeNotice('report', reportId, report._openid)
    }).catch(err => {
      console.error('更新报备点赞失败：', err)
      this.setData({ 'report.isLiked': !newIsLiked, 'report.likes': report.likes || 0 })
      const currentIds = wx.getStorageSync('likedReports') || []
      wx.setStorageSync('likedReports', newIsLiked
        ? currentIds.filter(item => item !== reportId)
        : currentIds.concat(reportId))
      wx.showToast({ title: '点赞没有保存成功，请重试', icon: 'none' })
    })
  },

  goToEdit: function () {
    const { report } = this.data
    wx.setStorageSync('edit_report_temp', {
      id: this.data.reportId,
      content: report.content,
      type: report.type,
      location: report.location,
      latitude: report.latitude,
      longitude: report.longitude,
      images: report.images,
      mentions: report.mentions || []
    })
    wx.switchTab({ url: '/pages/publish/publish' })
  },

  openLocation: function () {
    const { report } = this.data
    if (!report.latitude || !report.longitude) {
      wx.showToast({ title: '该地点无坐标数据', icon: 'none' })
      return
    }
    wx.openLocation({
      latitude: Number(report.latitude),
      longitude: Number(report.longitude),
      name: report.location,
      scale: 18
    })
  },

  deleteReport: function () {
    wx.showModal({
      title: '⚠️ 危险操作',
      content: '删除后将无法恢复，确定要删除这条报备吗？',
      confirmColor: '#FF4757',
      success: (res) => {
        if (res.confirm) {
          wx.showLoading({ title: '删除中...' })
          wx.cloud.callFunction({ name: 'familyContent', data: { action: 'deleteReport', id: this.data.reportId } }).then(response => {
            const result = response && response.result
            if (!result || !result.success) throw new Error((result && result.message) || '删除失败')
            wx.hideLoading()
            wx.showToast({ title: '已删除', icon: 'success' })
            setTimeout(() => {
              wx.navigateBack()
            }, 800)
          }).catch(err => {
            wx.hideLoading()
            wx.showModal({ title: '删除失败', content: err.message || '只能删除自己发的报备哦', showCancel: false })
          })
        }
      }
    })
  },

  previewImage: function (e) {
    const current = e.currentTarget.dataset.current
    const urls = e.currentTarget.dataset.urls
    wx.previewImage({ current, urls })
  },

  formatTime: function (date) {
    if (!date) return ''
    const d = new Date(date)
    const now = new Date()
    const diff = Math.floor((now - d) / 1000)
    if (diff < 60) return '刚刚'
    if (diff < 3600) return Math.floor(diff / 60) + '分钟前'
    if (diff < 86400) return Math.floor(diff / 3600) + '小时前'
    return `${d.getMonth()+1}月${d.getDate()}日`
  }
})