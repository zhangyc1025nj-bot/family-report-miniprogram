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
    editId: '',
    submitting: false
  },

  onLoad: function () {
    const savedName = wx.getStorageSync('myNickName')
    if (savedName) this.setData({ nickName: savedName })
  },

  // 从地图或相册返回时也会触发 onShow。
  // 普通发布状态下不要清空表单。
  onShow: function () {
    const editData = wx.getStorageSync('edit_report_temp')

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
    }
  },

  onNicknameInput: function (e) {
    this.setData({ nickName: e.detail.value })
  },

  selectType: function (e) {
    this.setData({ selectedType: e.currentTarget.dataset.type })
  },

  goToPost: function () {
    wx.navigateTo({ url: '/pages/post/post' })
  },

  onInput: function (e) {
    this.setData({ content: e.detail.value })
  },

  // 输入框失焦时同步一次，避免点地图或图片时漏掉最后输入的文字。
  onTextareaBlur: function (e) {
    this.setData({ content: e.detail.value || '' })
  },

  quickReport: function (e) {
    this.setData({ content: e.currentTarget.dataset.text || '' })
    wx.vibrateShort()
  },

  insertAt: function (e) {
    const name = e.currentTarget.dataset.name
    let content = this.data.content || ''

    if (content && !content.endsWith(' ')) {
      content += ' '
    }

    content += '@' + name + ' '
    this.setData({ content: content, cursor: content.length })
    wx.vibrateShort()
  },

  chooseLocation: function () {
    wx.chooseLocation({
      success: (res) => {
        this.setData({
          locationName: res.name || res.address || '已选择位置',
          latitude: res.latitude || 0,
          longitude: res.longitude || 0
        })
      },
      fail: (err) => {
        // 用户主动取消时不显示错误。
        if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) {
          return
        }

        console.error('选择位置失败：', err)
        wx.showModal({
          title: '无法打开地图',
          content: (err && err.errMsg) || '请检查微信的位置权限和小程序隐私设置。',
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
        const files = (res.tempFiles || []).map(item => item.tempFilePath)
        this.setData({
          images: (this.data.images || []).concat(files)
        })
      },
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) {
          return
        }

        console.error('选择图片失败：', err)
        wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
      }
    })
  },

  deleteImage: function (e) {
    const images = (this.data.images || []).slice()
    images.splice(Number(e.currentTarget.dataset.index), 1)
    this.setData({ images: images })
  },

  previewImage: function (e) {
    wx.previewImage({
      current: e.currentTarget.dataset.current,
      urls: e.currentTarget.dataset.urls || this.data.images
    })
  },

  submit: function () {
    if (this.data.submitting) return

    const selectedType = this.data.selectedType
    const content = (this.data.content || '').trim()
    const nickName = (this.data.nickName || '').trim()
    const images = this.data.images || []
    const locationName = this.data.locationName || ''
    const latitude = this.data.latitude || 0
    const longitude = this.data.longitude || 0
    const editId = this.data.editId

    if (!content) {
      wx.showToast({ title: '写点什么吧', icon: 'none' })
      return
    }

    if (!nickName) {
      wx.showToast({ title: '填一下你是谁吧', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    wx.showLoading({ title: editId ? '保存中...' : '发布中...' })

    const uploadTasks = images.map((path, index) => {
      // 已经上传过的云文件不重复上传。
      if (typeof path === 'string' && path.indexOf('cloud://') === 0) {
        return Promise.resolve(path)
      }

      const cloudPath = `report_images/${Date.now()}-${index}.png`
      return wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: path
      }).then(res => res.fileID)
    })

    Promise.all(uploadTasks)
      .then(fileIDs => {
        const dataToSave = {
          type: selectedType,
          content: content,
          nickName: nickName,
          location: locationName,
          latitude: latitude,
          longitude: longitude,
          images: fileIDs
        }

        if (editId) {
          return db.collection('reports').doc(editId).update({
            data: dataToSave
          })
        }

        dataToSave.likes = 0
        dataToSave.createTime = db.serverDate()

        return db.collection('reports').add({
          data: dataToSave
        })
      })
      .then(() => {
        wx.hideLoading()
        wx.setStorageSync('myNickName', nickName)

        this.setData({
          content: '',
          images: [],
          locationName: '',
          latitude: 0,
          longitude: 0,
          editId: '',
          selectedType: 'status',
          submitting: false
        })

        wx.showToast({
          title: editId ? '修改成功' : '已发布',
          icon: 'success'
        })

        setTimeout(() => {
          wx.switchTab({ url: '/pages/index/index' })
        }, 700)
      })
      .catch(err => {
        wx.hideLoading()
        this.setData({ submitting: false })
        console.error('报备保存失败：', err)

        wx.showModal({
          title: '操作失败',
          content: (err && err.errMsg) || '请检查网络和云开发配置。',
          showCancel: false
        })
      })
  }
})