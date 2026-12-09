const db = wx.cloud.database()

Page({
  data: {
    types: [
      { value: 'status', label: '状态', icon: '🟢' },
      { value: 'trip', label: '行程', icon: '✈️' },
      { value: 'mood', label: '心情', icon: '😊' }
    ],
    selectedType: 'status',
    content: '',
    nickName: '',
    images: [],
    locationName: '',
    latitude: 0,
    longitude: 0,
    editId: ''
  },

  onLoad: function () {
    const savedName = wx.getStorageSync('myNickName')
    const editData = wx.getStorageSync('edit_report_temp')

    if (savedName) {
      this.setData({ nickName: savedName })
    }

    if (editData && editData.id) {
      this.setData({
        editId: editData.id,
        content: editData.content || '',
        selectedType: editData.type || 'status',
        locationName: editData.location || '',
        latitude: editData.latitude || 0,
        longitude: editData.longitude || 0,
        images: editData.images || []
      })
      wx.setNavigationBarTitle({ title: '修改报备' })
      wx.removeStorageSync('edit_report_temp')
    } else {
      wx.setNavigationBarTitle({ title: '发布报备' })
    }
  },

  onNicknameInput: function (e) {
    this.setData({ nickName: e.detail.value })
  },

  selectType: function (e) {
    this.setData({ selectedType: e.currentTarget.dataset.type })
  },

  onInput: function (e) {
    this.setData({ content: e.detail.value })
  },

  quickReport: function (e) {
    const text = e.currentTarget.dataset.text
    this.setData({ content: text })
    wx.vibrateShort()
  },

  insertAt: function (e) {
    const name = e.currentTarget.dataset.name
    let currentContent = this.data.content || ''

    if (currentContent && !currentContent.endsWith(' ')) {
      currentContent += ' '
    }

    const newContent = currentContent + '@' + name + ' '

    this.setData({
      content: newContent,
      cursor: newContent.length
    })

    wx.vibrateShort()
  },

  chooseLocation: function () {
    wx.chooseLocation({
      success: (res) => {
        const locationName = res.name || res.address || '已选择位置'

        this.setData({
          locationName: locationName,
          latitude: res.latitude || 0,
          longitude: res.longitude || 0
        })
      },
      fail: (err) => {
        // 用户主动取消时不弹错误提示
        if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) {
          return
        }

        wx.showModal({
          title: '无法选择位置',
          content: '请检查微信的位置权限：在手机设置中允许微信访问位置信息，然后重新进入小程序再试。',
          showCancel: false
        })
      }
    })
  },

  clearLocation: function () {
    this.setData({
      locationName: '',
      latitude: 0,
      longitude: 0
    })
  },

  chooseImage: function () {
    const remaining = 3 - this.data.images.length

    if (remaining <= 0) {
      wx.showToast({ title: '最多添加3张图片', icon: 'none' })
      return
    }

    wx.chooseMedia({
      count: remaining,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFiles = (res.tempFiles || []).map(item => item.tempFilePath)
        this.setData({
          images: (this.data.images || []).concat(tempFiles)
        })
      },
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) {
          return
        }
        wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
      }
    })
  },

  deleteImage: function (e) {
    const index = Number(e.currentTarget.dataset.index)
    const images = (this.data.images || []).slice()
    images.splice(index, 1)
    this.setData({ images: images })
  },

  previewImage: function (e) {
    const current = e.currentTarget.dataset.current
    const urls = e.currentTarget.dataset.urls
    wx.previewImage({ current: current, urls: urls })
  },

  submit: function () {
    const {
      selectedType,
      content,
      nickName,
      images,
      locationName,
      latitude,
      longitude,
      editId
    } = this.data

    if (!content || !content.trim()) {
      wx.showToast({ title: '写点什么吧', icon: 'none' })
      return
    }

    if (!nickName || !nickName.trim()) {
      wx.showToast({ title: '填一下你是谁吧', icon: 'none' })
      return
    }

    wx.showLoading({ title: editId ? '保存中...' : '发布中...' })

    const uploadTasks = (images || []).map((tempPath, index) => {
      // 已有云文件 ID 无需重复上传
      if (typeof tempPath === 'string' && tempPath.indexOf('cloud://') === 0) {
        return Promise.resolve({ fileID: tempPath })
      }

      const cloudPath = `report_images/${Date.now()}-${index}.png`
      return wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempPath
      })
    })

    Promise.all(uploadTasks)
      .then((resList) => {
        const fileIDs = resList.map(res => res.fileID)

        const dataToSave = {
          type: selectedType,
          content: content.trim(),
          nickName: nickName.trim(),
          location: locationName || '',
          latitude: latitude || 0,
          longitude: longitude || 0,
          images: fileIDs
        }

        if (editId) {
          return db.collection('reports').doc(editId).update({
            data: dataToSave
          })
        }

        dataToSave.likes = 0
        dataToSave.createTime = db.serverDate()
        return db.collection('reports').add({ data: dataToSave })
      })
      .then(() => {
        wx.hideLoading()
        wx.setStorageSync('myNickName', nickName.trim())
        wx.showToast({
          title: editId ? '修改成功' : '已发布',
          icon: 'success'
        })

        this.setData({
          content: '',
          images: [],
          locationName: '',
          latitude: 0,
          longitude: 0
        })

        setTimeout(() => {
          wx.switchTab({ url: '/pages/index/index' })
        }, 800)
      })
      .catch((err) => {
        wx.hideLoading()
        wx.showModal({
          title: '操作失败',
          content: (err && err.errMsg) || '请检查网络或云开发配置后重试。',
          showCancel: false
        })
      })
  }
})