const db = wx.cloud.database()

Page({
  data: {
    year: 2024,
    month: 1,
    days: [],
    allReports: [],
    allEvents: [],
    allShipping: [],
    selectedDay: null,
    selectedReports: [],
    upcomingEvents: [],
    activeUpcomingIndex: 0,
    upcomingCardWidth: 0,
    upcomingScrollLeft: 0
  },

  onLoad: function () {
    const now = new Date()
    this.setData({ year: now.getFullYear(), month: now.getMonth() + 1 })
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
      db.collection('events').limit(100).get(),
      db.collection('shipping_list').limit(100).get()
    ]).then(([reportRes, eventRes, shippingRes]) => {
      wx.hideLoading()
      this.setData({ allReports: reportRes.data, allEvents: eventRes.data, allShipping: shippingRes.data || [] })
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

    let daysArray = []
    for (let i = 0; i < firstDayIndex; i++) {
      daysArray.push({ empty: true, index: 'empty-' + i })
    }

    for (let i = 1; i <= daysInMonth; i++) {
      const hasReport = allReports.some(report => new Date(report.createTime).getDate() === i)
      const hasEvent = allEvents.some(event => {
        const eventDate = new Date(event.date)
        return eventDate.getFullYear() === year && eventDate.getMonth() + 1 === month && eventDate.getDate() === i
      })

      daysArray.push({
        day: i, empty: false, hasReport: hasReport, hasEvent: hasEvent, index: 'day-' + i
      })
    }
    this.setData({ days: daysArray })
  },

  calculateUpcomingEvents: function () {
    const today = new Date()
    today.setHours(0,0,0,0)
    const toLocalDate = value => {
      if (!value) return null
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value)) {
        const parts = value.slice(0, 10).split('-').map(Number)
        return new Date(parts[0], parts[1] - 1, parts[2])
      }
      const parsed = new Date(value)
      if (Number.isNaN(parsed.getTime())) return null
      return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate())
    }
    const toCard = (record, dateValue, kind, title, icon, subtitle) => {
      const date = toLocalDate(dateValue)
      if (!date) return null
      const daysLeft = Math.round((date.getTime() - today.getTime()) / 86400000)
      if (daysLeft < 0 || daysLeft > 7) return null
      return {
        _id: `${kind}_${record._id}`,
        kind,
        title,
        subtitle,
        dateStr: `${date.getMonth() + 1}月${date.getDate()}日`,
        daysLeft,
        sortTime: date.getTime(),
        icon
      }
    }

    const eventCards = this.data.allEvents.map(event => {
      const title = event.title || event.name || '重要事件'
      const inferredFlight = /飞|航班|机票|登机|起飞/.test(title)
      const isFlight = event.eventType
        ? (event.eventType === 'flight' || event.eventType === '航班')
        : inferredFlight
      return toCard(
        event,
        event.date || event.eventDate,
        isFlight ? 'flight' : 'other',
        title,
        isFlight ? '/images/icons/plane-takeoff.png' : '/images/icons/star.png',
        isFlight ? '航班' : '其他'
      )
    }).filter(Boolean)

    const shippingCards = this.data.allShipping.map(item => toCard(
      item,
      item.date || item.deliveryDate,
      'shipping',
      item.name || item.title || '海运物品',
      '/images/icons/package-arrow-bend-up-left.png',
      '海运清单'
    )).filter(Boolean)

    const upcomingEvents = eventCards.concat(shippingCards).sort((a, b) => a.sortTime - b.sortTime)
    this.setData({ upcomingEvents, activeUpcomingIndex: 0, upcomingScrollLeft: 0 }, () => {
      if (!upcomingEvents.length) return
      wx.createSelectorQuery().in(this).select('.upcoming-scroll').boundingClientRect(rect => {
        if (rect && rect.width) this.setData({ upcomingCardWidth: rect.width })
      }).exec()
    })
  },

  onUpcomingScroll: function (e) {
    const width = this.data.upcomingCardWidth
    if (!width) return
    const index = Math.round(e.detail.scrollLeft / width)
    if (index !== this.data.activeUpcomingIndex) this.setData({ activeUpcomingIndex: index })
  },

  goToUpcomingCard: function (e) {
    const index = Number(e.currentTarget.dataset.index)
    const width = this.data.upcomingCardWidth
    if (!width) return
    this.setData({ activeUpcomingIndex: index, upcomingScrollLeft: index * width })
  },

  selectDay: function (e) {
    const day = e.currentTarget.dataset.day
    this.setData({ selectedDay: day })
    const { allReports } = this.data
    const typeMap = { status: '状态', trip: '行程', mood: '心情' }
    const dayReports = allReports.filter(report => new Date(report.createTime).getDate() === day)
      .map(item => ({ ...item, typeText: typeMap[item.type] || '报备' }))
    this.setData({ selectedReports: dayReports })
  },

  goToDetail: function(e) {
    const id = e.currentTarget.dataset.id
    wx.navigateTo({ url: `/pages/detail/detail?id=${id}` })
  }
})
