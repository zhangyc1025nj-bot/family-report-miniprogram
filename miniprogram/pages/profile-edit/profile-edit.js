Page({
  data: { nickName: '', avatarUrl: '/images/icons/avatar.png', saving: false },

  onShow: function () {
    this.setData({
      nickName: wx.getStorageSync('myNickName') || '',
      avatarUrl: wx.getStorageSync('myAvatarUrl') || '/images/icons/avatar.png'
    })
  },

  onNameInput: function (e) { this.setData({ nickName: e.detail.value || '' }) },

  onAvatarError: function () { this.setData({ avatarUrl: '/images/icons/avatar.png' }) },

  chooseAvatar: function () {
    wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], sizeType: ['compressed'],
      success: res => {
        const file = res.tempFiles && res.tempFiles[0]
        if (!file || !file.tempFilePath) return
        wx.showLoading({ title: '上传头像…' })
        const cloudPath = `avatars/${Date.now()}_${Math.floor(Math.random() * 100000)}.jpg`
        wx.cloud.uploadFile({ cloudPath, filePath: file.tempFilePath }).then(upload => {
          this.setData({ avatarUrl: upload.fileID })
          wx.hideLoading()
          wx.showToast({ title: '头像已上传，请保存资料', icon: 'none' })
        }).catch(err => {
          wx.hideLoading()
          console.error('头像上传失败：', err)
          wx.showToast({ title: '头像上传失败，请重试', icon: 'none' })
        })
      },
      fail: err => { if (err && err.errMsg && err.errMsg.indexOf('cancel') < 0) wx.showToast({ title: '无法选择头像', icon: 'none' }) }
    })
  },

  saveProfile: function () {
    if (this.data.saving) return
    const nickName = String(this.data.nickName || '').trim()
    if (!nickName) { wx.showToast({ title: '请填写昵称', icon: 'none' }); return }
    this.setData({ saving: true })
    wx.cloud.callFunction({ name: 'familyAccess', data: {
      action: 'updateProfile',
      nickName,
      avatarUrl: this.data.avatarUrl || '/images/icons/avatar.png'
    } }).then(response => {
      const result = response.result || {}
      if (!result.success) throw new Error(result.message || '保存个人资料失败')
      return result
    }).then(profile => {
      wx.setStorageSync('myNickName', profile.nickName)
      wx.setStorageSync('myAvatarUrl', profile.avatarUrl)
      this.setData({ saving: false })
      wx.showToast({ title: '资料已保存', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 500)
    }).catch(err => {
      this.setData({ saving: false })
      console.error('保存个人资料失败：', err)
      wx.showModal({ title: '保存失败', content: '请检查网络后重试。', showCancel: false })
    })
  }
})
