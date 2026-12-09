const db = wx.cloud.database()

Page({
  data: {
    year: 2024,
    month: 1,
    days: [],
    allReports: [],
    allEvents: [],
    selectedDay: null,
    selectedReports: [],
    upcomingEvents: []
  },

  onLoad: function () {
    const now = new Date()
    this.setData({
      year: now.getFullYear(),
      month: now.getMonth() + 1
    })
    this.generateCalendar()
  },

  onShow: function () {
    this.loadMonthData()
  },

  goToEvents: function () {
    wx.navigateTo({ url: '/pages/events/events' })
  },

  loadMonthData: function () {
    const { year, month } = this.data
    const start = new Date(year, month - 1, 1).getTime()
    const end = new Date(year, month, 0, 23, 59, 59).getTime()

    wx.showLoading({ title: '加载中...' })

    Promise.all([
      db.collection('reports').where({
        createTime: db.command.gte(new Date(start)).and(db.command.lte(new Date(end)))
      }).get(),
      db.collection('events').get()
    ]).then(([reportRes, eventRes]) => {
      wx.hideLoading()
      this.setData({
        allReports: reportRes.data,
        allEvents: eventRes.data
      })
      this.generateCalendar()
      this.calculateUpcomingEvents()
    }).catch(err => {
      wx.hideLoading()
      console.error(err)
    })
  },

  generateCalendar: function () {
    const { year, month, allReports, allEvents } = this.data
    const daysInMonth = new Date(year, month, 0).getDate()
    const firstDayIndex = new Date(year, month - 1, 1).getDay()

    const daysArray = []

    for (let i = 0; i < firstDayIndex; i++) {
      daysArray.push({ empty: true, index: 'empty-' + i })
    }

    for (let i = 1; i <= daysInMonth; i++) {
      const hasReport = allReports.some(report =>
        new Date(report.createTime).getDate() === i
      )

      const hasEvent = allEvents.some(event => {
        const eventDate = new Date(event.date)
        return eventDate.getFullYear() === year &&
          eventDate.getMonth() + 1 === month &&
          eventDate.getDate() === i
      })

      daysArray.push({
        day: i,
        empty: false,
        hasReport: hasReport,
        hasEvent: hasEvent,
        index: 'day-' + i
      })
    }

    this.setData({ days: daysArray })
  },

  calculateUpcomingEvents: function () {
    const today = new Date()
    today.setHours(0, 0, 0, 0)

    const futureEvents = this.data.allEvents
      .filter(event => new Date(event.date) >= today)
      .map(event => {
        const eventDate = new Date(event.date)
        const diffTime = eventDate.getTime() - today.getTime()
        const daysLeft = Math.ceil(diffTime / (1000 * 60 * 60 * 24))

        return {
          ...event,
          daysLeft: daysLeft,
          dateStr: `${eventDate.getMonth() + 1}月${eventDate.getDate()}日`
        }
      })
      .sort((a, b) => a.daysLeft - b.daysLeft)

    this.setData({ upcomingEvents: futureEvents })
  },

  selectDay: function (e) {
    const day = e.currentTarget.dataset.day
    this.setData({ selectedDay: day })

    const typeMap = {
      status: '状态',
      trip: '行程',
      mood: '心情'
    }

    const dayReports = this.data.allReports
      .filter(report => new Date(report.createTime).getDate() === day)
      .map(item => ({
        ...item,
        typeText: typeMap[item.type] || '报备'
      }))

    this.setData({ selectedReports: dayReports })
  },

  goToDetail: function (e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` })
  }
})