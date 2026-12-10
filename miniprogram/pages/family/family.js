const db = wx.cloud.database()

Page({
  data: {
    members: [],
    myOpenid: '',
    myFamilyId: '', // 当前家庭ID
    inviteCode: '', // 生成或输入的邀请码
    showJoinPopup: false, // 控制输入邀请码弹窗
    inputCode: ''
  },

  onShow: function () {
    this.getOpenidAndLoad()
  },

  getOpenidAndLoad: function () {
    wx.showLoading({ title: '加载中...' })
    wx.cloud.callFunction({
      name: 'getUserOpenId'
    }).then(res => {
      const openid = res.result.openid
      this.setData({ myOpenid: openid })
      this.loadMyFamily(openid)
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
    })
  },

  // 查看自己是否已经在一个家庭里
  loadMyFamily: function(openid) {
    // 去 family_members 表里找自己
    db.collection('family_members').where({ openid: openid }).get().then(res => {
      if (res.data.length > 0) {
        // 已经加入了某个家庭
        const cachedFamilyId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
        const matchedMember = cachedFamilyId ? res.data.find(item => item.familyId === cachedFamilyId) : null
        const familyId = (matchedMember || res.data[0]).familyId
        wx.setStorageSync('myFamilyId', familyId)
        wx.setStorageSync('myFamilyOpenid', openid)
        this.setData({ myFamilyId: familyId, inviteCode: '' })
        this.loadInviteCode(familyId)
        this.loadMembers(familyId)
      } else {
        // 还没加入任何家庭
        wx.removeStorageSync('myFamilyId')
        wx.removeStorageSync('myFamilyOpenid')
        this.setData({ myFamilyId: '', inviteCode: '' })
        wx.hideLoading()
      }
    })
  },

  loadMembers: function (familyId) {
    // 只读取同一个家庭ID下的成员
    db.collection('family_members').where({ familyId: familyId }).get().then(res => {
      wx.hideLoading()
      this.setData({ members: res.data })
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
    })
  },

  // 每次重新进入家庭页都从云数据库读取邀请码，避免停留在“查看中…”
  loadInviteCode: function (familyId) {
    db.collection('families').where({ familyId: familyId }).get().then(res => {
      const family = res.data && res.data[0]
      this.setData({ inviteCode: family && family.inviteCode ? String(family.inviteCode) : '' })
    }).catch(err => {
      console.error('读取家庭邀请码失败：', err)
      this.setData({ inviteCode: '' })
    })
  },

  // 👇 新增：作为管理员，创建新家庭并生成邀请码
  createFamily: function () {
    const myName = wx.getStorageSync('myNickName')
    if (!myName) {
      wx.showToast({ title: '请先在“我的”设置称呼', icon: 'none' })
      return
    }

    wx.showLoading({ title: '创建家庭中...' })
    
    // 生成一个随机的 6 位邀请码
    const newInviteCode = Math.floor(100000 + Math.random() * 900000).toString()
    // 用时间戳作为唯一的家庭ID
    const newFamilyId = 'fam_' + Date.now()

    // 1. 存入 families 表
    db.collection('families').add({
      data: {
        familyId: newFamilyId,
        inviteCode: newInviteCode,
        creator: this.data.myOpenid,
        createTime: db.serverDate()
      }
    }).then(() => {
      // 2. 把自己作为第一个成员存入 family_members
      return db.collection('family_members').add({
        data: {
          familyId: newFamilyId,
          openid: this.data.myOpenid,
          name: myName,
          joinTime: db.serverDate()
        }
      })
    }).then(() => {
      wx.hideLoading()
      this.setData({ 
        myFamilyId: newFamilyId,
        inviteCode: newInviteCode 
      })
      wx.setStorageSync('myFamilyId', newFamilyId)
      wx.setStorageSync('myFamilyOpenid', this.data.myOpenid)
      this.loadMembers(newFamilyId)
      wx.showModal({
        title: '家庭创建成功',
        content: '把邀请码发给家人，他们输入后即可加入。',
        showCancel: false
      })
    }).catch(err => {
      wx.hideLoading()
      wx.showModal({ title: '创建失败', content: JSON.stringify(err), showCancel: false })
    })
  },

  // 👇 新增：作为家人，输入邀请码加入
  joinFamilyWithCode: function () {
    const code = this.data.inputCode.trim()
    const myName = wx.getStorageSync('myNickName') || '未命名家人'
    
    if (code.length !== 6) {
      wx.showToast({ title: '请输入6位邀请码', icon: 'none' })
      return
    }

    wx.showLoading({ title: '验证中...' })
    
    // 去 families 表里查这个邀请码存不存在
    db.collection('families').where({ inviteCode: code }).get().then(res => {
      if (res.data.length === 0) {
        wx.hideLoading()
        wx.showToast({ title: '邀请码错误', icon: 'none' })
        return
      }
      
      const targetFamilyId = res.data[0].familyId
      
      // 把自己存进 family_members
      return db.collection('family_members').add({
        data: {
          familyId: targetFamilyId,
          openid: this.data.myOpenid,
          name: myName,
          joinTime: db.serverDate()
        }
      }).then(() => {
        wx.hideLoading()
        this.setData({ 
          showJoinPopup: false, 
          inputCode: '', 
          myFamilyId: targetFamilyId 
        })
        wx.setStorageSync('myFamilyId', targetFamilyId)
        wx.setStorageSync('myFamilyOpenid', this.data.myOpenid)
        this.loadInviteCode(targetFamilyId)
        this.loadMembers(targetFamilyId)
        wx.showToast({ title: '加入成功', icon: 'success' })
      })
    }).catch(err => {
      wx.hideLoading()
      wx.showModal({ title: '加入失败', content: JSON.stringify(err), showCancel: false })
    })
  },

  // 打开弹窗
  openJoinPopup: function () {
    this.setData({ showJoinPopup: true })
  },

  // 关闭弹窗
  closeJoinPopup: function () {
    this.setData({ showJoinPopup: false, inputCode: '' })
  },

  // 绑定输入
  onCodeInput: function(e) {
    this.setData({ inputCode: e.detail.value })
  },

  // 催报备逻辑保持不变
  urgeMember: function (e) {
    const targetName = e.currentTarget.dataset.name
    wx.showModal({
      title: '催一催',
      content: `确定要提醒 ${targetName} 报备吗？`,
      success: (res) => {
        if (res.confirm) {
          wx.cloud.callFunction({
            name: 'urgeReport',
            data: { targetName: targetName }
          })
        }
      }
    })
  }
})
