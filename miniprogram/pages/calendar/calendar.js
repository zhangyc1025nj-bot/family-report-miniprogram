const db = wx.cloud.database()

Page({
  data: {
    year: 2024,
    month: 1,
    days: [],
    selectedDay: null,
    selectedReports: [],
    allReports: []
  },

  onLoad: function () {
    const now = new Date()

    this.setData({
      year: now.getFullYear(),
      month: now.getMonth() + 1
    })

    this.generateCalendar()
  },

  // 每次打开日历页，都从和首页相同的 reports 集合刷新数据
  onShow: function () {
    this.loadReports()
  },

  loadReports: function () {
    wx.showLoading({ title: '加载中...' })

    db.collection('reports')
      .orderBy('createTime', 'desc')
      .get()
      .then(res => {
        wx.hideLoading()

        const reports = res.data || []

        this.setData({ allReports: reports }, () => {
          this.generateCalendar()

          if (this.data.selectedDay) {
            this.updateSelectedReports(this.data.selectedDay)
          }
        })
      })
      .catch(err => {
        wx.hideLoading()
        console.error('加载日历报备失败：', err)
        wx.showToast({ title: '日历加载失败', icon: 'none' })
      })
  },

  // 兼容云数据库 Date、时间戳等日期格式
  toDate: function (value) {
    if (!value) return null

    let date

    if (value instanceof Date) {
      date = value
    } else if (typeof value === 'number') {
      date = new Date(value)
    } else if (typeof value === 'object' && value.seconds) {
      date = new Date(value.seconds * 1000)
    } else {
      date = new Date(value)
    }

    return isNaN(date.getTime()) ? null : date
  },

  generateCalendar: function () {
    const { year, month, allReports } = this.data
    const daysInMonth = new Date(year, month, 0).getDate()
    const firstDayIndex = new Date(year, month - 1, 1).getDay()
    const daysArray = []

    for (let i = 0; i < firstDayIndex; i++) {
      daysArray.push({
        empty: true,
        index: 'empty-' + i
      })
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const hasReport = allReports.some(report => {
        const reportDate = this.toDate(report.createTime)

        return reportDate &&
          reportDate.getFullYear() === year &&
          reportDate.getMonth() + 1 === month &&
          reportDate.getDate() === day
      })

      daysArray.push({
        day: day,
        empty: false,
        hasReport: hasReport,
        index: 'day-' + day
      })
    }

    this.setData({ days: daysArray })
  },

  selectDay: function (e) {
    const day = Number(e.currentTarget.dataset.day)

    this.setData({ selectedDay: day })
    this.updateSelectedReports(day)
  },

  updateSelectedReports: function (day) {
    const { year, month, allReports } = this.data
    const typeMap = {
      status: '状态',
      trip: '行程',
      mood: '心情'
    }

    const dayReports = allReports
      .filter(report => {
        const reportDate = this.toDate(report.createTime)

        return reportDate &&
          reportDate.getFullYear() === year &&
          reportDate.getMonth() + 1 === month &&
          reportDate.getDate() === Number(day)
      })
      .map(item => ({
        ...item,
        typeText: typeMap[item.type] || '报备'
      }))

    this.setData({ selectedReports: dayReports })
  },

  goToDetail: function (e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({
      url: `/pages/detail/detail?id=${id}`
    })
  }
})