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
    images: [] // 存放本地图片临时路径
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

  // 👇 新增：选择图片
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

  // 👇 新增：删除某张图片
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

    // 👇 核心逻辑：先把图片传到云存储，拿到网络链接，再发布文字
    let uploadTasks = []
    images.forEach((tempPath, index) => {
      const cloudPath = `report_images/${Date.now()}-${index}.png`
      const uploadTask = wx.cloud.uploadFile({
        cloudPath: cloudPath,
        filePath: tempPath
      })
      uploadTasks.push(uploadTask)
    })

    // 等待所有图片都上传完
    Promise.all(uploadTasks)
      .then(resList => {
        // 提取云存储中的图片 fileID
        const fileIDs = resList.map(res => res.fileID)
        
        // 写入数据库
        return db.collection('reports').add({
          data: {
            type: selectedType,
            content: content.trim(),
            nickName: nickName.trim(),
            images: fileIDs, // 把图片ID存进数据库
            createTime: db.serverDate()
          }
        })
      })
      .then(() => {
        wx.hideLoading()
        wx.setStorageSync('myNickName', nickName.trim())
        wx.showToast({ title: '已发布', icon: 'success' })
        
        // 清空输入框和图片
        this.setData({ content: '', images: [] })
        
        setTimeout(() => {
          wx.switchTab({ url: '/pages/index/index' })
        }, 800)
      })
      .catch(err => {
        wx.hideLoading()
        console.error('发布失败', err)
        wx.showModal({ title: '发布失败', content: JSON.stringify(err), showCancel: false })
      })
  }
})