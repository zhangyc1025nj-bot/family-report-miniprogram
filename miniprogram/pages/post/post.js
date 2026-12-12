const db = wx.cloud.database()
const { resolveFamilyMembership } = require('../../utils/family')

Page({
  data: {
    title: '',
    content: '',
    images: [],
    locationName: '',
    latitude: 0,
    longitude: 0,
    submitting: false,
    familyId: ''
  },

  onShow: function () {
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openRes => {
      const openid = openRes.result && openRes.result.openid
      if (!openid) throw new Error('无法识别当前微信用户')
      const cachedId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
      return resolveFamilyMembership(db, openid, cachedId).then(membership => {
        const familyId = membership.familyId || ''
        this.setData({ familyId })
      })
    }).catch(err => {
      console.error('读取家庭信息失败：', err)
      this.setData({ familyId: '' })
    })
  },

  onTitleInput: function (e) {
    this.setData({ title: e.detail.value })
  },

  onContentInput: function (e) {
    this.setData({ content: e.detail.value })
  },

  chooseLocation: function () {
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          locationName: res.name || res.address || '已选择位置',
          latitude: res.latitude,
          longitude: res.longitude
        })
      },
      fail: (err) => {
        if (!err.errMsg || err.errMsg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择位置失败，请检查微信定位权限', icon: 'none' })
        }
      }
    })
  },

  clearLocation: function () {
    this.setData({ locationName: '', latitude: 0, longitude: 0 })
  },

  chooseImages: function () {
    wx.chooseMedia({
      count: 9 - this.data.images.length,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const paths = (res.tempFiles || []).map(file => file.tempFilePath)
        this.setData({ images: this.data.images.concat(paths).slice(0, 9) })
      },
      fail: (err) => {
        if (!err.errMsg || err.errMsg.indexOf('cancel') === -1) {
          wx.showToast({ title: '选择照片失败', icon: 'none' })
        }
      }
    })
  },

  removeImage: function (e) {
    const images = this.data.images.slice()
    images.splice(Number(e.currentTarget.dataset.index), 1)
    this.setData({ images })
  },

  previewImage: function (e) {
    wx.previewImage({ current: e.currentTarget.dataset.current, urls: this.data.images })
  },

  submitPost: function () {
    const title = (this.data.title || '').trim()
    const content = (this.data.content || '').trim()
    const nickName = (wx.getStorageSync('myNickName') || '').trim()

    if (!title) {
      wx.showToast({ title: '请填写帖子标题', icon: 'none' })
      return
    }
    if (!content) {
      wx.showToast({ title: '请详细写下这件事', icon: 'none' })
      return
    }
    if (!nickName) {
      wx.showToast({ title: '请先在“我的”设置称呼', icon: 'none' })
      return
    }
    if (!this.data.familyId) {
      wx.showToast({ title: '请先加入家庭，再发布家庭分享', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    wx.showLoading({ title: '发布中...' })

    const uploadTasks = this.data.images.map((path, index) => {
      const cloudPath = `post_images/${Date.now()}-${index}.jpg`
      return wx.cloud.uploadFile({ cloudPath, filePath: path }).then(res => res.fileID)
    })

    Promise.all(uploadTasks)
      .then(imageFileIDs => wx.cloud.callFunction({ name: 'familyContent', data: {
        action: 'createPost',
        title,
        content,
        nickName,
        images: imageFileIDs,
        locationName: this.data.locationName,
        latitude: this.data.latitude,
        longitude: this.data.longitude
      } }).then(response => {
        const result = response && response.result
        if (!result || !result.success) throw new Error((result && result.message) || '分享发布失败')
        return result
      }))
      .then(() => {
        wx.hideLoading()
        wx.setStorageSync('myNickName', nickName)
        wx.showToast({ title: '帖子已发布', icon: 'success' })
        setTimeout(() => wx.switchTab({ url: '/pages/index/index' }), 600)
      })
      .catch(err => {
        wx.hideLoading()
        this.setData({ submitting: false })
        console.error('发布帖子失败：', err)
        wx.showModal({ title: '发布失败', content: err.message || err.errMsg || '请检查网络和云开发配置。', showCancel: false })
      })
  }
})
