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
    if (savedName) {
      this.setData({ nickName: savedName })
    }
  },

  onShow: function () {
    const editData = wx.getStorageSync('edit_report_temp')
    if (editData && editData.id) {
      this.setData({
        editId: editData.id,
        content: editData.content || '',
        selectedType: editData.type || 'status',
        locationName: editData.location || '',
        latitude: editData.latitude || 0,
        longitude: editData.longitude || 0
      })
      wx.setNavigationBarTitle({ title: '修改报备' })
      wx.removeStorageSync('edit_report_temp')
    } else {
      this.setData({ 
        editId: '', 
        content: '', 
        selectedType: 'status', 
        locationName: '', 
        latitude: 0, 
        longitude: 0,
        images: []
      })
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

  // 👇 修复：强制刷新 textarea 并移动光标
  insertAt: function (e) {
    const name = e.currentTarget.dataset.name
    let currentContent = this.data.content
    
    // 如果原本有字且结尾没有空格，就先加个空格
    if (currentContent && !currentContent.endsWith(' ')) {
      currentContent += ' '
    }
    
    const newContent = currentContent + '@' + name + ' '
    
    // 核心黑科技：先把内容置空，然后在下一个事件循环里塞入新内容，强制 textarea 刷新
    this.setData({ content: '' }, () => {
      this.setData({ 
        content: newContent,
        cursor: newContent.length // 让光标跳到最后
      })
    })
    
    wx.vibrateShort()
  },

  chooseLocation: function () {
    wx.chooseLocation({
      success: (res) => {
        this.setData({ 
          locationName: res.name || res.address,
          latitude: res.latitude,
          longitude: res.longitude
        })
      }
    })
  },

  clearLocation: function () {
    this.setData({ locationName: '', latitude: 0, longitude: 0 })
  },

  chooseImage: function () {
    wx.chooseMedia({
      count: 3 - this.data.images.length,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFiles = res.tempFiles.map(item => item.tempFilePath)
        this.setData({ images: this.data.images.concat(tempFiles) })
      }
    })
  },

  deleteImage: function (e) {
    const index = e.currentTarget.dataset.index
    const images = this.data.images
    images.splice(index, 1)
    this.setData({ images })
  },

  previewImage: function (e) {
    const current = e.currentTarget.dataset.current
    const urls = e.currentTarget.dataset.urls
    wx.previewImage({ current, urls })
  },

  submit: function () {
    const { selectedType, content, nickName, images, locationName, latitude, longitude, editId } = this.data

    if (!content.trim()) {
      wx.showToast({ title: '写点什么吧', icon: 'none' })
      return
    }
    if (!nickName.trim()) {
      wx.showToast({ title: '填一下你是谁吧', icon: 'none' })
      return
    }

    wx.showLoading({ title: editId ? '保存中...' : '发布中...' })

    let uploadTasks = []
    images.forEach((tempPath, index) => {
      const cloudPath = `report_images/${Date.now()}-${index}.png`
      uploadTasks.push(wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempPath
      }))
    })

    Promise.all(uploadTasks)
      .then(resList => {
        const fileIDs = resList.map(res => res.fileID)
        
        const dataToSave = {
          type: selectedType,
          content: content.trim(),
          nickName: nickName.trim(),
          location: locationName,
          latitude: latitude,
          longitude: longitude
        }

        if (fileIDs.length > 0) {
          dataToSave.images = fileIDs
        }

        if (editId) {
          return db.collection('reports').doc(editId).update({
            data: dataToSave
          })
        } else {
          dataToSave.likes = 0
          dataToSave.createTime = db.serverDate()
          return db.collection('reports').add({ data: dataToSave })
        }
      })
      .then(() => {
        wx.hideLoading()
        wx.setStorageSync('myNickName', nickName.trim())
        wx.showToast({ title: editId ? '修改成功' : '已发布', icon: 'success' })
        this.setData({ content: '', images: [], locationName: '', latitude: 0, longitude: 0 })
        setTimeout(() => {
          if (editId) {
            wx.switchTab({ url: '/pages/index/index' })
          } else {
            wx.switchTab({ url: '/pages/index/index' })
          }
        }, 800)
      })
      .catch(err => {
        wx.hideLoading()
        wx.showModal({ title: '操作失败', content: JSON.stringify(err), showCancel: false })
      })
  }
})