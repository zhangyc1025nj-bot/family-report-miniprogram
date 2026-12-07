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
    images: []
  },

  onLoad: function () {
    const savedName = wx.getStorageSync('myNickName')
    if (savedName) {
      this.setData({ nickName: savedName })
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

  chooseImage: function () {
    wx.chooseMedia({
      count: 3 - this.data.images.length,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: (res) => {
        const tempFiles = res.tempFiles.map(item => item.tempFilePath)
        this.setData({
          images: this.data.images.concat(tempFiles)
        })
      }
    })
  },

  deleteImage: function (e) {
    const index = e.currentTarget.dataset.index
    const images = this.data.images
    images.splice(index, 1)
    this.setData({ images })
  },

  submit: function () {
    const { selectedType, content, nickName, images } = this.data

    if (!content.trim()) {
      wx.showToast({ title: '写点什么吧', icon: 'none' })
      return
    }
    if (!nickName.trim()) {
      wx.showToast({ title: '填一下你是谁吧', icon: 'none' })
      return
    }

    wx.showLoading({ title: '发布中...' })

    let uploadTasks = []
    images.forEach((tempPath, index) => {
      const cloudPath = `report_images/${Date.now()}-${index}.png`
      const uploadTask = wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempPath
      })
      uploadTasks.push(uploadTask)
    })

    Promise.all(uploadTasks)
      .then(resList => {
        const fileIDs = resList.map(res => res.fileID)
        
        return db.collection('reports').add({
          data: {
            type: selectedType,
            content: content.trim(),
            nickName: nickName.trim(),
            images: fileIDs,
            likes: 0, // 👈 新增：点赞初始值为0
            createTime: db.serverDate()
          }
        })
      })
      .then(() => {
        wx.hideLoading()
        wx.setStorageSync('myNickName', nickName.trim())
        wx.showToast({ title: '已发布', icon: 'success' })
        this.setData({ content: '', images: [] })
        setTimeout(() => {
          wx.switchTab({ url: '/pages/index/index' })
        }, 800)
      })
      .catch(err => {
        wx.hideLoading()
        wx.showModal({ title: '发布失败', content: JSON.stringify(err), showCancel: false })
      })
  }
})