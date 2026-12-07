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

  // 👇 每次切到这个页面都会触发，在这里检查有没有要修改的数据
  onShow: function () {
    const editData = wx.getStorageSync('edit_report_temp')
    if (editData && editData.id) {
      // 说明是从详情页点“修改”跳过来的
      this.setData({
        editId: editData.id,
        content: editData.content || '',
        selectedType: editData.type || 'status',
        locationName: editData.location || '',
        latitude: editData.latitude || 0,
        longitude: editData.longitude || 0
      })
      wx.setNavigationBarTitle({ title: '修改报备' })
      
      // 读完立刻清除缓存，防止下次进来还是修改状态
      wx.removeStorageSync('edit_report_temp')
    } else {
      // 正常发布状态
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
            // 因为发布页是 TabBar，修改完不能直接退，得先切回首页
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