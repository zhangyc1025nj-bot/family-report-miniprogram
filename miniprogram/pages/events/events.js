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

  loadShippingList: function () {
    db.collection('shipping_list')
      .orderBy('done', 'asc')
      .orderBy('createTime', 'desc')
      .get()
      .then(res => {
        this.setData({ shippingList: res.data })
      })
  },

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

  toggleShip: function (e) {
    const { id, done } = e.currentTarget.dataset

    db.collection('shipping_list').doc(id).update({
      data: { done: !done }
    }).then(() => {
      this.loadShippingList()
    })
  },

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