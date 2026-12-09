const db = wx.cloud.database()

Page({
  data: {
    currentTab: 'event',
    events: [],
    shippingList: [],
    newEventTitle: '',
    newEventDate: ''
  },

  onLoad: function () {
    wx.setNavigationBarTitle({ title: '重要记录' })
  },

  onShow: function () {
    this.loadEvents()
    this.loadShippingList()
  },

  switchTab: function (e) {
    this.setData({ currentTab: e.currentTarget.dataset.tab })
  },

  // ========= 事件逻辑 =========
  loadEvents: function () {
    db.collection('events').orderBy('date', 'asc').get().then(res => {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const list = res.data.map(e => {
        const eventDate = new Date(e.date)
        const diffTime = eventDate.getTime() - today.getTime()
        const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24))
        return { ...e, daysLeft: daysLeft >= 0 ? daysLeft : 0 }
      }).filter(e => e.daysLeft >= 0)
      this.setData({ events: list })
    })
  },

  onEventTitle: function (e) {
    this.setData({ newEventTitle: e.detail.value })
  },

  onEventDate: function (e) {
    this.setData({ newEventDate: e.detail.value })
  },

  saveEvent: function () {
    if (!this.data.newEventTitle || !this.data.newEventDate) {
      return wx.showToast({ title: '请填完整', icon: 'none' })
    }

    db.collection('events').add({
      data: {
        title: this.data.newEventTitle,
        date: this.data.newEventDate,
        createTime: db.serverDate()
      }
    }).then(() => {
      wx.showToast({ title: '已添加', icon: 'success' })
      this.setData({ newEventTitle: '', newEventDate: '' })
      this.loadEvents()
    })
  },

  // ========= 海运清单逻辑 =========
  loadShippingList: function () {
    db.collection('shipping_list')
      .orderBy('createTime', 'desc')
      .get()
      .then(res => {
        const shippingList = (res.data || []).map(item => Object.assign({}, item, {
          done: item.done === true || item.done === 'true' || item.done === 1
        }))
        this.setData({ shippingList })
      })
      .catch(err => {
        console.error('加载海运清单失败：', err)
        wx.showToast({ title: '清单加载失败', icon: 'none' })
      })
  },

  // 新增一行
  addShippingRow: function () {
    const nickName = wx.getStorageSync('myNickName') || '家人'

    db.collection('shipping_list').add({
      data: {
        category: '',
        name: '',
        count: '',
        date: '',
        address: '',
        nickName: nickName,
        done: false,
        createTime: db.serverDate()
      }
    }).then(() => {
      this.loadShippingList()
      wx.showToast({ title: '已新增，请点击单元格填写', icon: 'none' })
    })
  },

  // 点击单元格修改
  editCell: function (e) {
    const { id, field, val } = e.currentTarget.dataset
    const fieldNames = {
      category: '类别',
      name: '物品名称',
      count: '件数',
      address: '送货地址'
    }

    wx.showModal({
      title: `修改${fieldNames[field]}`,
      editable: true,
      placeholderText: `请输入${fieldNames[field]}`,
      content: val || '',
      success: (res) => {
        if (res.confirm) {
          const newVal = res.content.trim()
          const currentUser = wx.getStorageSync('myNickName') || '家人'

          db.collection('shipping_list').doc(id).update({
            data: {
              [field]: newVal,
              nickName: currentUser
            }
          }).then(() => {
            this.loadShippingList()
          })
        }
      }
    })
  },

  // 修改预计送达日期
  editDate: function (e) {
    const id = e.currentTarget.dataset.id
    const newDate = e.detail.value
    const currentUser = wx.getStorageSync('myNickName') || '家人'

    db.collection('shipping_list').doc(id).update({
      data: {
        date: newDate,
        nickName: currentUser
      }
    }).then(() => {
      this.loadShippingList()
    })
  },

  // 勾选/取消勾选：只更新当前点击的这一行，不重新排序
  toggleShip: function (e) {
    const id = e.currentTarget.dataset.id
    const index = this.data.shippingList.findIndex(item => item._id === id)
    if (index < 0) return

    const previousDone = this.data.shippingList[index].done === true
    const nextDone = !previousDone

    this.setData({
      [`shippingList[${index}].done`]: nextDone
    })

    db.collection('shipping_list').doc(id).update({
      data: { done: nextDone }
    }).catch(err => {
      console.error('更新打包状态失败：', err)
      this.setData({
        [`shippingList[${index}].done`]: previousDone
      })
      wx.showToast({ title: '更新失败，请重试', icon: 'none' })
    })
  },

  // 删除一行
  deleteShipping: function (e) {
    const id = e.currentTarget.dataset.id

    wx.showModal({
      title: '删除物品',
      content: '确定要从清单中删除吗？',
      confirmColor: '#8b1a1a',
      success: (res) => {
        if (res.confirm) {
          db.collection('shipping_list').doc(id).remove().then(() => {
            this.loadShippingList()
          })
        }
      }
    })
  }
})