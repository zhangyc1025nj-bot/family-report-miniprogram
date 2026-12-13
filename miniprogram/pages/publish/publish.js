const db = wx.cloud.database()
const { getFamilyMediaUrls, toDisplayImage } = require('../../utils/family-media')
const { resolveFamilyMembership } = require('../../utils/family')
const { syncTabBar } = require('../../utils/tab-bar')

Page({
  data: {
    types: [
      { value: 'status', label: '状态' },
      { value: 'trip', label: '行程' },
      { value: 'mood', label: '心情' }
    ],
    selectedType: 'status',
    content: '',
    cursor: -1,
    images: [],
    locationName: '',
    latitude: 0,
    longitude: 0,
    showMentionPicker: false,
    mentionQuery: '',
    mentionMembers: [],
    filteredMentionMembers: [],
    mentionRanges: [],
    mentionMembersLoading: false,
    editId: '',
    familyId: '',
    submitting: false
  },

  // 注意：从地图或相册返回也会触发 onShow。
  // 这里只恢复编辑数据，不能在普通情况下清空表单。
  onShow: function () {
    syncTabBar(this)
    this.loadMentionMembers()
    const editData = wx.getStorageSync('edit_report_temp')
    if (editData && editData.id) {
      this.setData({
        editId: editData.id,
        content: editData.content || '',
        selectedType: editData.type || 'status',
        locationName: editData.location || '',
        latitude: editData.latitude || 0,
        longitude: editData.longitude || 0,
        images: editData.images || [],
        mentionRanges: editData.mentions || []
      })
      wx.setNavigationBarTitle({ title: '修改报备' })
      wx.removeStorageSync('edit_report_temp')
    }
  },

  selectType: function (e) {
    this.setData({ selectedType: e.currentTarget.dataset.type })
  },

  goToPost: function () {
    wx.navigateTo({ url: '/pages/post/post' })
  },

  loadMentionMembers: function () {
    if (this.data.mentionMembersLoading) return
    this.setData({ mentionMembersLoading: true })
    wx.cloud.callFunction({ name: 'getUserOpenId' }).then(openidRes => {
      const openid = openidRes.result && openidRes.result.openid
      if (!openid) throw new Error('没有获取到当前用户')
      const cachedFamilyId = wx.getStorageSync('myFamilyOpenid') === openid ? wx.getStorageSync('myFamilyId') : ''
      return resolveFamilyMembership(db, openid, cachedFamilyId).then(membership => {
        const familyId = membership.familyId || ''
        if (!familyId) return { openid, familyId: '', members: [] }
        wx.setStorageSync('myFamilyId', familyId)
        wx.setStorageSync('myFamilyOpenid', openid)
        return Promise.resolve(membership.members || []).then(rows => {
          return getFamilyMediaUrls(rows.filter(member => member.openid).map(member => ({ type: 'member', id: member.openid }))).then(urls => ({
          openid,
          familyId,
          members: rows.map(member => ({
            openid: member.openid,
            nickName: member.openid === openid ? (wx.getStorageSync('myNickName') || member.name || '我') : (member.name || member.nickName || '家人'),
            avatarUrl: toDisplayImage(member.avatarUrl, urls) || '/images/icons/avatar.png'
          })).filter(member => !!member.openid)
          }))
        })
      })
    }).then(result => {
      const filtered = this.filterMentionMembers(result.members, this.data.mentionQuery)
      this.setData({ familyId: result.familyId || '', mentionMembers: result.members, filteredMentionMembers: filtered, mentionMembersLoading: false })
    }).catch(err => {
      console.error('读取@家人列表失败：', err)
      this.setData({ mentionMembers: [], filteredMentionMembers: [], mentionMembersLoading: false })
    })
  },

  filterMentionMembers: function (members, query) {
    const value = String(query || '').trim().toLowerCase()
    if (!value) return members || []
    return (members || []).filter(member => String(member.nickName || '').toLowerCase().includes(value))
  },

  onInput: function (e) {
    const value = e.detail.value || ''
    const oldValue = this.data.content || ''
    const ranges = this.reconcileMentionRanges(oldValue, value, this.data.mentionRanges || [])
    const cursor = typeof e.detail.cursor === 'number' && e.detail.cursor >= 0 ? e.detail.cursor : value.length
    const beforeCursor = value.slice(0, cursor)
    const atIndex = beforeCursor.lastIndexOf('@')
    const query = atIndex >= 0 ? beforeCursor.slice(atIndex + 1) : ''
    const canMention = atIndex >= 0 && !/[\s@]/.test(query)
    const showMentionPicker = !!canMention
    const nextQuery = showMentionPicker ? query : ''
    this.setData({
      content: value,
      cursor,
      mentionRanges: ranges,
      showMentionPicker,
      mentionQuery: nextQuery,
      filteredMentionMembers: this.filterMentionMembers(this.data.mentionMembers, nextQuery)
    })
    if (showMentionPicker && !this.data.mentionMembers.length && !this.data.mentionMembersLoading) this.loadMentionMembers()
  },

  reconcileMentionRanges: function (oldValue, newValue, ranges) {
    let prefix = 0
    while (prefix < oldValue.length && prefix < newValue.length && oldValue[prefix] === newValue[prefix]) prefix++
    let suffix = 0
    while (suffix < oldValue.length - prefix && suffix < newValue.length - prefix && oldValue[oldValue.length - 1 - suffix] === newValue[newValue.length - 1 - suffix]) suffix++
    const oldEnd = oldValue.length - suffix
    const delta = (newValue.length - suffix) - oldEnd
    return (ranges || []).reduce((result, range) => {
      if (range.end <= prefix) result.push(range)
      else if (range.start >= oldEnd) result.push(Object.assign({}, range, { start: range.start + delta, end: range.end + delta }))
      return result
    }, [])
  },

  selectMention: function (e) {
    const member = this.data.filteredMentionMembers[Number(e.currentTarget.dataset.index)]
    if (!member) return
    const content = this.data.content || ''
    const cursor = typeof this.data.cursor === 'number' ? this.data.cursor : content.length
    const atIndex = content.slice(0, cursor).lastIndexOf('@')
    if (atIndex < 0) return
    const label = '@' + member.nickName
    const nextContent = content.slice(0, atIndex) + label + ' ' + content.slice(cursor)
    const nextRanges = this.reconcileMentionRanges(content, nextContent, this.data.mentionRanges || [])
    nextRanges.push({ start: atIndex, end: atIndex + label.length, openid: member.openid, nickName: member.nickName })
    this.setData({
      content: nextContent,
      cursor: atIndex + label.length + 1,
      mentionRanges: nextRanges,
      showMentionPicker: false,
      mentionQuery: ''
    })
    wx.vibrateShort({ type: 'light' })
  },

  closeMentionPicker: function () {
    this.setData({ showMentionPicker: false, mentionQuery: '' })
  },

  noop: function () {},

  // 输入框失焦时再同步一次，避免点地图、相册或按钮时漏掉最后输入的文字。
  onTextareaBlur: function (e) {
    this.setData({ content: e.detail.value || '' })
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
        if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) return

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
    this.setData({ locationName: '', latitude: 0, longitude: 0 })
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
        this.setData({ images: (this.data.images || []).concat(files) })
      },
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') !== -1) return
        console.error('选择图片失败：', err)
        wx.showToast({ title: '选择图片失败，请重试', icon: 'none' })
      }
    })
  },

  deleteImage: function (e) {
    const images = (this.data.images || []).slice()
    images.splice(Number(e.currentTarget.dataset.index), 1)
    this.setData({ images })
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
    // 发布人称呼统一从“我的”页面保存的信息读取，避免报备页重复维护。
    const nickName = String(wx.getStorageSync('myNickName') || '').trim()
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
      wx.showToast({ title: '请先在“我的”设置称呼', icon: 'none' })
      return
    }
    if (!this.data.familyId) {
      wx.showToast({ title: '请先加入家庭，报备才能显示在家庭日历', icon: 'none' })
      return
    }

    this.setData({ submitting: true })
    wx.showLoading({ title: editId ? '保存中...' : '发布中...' })

    const uploadTasks = images.map((path, index) => {
      // 编辑旧报备时，已上传的云文件 ID 不要再次上传。
      if (typeof path === 'string' && path.indexOf('cloud://') === 0) {
        return Promise.resolve(path)
      }
      const cloudPath = `report_images/${Date.now()}-${index}.png`
      return wx.cloud.uploadFile({ cloudPath, filePath: path }).then(res => res.fileID)
    })

    Promise.all(uploadTasks)
      .then(fileIDs => {
        const dataToSave = {
          type: selectedType,
          content,
          nickName,
          location: locationName,
          latitude,
          longitude,
          images: fileIDs,
          mentions: this.data.mentionRanges.map(item => ({
            start: item.start,
            end: item.end,
            openid: item.openid,
            nickName: item.nickName
          })),
          mentionedOpenids: Array.from(new Set(this.data.mentionRanges.map(item => item.openid).filter(Boolean)))
        }

        return wx.cloud.callFunction({ name: 'familyContent', data: Object.assign({}, dataToSave, {
          action: 'saveReport',
          id: editId
        }) }).then(response => {
          const result = response && response.result
          if (!result || !result.success) throw new Error((result && result.message) || '报备保存失败')
          return result
        })
      })
      .then(() => {
        wx.hideLoading()
        // 新报备按服务器创建时间归入当天；返回首页时切回本地今天，避免旧的日期筛选隐藏刚发布的内容。
        if (!editId) {
          const now = new Date()
          const today = `${now.getFullYear()}-${('0' + (now.getMonth() + 1)).slice(-2)}-${('0' + now.getDate()).slice(-2)}`
          wx.setStorageSync('homeSelectedDate', today)
        }
        wx.setStorageSync('homeResetReportFilter', true)
        this.setData({
          content: '',
          images: [],
          mentionRanges: [],
          showMentionPicker: false,
          locationName: '',
          latitude: 0,
          longitude: 0,
          editId: '',
          selectedType: 'status',
          submitting: false
        })
        wx.showToast({ title: editId ? '修改成功' : '已发布', icon: 'success' })
        setTimeout(() => wx.switchTab({ url: '/pages/index/index' }), 700)
      })
      .catch(err => {
        wx.hideLoading()
        this.setData({ submitting: false })
        console.error('报备保存失败：', err)
        wx.showModal({
          title: '操作失败',
          content: (err && (err.message || err.errMsg)) || '请检查网络和云开发配置。',
          showCancel: false
        })
      })
  }
})
